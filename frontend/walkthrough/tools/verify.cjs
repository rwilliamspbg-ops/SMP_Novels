'use strict';

/**
 * E2E for the walkthrough vertical slice.
 *
 * Starts the walkthrough dev server on an isolated port, exercises the full
 * 40-entry rail, line mode, chapter navigation, the CodeMirror lesson panel,
 * completion persistence, responsive overflow, and captures screenshots.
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

    const browser = await chromium.launch({ headless: true });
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

      await page.locator('[data-action-run]').click();
      const initialStatus = await statusText(page);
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
    });

    await check('desktop layout has no horizontal overflow', async () => {
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      assert.ok(overflow <= 1, `horizontal overflow ${overflow}px`);
    });

    await page.screenshot({ path: path.join(SCREENSHOTS, 'desktop-chapter-1.png'), fullPage: false });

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
