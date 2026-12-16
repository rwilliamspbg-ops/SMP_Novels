'use strict';

/**
 * Fresh visual/a11y/performance review for the walkthrough.
 *
 * Starts the walkthrough dev server on an isolated port, exercises chapter 2
 * (wired lesson + authored guide) in desktop prose, line mode, and the code
 * studio, plus mobile prose/guide/line mode and chapter 38. Runs axe-core with
 * WCAG 2.0/2.1 A/AA tags and the 2.2 target-size rule, checks horizontal
 * overflow and primary target sizes, exercises keyboard focus/Escape, and
 * captures Core Web Vitals/resource metrics. Screenshots and a JSON report are
 * written under artifacts/walkthrough-review/.
 *
 * Requires: playwright (root devDependency) and network access for the axe-core
 * CDN. Run with: npm run review:walkthrough
 */

const { chromium } = require('playwright');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const PORT = 4177;
const BASE = `http://127.0.0.1:${PORT}`;
const ROOT = path.resolve(__dirname, '../../..');
const OUT_DIR = path.join(ROOT, 'artifacts/walkthrough-review');
const SCREENSHOTS = path.join(OUT_DIR, 'screenshots');
const REPORT = path.join(OUT_DIR, 'report.json');
const AXE_URL = 'https://cdnjs.cloudflare.com/ajax/libs/axe-core/4.10.2/axe.min.js';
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
  throw new Error(`walkthrough review server did not start:\n${serverLog}`);
}

async function titleText(page) {
  return (await page.locator('[data-title]').first().textContent()) || '';
}

async function openChapter(page, id) {
  await page.goto(`${BASE}/walkthrough/`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => document.querySelectorAll('.wt-chapter').length === 40);
  await page.locator(`.wt-chapter[data-id="${id}"]`).click();
  const expected = id === 'prologue' || id === 'epilogue'
    ? (await page.locator('.wt-chapter[data-id="' + id + '"] .wt-chapter-title').textContent()).trim()
    : null;
  if (expected) {
    await page.waitForFunction(
      (text) => (document.querySelector('[data-title]')?.textContent || '') === text,
      expected,
      10000,
      `title for ${id}`
    );
  } else {
    await page.waitForFunction(
      (number) => (document.querySelector('[data-title]')?.textContent || '').startsWith(`${number}. `),
      Number(id),
      10000,
      `title for chapter ${id}`
    );
  }
}

async function installVitals(page) {
  await page.addInitScript(() => {
    window.__vitals = { lcp: null, cls: 0, longTasks: 0, shifts: [] };
    try {
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) window.__vitals.lcp = entry.startTime;
      }).observe({ type: 'largest-contentful-paint', buffered: true });
    } catch {
      // Unsupported browser.
    }
    try {
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          if (!entry.hadRecentInput) {
            window.__vitals.cls += entry.value;
            window.__vitals.shifts.push({
              value: entry.value,
              startTime: entry.startTime,
              sources: (entry.sources || []).map((source) => ({
                node: source.node ? `${source.node.tagName}.${String(source.node.className || '').slice(0, 80)}` : null,
                previous: source.previousRect,
                current: source.currentRect
              }))
            });
          }
        }
      }).observe({ type: 'layout-shift', buffered: true });
    } catch {
      // Unsupported browser.
    }
    try {
      new PerformanceObserver((list) => {
        window.__vitals.longTasks += list.getEntries().length;
      }).observe({ type: 'longtask', buffered: true });
    } catch {
      // Unsupported browser.
    }
  });
}

async function metrics(page) {
  return page.evaluate(() => {
    const navigation = performance.getEntriesByType('navigation')[0] || {};
    const resources = performance.getEntriesByType('resource');
    const editor = resources.find((entry) => entry.name.includes('/walkthrough/dist/editor.js'));
    return {
      lcp: window.__vitals?.lcp ?? null,
      cls: Number((window.__vitals?.cls || 0).toFixed(5)),
      longTasks: window.__vitals?.longTasks ?? 0,
      domContentLoaded: navigation.domContentLoadedEventEnd ?? null,
      load: navigation.loadEventEnd ?? null,
      transferSize: resources.reduce((total, entry) => total + (entry.transferSize || 0), 0),
      resourceCount: resources.length,
      editorTransfer: editor?.transferSize || 0,
      editorDuration: editor?.duration || 0,
      layoutShifts: window.__vitals?.shifts || []
    };
  });
}

