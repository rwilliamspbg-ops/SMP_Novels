'use strict';

/**
 * E2E for the walkthrough vertical slice.
 *
 * Starts the walkthrough dev server on an isolated port, exercises the full
 * 40-entry rail, line mode, chapter navigation (including the prologue and
 * epilogue ends), the CodeMirror lesson panel, completion persistence,
 * responsive overflow, mobile line mode, and basic accessibility.
 *
 * Requires: playwright (root devDependency) and the built editor assets in
 * frontend/walkthrough/dist/.
 */

const { chromium } = require('playwright');
const { spawn } = require('node:child_process');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const PORT = 4175;
const BASE = `http://127.0.0.1:${PORT}`;
const ROOT = path.resolve(__dirname, '../../..');
const SCREENSHOTS = path.join(__dirname, '..', 'screenshots');
const BACKGROUND_KEYS = {
  prologue: 'prologue',
  F1: 'f1-machine-hall',
  F2: 'f2-quorum-chamber',
  F3: 'f3-null-sink-relay',
  F4: 'f4-glass-office',
  F5: 'f5-green-engine-room',
  F6: 'f6-quorum-rings',
  F7: 'f7-mirror-shards',
  F8: 'f8-triage-grid',
  F9: 'f9-audit-stack',
  F10: 'f10-ledger-graph',
  F11: 'f11-quantum-fringe',
  F12: 'f12-court-sunrise',
};
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

fs.mkdirSync(SCREENSHOTS, { recursive: true });

const server = spawn(process.execPath, [path.join(__dirname, 'serve.cjs')], {
  env: { ...process.env, PORT: String(PORT) },
  stdio: ['ignore', 'pipe', 'pipe']
});
let serverLog = '';
server.stdout.on('data', (chunk) => { serverLog += chunk; });
server.stderr.on('data', (chunk) => { serverLog += chunk; });

async function waitForServer() {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    try {
      const response = await fetch(`${BASE}/api/walkthrough`);
      if (response.ok) return;
    } catch {
      // Not listening yet.
    }
    await sleep(100);
  }
  throw new Error(`walkthrough server did not start:\n${serverLog}`);
}

const results = [];
async function check(name, fn) {
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`PASS  ${name}`);
  } catch (error) {
    results.push({ name, ok: false, error: error.message });
    console.log(`FAIL  ${name}: ${error.message}`);
  }
}

async function waitFor(predicate, timeout = 10000, label = 'condition') {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (await predicate()) return;
    await sleep(100);
  }
  throw new Error(`timed out waiting for ${label}`);
}

async function titleText(page) {
  return (await page.locator('[data-title]').first().textContent()) || '';
}

async function resultsText(page) {
  return (await page.locator('[data-results]').first().textContent()) || '';
}

async function statusText(page) {
  return (await page.locator('[data-status]').first().textContent()) || '';
}

async function openWalkthrough(page) {
  await page.goto(`${BASE}/walkthrough/`, { waitUntil: 'networkidle' });
  await waitFor(
    async () => (await page.locator('.wt-chapter').count()) === 40,
    10000,
    '40-entry rail'
  );
  await page.locator('.wt-chapter[data-id="1"]').click();
  await waitFor(
    async () => (await titleText(page)).includes('The Hum'),
    10000,
    'chapter 1 title'
  );
}

(async () => {
  try {
    await waitForServer();

    const browser = await chromium.launch({
      headless: true,
      ...(process.env.CHROMIUM_EXECUTABLE_PATH ? { executablePath: process.env.CHROMIUM_EXECUTABLE_PATH } : {}),
    });
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    const consoleErrors = [];
    page.on('pageerror', (error) => consoleErrors.push(`pageerror: ${error.message}`));
    page.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push(`console: ${message.text()}`);
    });

    await check('chapter 1 loads with the full first chapter', async () => {
      await openWalkthrough(page);
      assert.match(await titleText(page), /^1\. The Hum/);
      const prose = await page.locator('[data-prose]').innerText();
      assert.ok(prose.includes("The sound wasn't loud"), 'chapter 1 opening line');
      assert.ok(prose.length > 3000, `chapter 1 prose length ${prose.length}`);
    });

    await check('40-entry rail is rendered', async () => {
      assert.equal(await page.locator('.wt-chapter').count(), 40);
      assert.match(await page.locator('[data-rail-count]').innerText(), /40 entries/);
    });

    await check('chapter metadata, scene, cue and progress are visible', async () => {
      assert.equal(await page.locator('[data-scene]').getAttribute('data-scene'), 'F1');
      assert.match(await page.locator('[data-cue-label]').innerText(), /cue/i);
      assert.match(await page.locator('[data-progress-text]').innerText(), /Entry 2 of 40/);
    });

    await check('F6-F12 scenes load the matching artwork', async () => {
      const cases = [
        ['prologue', 'F1', 'prologue'],
        ['8', 'F6', 'f6-quorum-rings'],
        ['10', 'F6', 'f6-quorum-rings'],
        ['12', 'F7', 'f7-mirror-shards'],
        ['13', 'F8', 'f8-triage-grid'],
        ['19', 'F10', 'f10-ledger-graph'],
        ['21', 'F11', 'f11-quantum-fringe'],
        ['23', 'F12', 'f12-court-sunrise'],
        ['37', 'F6', 'f6-quorum-rings'],
        ['epilogue', 'F12', 'f12-court-sunrise'],
      ];
      for (const [id, scene, key] of cases) {
        await page.locator(`.wt-chapter[data-id="${id}"]`).click();
        await page.waitForFunction(
          ({ expectedKey, expectedScene }) => {
            const img = document.querySelector('[data-scene-bg]');
            const sceneEl = document.querySelector('[data-scene]');
            return Boolean(
              img &&
              img.dataset.key === expectedKey &&
              img.complete &&
              img.naturalWidth > 0 &&
              sceneEl?.dataset.scene === expectedScene
            );
          },
          { expectedKey: key, expectedScene: scene },
          { timeout: 10000 }
        );
        const box = await page.locator('[data-scene-bg]').evaluate((el) => {
          const rect = el.getBoundingClientRect();
          return { width: rect.width, height: rect.height };
        });
        assert.ok(box.width > 0 && box.height > 0, `${key} has a visible layout box`);
      }
    });

    await check('line mode switches prose to sentence rows', async () => {
      await page.getByRole('button', { name: 'Line mode' }).click();
      await waitFor(
        async () => (await page.locator('.wt-sentence').count()) > 10,
        5000,
        'sentence rows'
      );
      assert.equal(await page.evaluate(() => document.body.dataset.lineMode), 'true');
      assert.ok((await page.locator('.wt-sentence').count()) > 30);
      await page.getByRole('button', { name: 'Line mode' }).click();
      await waitFor(
        async () => (await page.locator('.wt-paragraph').count()) > 5,
        5000,
        'paragraphs'
      );
      assert.equal(await page.evaluate(() => document.body.dataset.lineMode), 'false');
    });

    await check('chapter navigation changes scene and text', async () => {
      await page.locator('.wt-chapter[data-id="4"]').click();
      await waitFor(
        async () => (await titleText(page)).includes('First Blood'),
        5000,
        'chapter 4 title'
      );
      assert.equal(await page.locator('[data-scene]').getAttribute('data-scene'), 'F3');
      assert.ok((await page.locator('[data-prose]').innerText()).length > 1000);

      await page.locator('.wt-chapter[data-id="12"]').click();
      await waitFor(
        async () => (await titleText(page)).includes('The Mirror Layer'),
        5000,
        'chapter 12 title'
      );
      assert.equal(await page.locator('[data-scene]').getAttribute('data-scene'), 'F7');
    });

    await check('code studio mounts the editor and runs/checks the lesson', async () => {
      await page.locator('.wt-chapter[data-id="1"]').click();
      await waitFor(
        async () => (await titleText(page)).includes('The Hum'),
        5000,
        'chapter 1 title'
      );

      await page.getByRole('button', { name: 'Open code studio' }).click();
      await page.waitForSelector('.cm-editor', { state: 'visible' });
      await page.waitForTimeout(2000);
      assert.ok((await page.locator('.cm-lineNumbers').count()) > 0, 'CodeMirror line numbers');

      const initialStatus = await statusText(page);
      await page.locator('[data-action-run]').click();
      await waitFor(
        async () => {
          const status = await statusText(page);
          return status !== initialStatus && !/running/i.test(status) && /(ran|executed|passed|error)/i.test(status);
        },
        8000,
        'editor run completion'
      );
      await page.waitForTimeout(1500);

      await page.locator('[data-action-check]').click();
      await waitFor(
        async () => {
          const status = await statusText(page);
          return /3\s*\/\s*3/i.test(status) || /pass/i.test(await resultsText(page));
        },
        8000,
        'check results'
      );
      assert.match(await statusText(page), /Passed 3\/3/);

      await page.screenshot({ path: path.join(SCREENSHOTS, 'editor.png'), fullPage: false });

      await page.locator('[data-action-close]').click();
      await page.waitForFunction(() => document.querySelector('[data-editor-panel]')?.hidden === true);
    });

    await check('scrolling marks the chapter complete', async () => {
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await waitFor(
        async () => (await page.locator('[data-complete-status]').first().textContent() || '').includes('Chapter marked complete'),
        5000,
        'completion status'
      );
      assert.ok((await page.locator('.wt-chapter[data-id="1"]').getAttribute('class') || '').includes('is-complete'));
      const completeButton = page.locator('[data-action="complete"]');
      assert.match((await completeButton.innerText()) || '', /Completed/);
      assert.equal(await completeButton.isDisabled(), true);
    });

    await check('chapter 2 uses the wired lesson and authored guide', async () => {
      await page.locator('.wt-chapter[data-id="2"]').click();
      await waitFor(
        async () => (await titleText(page)).includes('The Offer'),
        5000,
        'chapter 2 title'
      );

      const guide = await page.locator('[data-guide-body]').innerText();
      assert.ok(guide.includes('offer intake'), 'authored guide summary/terms should render');
      assert.ok(!guide.includes('Guide pending content review.'), 'authored guide should not show pending');

      const codebeat = await page.locator('[data-codebeat-body]').innerText();
      assert.match(codebeat, /Wired lesson/, 'code beat should show the wired lesson');

      await page.getByRole('button', { name: 'Open code studio' }).click();
      await page.waitForSelector('.cm-editor', { state: 'visible' });
      await page.waitForFunction(
        () => (document.querySelector('[data-lesson-title]')?.textContent || '').includes('Offer validation'),
        5000,
        'chapter 2 lesson title'
      );

      await page.locator('[data-action-run]').click();
      await waitFor(
        async () => {
          const status = await statusText(page);
          return /(ran in|executed|passed|error)/i.test(status);
        },
        8000,
        'chapter 2 editor run'
      );

            await page.getByRole('button', { name: 'Use reference' }).click();
      await page.waitForTimeout(300);
await page.locator('[data-action-check]').click();
      await waitFor(
        async () => /Passed 5\/5/.test(await statusText(page)),
        8000,
        'chapter 2 check results'
      );
      assert.match(await statusText(page), /Passed 5\/5/);

      await page.screenshot({ path: path.join(SCREENSHOTS, 'wired-lesson.png'), fullPage: false });
      await page.locator('[data-action-close]').click();
      await page.waitForFunction(() => document.querySelector('[data-editor-panel]')?.hidden === true);
    });

    await check('desktop layout has no horizontal overflow', async () => {
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      assert.ok(overflow <= 1, `horizontal overflow ${overflow}px`);
    });

    await page.screenshot({ path: path.join(SCREENSHOTS, 'desktop-chapter-1.png'), fullPage: false });

    await check('all controls are named, primary controls meet 44px min-height, and there is one h1', async () => {
      // Primary reading/toolbar targets only: header tools, back link, chapter rail, reader actions.
      // Secondary guide chrome is out of scope for the 44px target.
      await page.locator('.wt-chapter[data-id="1"]').click();
      await waitFor(
        async () => (await titleText(page)) === '1. The Hum',
        5000,
        'chapter 1 for accessibility'
      );

      const unnamed = await page.evaluate(() => {
        const hasName = (element) => {
          const label = element.getAttribute('aria-label');
          if (label && label.trim()) return true;
          const labelledby = element.getAttribute('aria-labelledby');
          if (labelledby) {
            const text = labelledby
              .split(/\s+/)
              .map((id) => document.getElementById(id)?.textContent || '')
              .join(' ')
              .trim();
            if (text) return true;
          }
          if ((element.textContent || '').trim()) return true;
          return Boolean(element.getAttribute('title')?.trim());
        };
        return [...document.querySelectorAll('button, a')]
          .filter((element) => !hasName(element))
          .map((element) => ({
            tag: element.tagName,
            class: String(element.className),
            text: (element.textContent || '').trim().slice(0, 80)
          }));
      });
      assert.deepEqual(unnamed, [], 'buttons/links without accessible names');

      const undersized = await page.evaluate(() =>
        [...document.querySelectorAll('.wt-tools button, .wt-back, .wt-chapter, .wt-end-actions button')]
          .filter((element) => element.offsetWidth > 0 && element.offsetHeight > 0)
          .map((element) => ({
            text: (element.textContent || '').trim().slice(0, 40),
            minHeight: getComputedStyle(element).minHeight
          }))
          .filter((control) => parseFloat(control.minHeight) < 44)
      );
      assert.deepEqual(undersized, [], 'primary controls below 44px min-height');

      assert.equal(await page.locator('h1').count(), 1, 'exactly one h1');
      assert.ok((await page.locator('h1').innerText()).trim().length > 0, 'h1 has text');
    });

    await check('prologue is the default landing entry and epilogue navigation works', async () => {
      const clean = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const cleanPage = await clean.newPage();
      try {
        await cleanPage.goto(`${BASE}/walkthrough/`, { waitUntil: 'networkidle' });
        await waitFor(
          async () => (await cleanPage.locator('.wt-chapter').count()) === 40,
          10000,
          'clean 40-entry rail'
        );
        await waitFor(
          async () => (await titleText(cleanPage)) === 'Prologue: The First Success',
          10000,
          'default prologue'
        );
        assert.match(await cleanPage.locator('[data-chapter-label]').innerText(), /Chapter Prologue/i);
        assert.match(await cleanPage.locator('[data-chapter-label]').innerText(), /529 words/i);
        assert.ok((await cleanPage.locator('[data-prose]').innerText()).length > 1000, 'prologue prose');

        await cleanPage.locator('[data-action="next"]').click();
        await waitFor(
          async () => (await titleText(cleanPage)) === '1. The Hum',
          5000,
          'chapter 1 after prologue Next'
        );
        await cleanPage.locator('[data-action="prev"]').click();
        await waitFor(
          async () => (await titleText(cleanPage)) === 'Prologue: The First Success',
          5000,
          'prologue after Previous'
        );

        await cleanPage.locator('.wt-chapter[data-id="epilogue"]').click();
        await waitFor(
          async () => (await titleText(cleanPage)) === 'Epilogue: The Hum Returns',
          5000,
          'epilogue title'
        );
        assert.match(await cleanPage.locator('[data-chapter-label]').innerText(), /Chapter Epilogue/i);
        assert.ok((await cleanPage.locator('[data-prose]').innerText()).length > 1000, 'epilogue prose');

        await cleanPage.locator('[data-action="prev"]').click();
        await waitFor(
          async () => (await titleText(cleanPage)) === '38. The Final Code Review',
          5000,
          'chapter 38 before epilogue'
        );
        await cleanPage.locator('.wt-chapter[data-id="epilogue"]').click();
        await waitFor(
          async () => (await titleText(cleanPage)) === 'Epilogue: The Hum Returns',
          5000,
          'epilogue again'
        );
        const before = await titleText(cleanPage);
        await cleanPage.locator('[data-action="next"]').click();
        await sleep(250);
        assert.equal(await titleText(cleanPage), before, 'Next at the final entry stays on the epilogue');
      } finally {
        await clean.close();
      }
    });

    await check('full 40-entry rail traversal loads every title and prose', async () => {
      const entries = await page.locator('.wt-chapter').evaluateAll((buttons) =>
        buttons.map((button) => ({
          id: button.dataset.id,
          number: button.querySelector('.wt-chapter-num')?.textContent.trim() || '',
          title: button.querySelector('.wt-chapter-title')?.textContent.trim() || ''
        }))
      );
      assert.equal(entries.length, 40, 'rail entries');

      // Keep the traversal in paragraph mode so prose assertions are stable.
      if ((await page.evaluate(() => document.body.dataset.lineMode)) === 'true') {
        await page.getByRole('button', { name: 'Line mode' }).click();
        await waitFor(
          async () => (await page.evaluate(() => document.body.dataset.lineMode)) === 'false',
          5000,
          'paragraph mode for rail traversal'
        );
      }

      const failures = [];
      for (const entry of entries) {
        try {
          await page.locator(`.wt-chapter[data-id="${entry.id}"]`).click();
          const expected = entry.number === 'Prologue' || entry.number === 'Epilogue'
            ? entry.title
            : `${entry.number}. ${entry.title}`;
          await waitFor(
            async () => (await titleText(page)) === expected,
            5000,
            `title for ${entry.id}`
          );
          const scene = await page.locator('[data-scene]').getAttribute('data-scene');
          const expectedKey = entry.id === 'prologue' ? 'prologue' : BACKGROUND_KEYS[scene];
          assert.ok(expectedKey, `no background mapping for scene ${scene}`);
          await page.waitForFunction(
            (key) => {
              const img = document.querySelector('[data-scene-bg]');
              return Boolean(img && img.dataset.key === key && img.complete && img.naturalWidth > 0);
            },
            expectedKey,
            { timeout: 10000 }
          );
          assert.equal(await page.locator('[data-scene-bg]').getAttribute('data-key'), expectedKey);
          const prose = await page.locator('[data-prose]').innerText();
          assert.ok(prose.trim().length > 200, `prose too short for ${entry.id} (${prose.length} chars)`);
          assert.ok((await page.locator('.wt-paragraph').count()) > 0, `no paragraphs for ${entry.id}`);
        } catch (error) {
          failures.push(`${entry.id}: ${error.message}`);
        }
      }
      assert.deepEqual(failures, [], `rail entry failures (${failures.length})`);
    });

    const mobile = await browser.newContext({ viewport: { width: 360, height: 640 }, isMobile: true, hasTouch: true });
    const mobilePage = await mobile.newPage();
    const mobileErrors = [];
    mobilePage.on('pageerror', (error) => mobileErrors.push(`pageerror: ${error.message}`));
    mobilePage.on('console', (message) => {
      if (message.type() === 'error') mobileErrors.push(`console: ${message.text()}`);
    });

    await check('mobile 360x640 opens and navigates without overflow', async () => {
      await mobilePage.goto(`${BASE}/walkthrough/`, { waitUntil: 'networkidle' });
      await waitFor(
        async () => (await mobilePage.locator('.wt-chapter').count()) === 40,
        10000,
        'mobile 40-entry rail'
      );
      await mobilePage.locator('.wt-chapter[data-id="1"]').click();
      await waitFor(
        async () => (await titleText(mobilePage)).includes('The Hum'),
        10000,
        'mobile chapter 1 title'
      );
      await mobilePage.locator('.wt-chapter[data-id="4"]').click();
      await waitFor(
        async () => (await titleText(mobilePage)).includes('First Blood'),
        5000,
        'mobile chapter 4 title'
      );
      const overflow = await mobilePage.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      assert.ok(overflow <= 1, `mobile horizontal overflow ${overflow}px`);
      await mobilePage.screenshot({ path: path.join(SCREENSHOTS, 'mobile-chapter-4.png'), fullPage: false });
    });

    await check('mobile line mode renders sentence rows and toggles back', async () => {
      await mobilePage.locator('.wt-chapter[data-id="1"]').click();
      await waitFor(
        async () => (await titleText(mobilePage)) === '1. The Hum',
        5000,
        'mobile chapter 1 title'
      );

      await mobilePage.getByRole('button', { name: 'Line mode' }).click();
      await waitFor(
        async () => (await mobilePage.evaluate(() => document.body.dataset.lineMode)) === 'true',
        5000,
        'mobile line mode enabled'
      );
      await waitFor(
        async () => (await mobilePage.locator('.wt-sentence').count()) > 10,
        5000,
        'mobile sentence rows'
      );
      assert.equal(await mobilePage.locator('.wt-paragraph').count(), 0, 'paragraphs hidden in line mode');
      assert.equal(
        await mobilePage.locator('[data-action="line"]').getAttribute('aria-pressed'),
        'true',
        'line mode aria-pressed'
      );
      assert.ok((await mobilePage.locator('.wt-sentence').count()) > 30, 'mobile sentence rows');
      const overflow = await mobilePage.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      assert.ok(overflow <= 1, `mobile line mode horizontal overflow ${overflow}px`);
      await mobilePage.screenshot({ path: path.join(SCREENSHOTS, 'mobile-line-mode.png'), fullPage: false });

      await mobilePage.getByRole('button', { name: 'Line mode' }).click();
      await waitFor(
        async () => (await mobilePage.evaluate(() => document.body.dataset.lineMode)) === 'false',
        5000,
        'mobile line mode disabled'
      );
      await waitFor(
        async () => (await mobilePage.locator('.wt-paragraph').count()) > 5,
        5000,
        'mobile paragraphs'
      );
      assert.equal(await mobilePage.locator('.wt-sentence').count(), 0, 'sentences cleared');
    });

    assert.deepEqual(mobileErrors, [], 'mobile page errors');

    await browser.close();

    const failed = results.filter((result) => !result.ok);
    const allOk = failed.length === 0 && consoleErrors.length === 0;
    console.log('');
    console.log(`${results.length - failed.length}/${results.length} checks passed`);
    if (consoleErrors.length > 0) {
      console.log('Console/page errors:');
      for (const error of consoleErrors) console.log(`  - ${error}`);
    }
    if (!allOk) process.exitCode = 1;
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  } finally {
    server.kill('SIGTERM');
  }
})();