async function injectAxe(page) {
  await page.addScriptTag({ url: AXE_URL });
}

async function runAxe(page) {
  return page.evaluate(async () => {
    const results = await axe.run(document, {
      runOnly: {
        type: 'tag',
        values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']
      },
      rules: {
        'target-size': { enabled: true }
      }
    });
    return results.violations.map((violation) => ({
      id: violation.id,
      impact: violation.impact,
      help: violation.help,
      helpUrl: violation.helpUrl,
      nodes: violation.nodes.slice(0, 8).map((node) => ({
        target: node.target,
        summary: node.failureSummary?.replace(/\s+/g, ' ').trim() || ''
      }))
    }));
  });
}

async function geometry(page) {
  return page.evaluate(() => {
    const overflow = document.documentElement.scrollWidth - window.innerWidth;
    const primary = [...document.querySelectorAll('.wt-tools button, .wt-chapter, .wt-end-actions button, .wt-beat-actions button, [data-action]')]
      .filter((element) => element.offsetWidth > 0 && element.offsetHeight > 0)
      .map((element) => ({
        text: (element.textContent || '').trim().slice(0, 50),
        width: Math.round(element.getBoundingClientRect().width),
        height: Math.round(element.getBoundingClientRect().height)
      }))
      .filter((control) => control.width < 44 || control.height < 44);
    const allSmall = [...document.querySelectorAll('button, a')]
      .filter((element) => element.offsetWidth > 0 && element.offsetHeight > 0)
      .map((element) => ({
        text: (element.textContent || element.getAttribute('aria-label') || '').trim().slice(0, 50),
        width: Math.round(element.getBoundingClientRect().width),
        height: Math.round(element.getBoundingClientRect().height)
      }))
      .filter((control) => control.width < 44 || control.height < 44);
    return { overflow, primaryUnder44: primary, allUnder44: allSmall.slice(0, 20) };
  });
}

async function focusCheck(page) {
  await page.keyboard.press('Tab');
  return page.evaluate(() => {
    const element = document.activeElement;
    if (!element || element === document.body) return { ok: false, reason: 'focus stayed on body' };
    const style = getComputedStyle(element);
    const visible =
      (style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0) ||
      (style.boxShadow && style.boxShadow !== 'none');
    return {
      ok: visible,
      tag: element.tagName,
      text: (element.textContent || element.getAttribute('aria-label') || '').trim().slice(0, 60),
      outline: `${style.outlineStyle} ${style.outlineWidth}`,
      boxShadow: style.boxShadow
    };
  });
}

async function state(name, { viewport, mobile, chapter, lineMode, guide, editor, lessonTitle }) {
  const context = await browser.newContext({
    viewport,
    isMobile: Boolean(mobile),
    hasTouch: Boolean(mobile)
  });
  await installVitals(context);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });

  await openChapter(page, chapter);
  if (lineMode) {
    await page.getByRole('button', { name: 'Line mode' }).click();
    await page.waitForFunction(() => document.body.dataset.lineMode === 'true');
    await page.waitForFunction(() => document.querySelectorAll('.wt-sentence').length > 10);
  }
  if (guide && mobile) {
    await page.getByRole('button', { name: 'Guide' }).click();
    await page.waitForFunction(() => document.body.classList.contains('guide-open'));
  }
  if (editor) {
    await page.getByRole('button', { name: 'Open code studio' }).click();
    await page.waitForSelector('.cm-editor', { state: 'visible' });
    if (lessonTitle) {
      await page.waitForFunction(
        (text) => (document.querySelector('[data-lesson-title]')?.textContent || '').includes(text),
        lessonTitle,
        10000,
        'lesson title'
      );
    }
  }

  const screenshot = path.join(SCREENSHOTS, `${name}.png`);
  await page.screenshot({ path: screenshot, fullPage: false });

  await injectAxe(page);
  const violations = await runAxe(page);
  const geom = await geometry(page);
  const focus = await focusCheck(page);
  const pageMetrics = await metrics(page);

  const result = {
    name,
    chapter,
    viewport,
    lineMode: Boolean(lineMode),
    guideOpen: Boolean(guide),
    editorOpen: Boolean(editor),
    screenshot: path.relative(ROOT, screenshot),
    overflow: geom.overflow,
    primaryUnder44: geom.primaryUnder44,
    allUnder44: geom.allUnder44,
    focus,
    violations,
    metrics: pageMetrics,
    errors
  };

  if (editor) {
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => document.querySelector('[data-editor-panel]')?.hidden === true);
  }

  await context.close();
  return result;
}

let browser;

(async () => {
  try {
    await waitForServer();
    browser = await chromium.launch({ headless: true });

    const results = [];
    results.push(await state('desktop-chapter-2', {
      viewport: { width: 1440, height: 900 },
      chapter: '2'
    }));
    results.push(await state('desktop-chapter-2-line', {
      viewport: { width: 1440, height: 900 },
      chapter: '2',
      lineMode: true
    }));
    results.push(await state('desktop-chapter-2-editor', {
      viewport: { width: 1440, height: 900 },
      chapter: '2',
      editor: true,
      lessonTitle: 'Offer validation'
    }));
    results.push(await state('mobile-chapter-2', {
      viewport: { width: 390, height: 844 },
      mobile: true,
      chapter: '2'
    }));
    results.push(await state('mobile-chapter-2-guide', {
      viewport: { width: 390, height: 844 },
      mobile: true,
      chapter: '2',
      guide: true
    }));
    results.push(await state('mobile-chapter-2-line', {
      viewport: { width: 390, height: 844 },
      mobile: true,
      chapter: '2',
      lineMode: true
    }));
    results.push(await state('desktop-chapter-38-editor', {
      viewport: { width: 1440, height: 900 },
      chapter: '38',
      editor: true,
      lessonTitle: 'First commit'
    }));

    const violations = results.flatMap((result) =>
      result.violations.map((violation) => ({ state: result.name, ...violation }))
    );
    const serious = violations.filter((violation) => ['serious', 'critical'].includes(violation.impact));
    const overflowFailures = results.filter((result) => result.overflow > 1);
    const primaryFailures = results.filter((result) => result.primaryUnder44.length > 0);
    const pageFailures = results.filter((result) => result.errors.length > 0);
    const focusFailures = results.filter((result) => !result.focus.ok);

    const report = {
      generatedAt: new Date().toISOString(),
      base: BASE,
      summary: {
        states: results.length,
        axeViolations: violations.length,
        seriousOrCritical: serious.length,
        overflowFailures: overflowFailures.length,
        primaryTargetFailures: primaryFailures.length,
        pageErrorStates: pageFailures.length,
        focusFailures: focusFailures.length
      },
      results
    };
    fs.writeFileSync(REPORT, `${JSON.stringify(report, null, 2)}\n`);

    console.log(`Walkthrough review: ${results.length} states, ${violations.length} axe violations, ${serious.length} serious/critical.`);
    console.log(`Report: ${path.relative(ROOT, REPORT)}`);
    for (const result of results) {
      console.log(
        `  ${result.name}: overflow=${result.overflow}px, violations=${result.violations.length}, ` +
        `focus=${result.focus.ok ? 'ok' : 'FAIL'}, lcp=${result.metrics.lcp?.toFixed(0) ?? 'n/a'}ms, ` +
        `cls=${result.metrics.cls}, transfer=${(result.metrics.transferSize / 1024).toFixed(0)}KB`
      );
    }
    if (serious.length > 0) {
      console.log('\nSerious/critical violations:');
      for (const violation of serious) {
        console.log(`  - ${violation.state} ${violation.id} (${violation.impact}): ${violation.help}`);
      }
    }
    if (overflowFailures.length > 0 || primaryFailures.length > 0 || pageFailures.length > 0 || focusFailures.length > 0) {
      process.exitCode = 1;
    }
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  } finally {
    if (browser) await browser.close().catch(() => {});
    server.kill('SIGTERM');
  }
})();
