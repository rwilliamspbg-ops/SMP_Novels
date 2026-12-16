'use strict';

/**
 * Generate the expanded walkthrough demo.
 *
 * Captures the 40-entry chapter rail, then three chapters in sequence:
 * chapter 1 (prose, scroll, line mode, CodeMirror Run/Check 3/3, complete),
 * chapter 2 "The Offer" (authored guide, reference, CodeMirror Check 5/5,
 * complete), and chapter 3 "The Charter" (same guide/reference/5/5 flow).
 *
 * Starts an isolated dev server on :4178, records a 10 fps frame sequence,
 * and writes docs/walkthrough-expanded-demo.gif with ffmpeg. Requires
 * Playwright and ffmpeg; the dev server and scratch frames are cleaned up.
 *
 * Usage: npm run demo:walkthrough-expanded
 */

const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { spawn, execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '../../..');
const PORT = 4178;
const BASE = `http://127.0.0.1:${PORT}`;
const OUT = path.join(ROOT, 'docs/walkthrough-expanded-demo.gif');
const SCRATCH = process.env.BH_AGENT_WORKSPACE || '/home/ryan/.hermes/profiles/desk-mini/cache/scratch';
const TMP = fs.mkdtempSync(path.join(SCRATCH, 'walkthrough-expanded-demo-'));
const FRAMES = path.join(TMP, 'frames');
const FPS = 10;
const FRAME_MS = 1000 / FPS;
const WIDTH = 1100;

fs.mkdirSync(SCRATCH, { recursive: true });
fs.mkdirSync(FRAMES, { recursive: true });

const server = spawn(process.execPath, [path.join(__dirname, 'serve.cjs')], {
  env: { ...process.env, PORT: String(PORT) },
  stdio: 'ignore'
});

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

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
  throw new Error('walkthrough dev server did not start');
}

async function waitFor(predicate, timeout = 10000, label = 'condition') {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (await predicate().catch(() => false)) return;
    await sleep(100);
  }
  throw new Error(`timed out waiting for ${label}`);
}

async function waitForPage(page, predicate, timeout = 10000, label = 'condition') {
  try {
    await page.waitForFunction(predicate, null, { timeout });
  } catch {
    throw new Error(`timed out waiting for ${label}`);
  }
}

const titleText = async (page) => (await page.locator('[data-title]').first().textContent()) || '';
const statusText = async (page) => (await page.locator('[data-status]').first().textContent()) || '';

let frameIndex = 0;

async function captureFrames(page, count, label) {
  for (let i = 0; i < count; i += 1) {
    await page.screenshot({
      path: path.join(FRAMES, `frame-${String(++frameIndex).padStart(4, '0')}.png`)
    });
    if (i < count - 1) await sleep(FRAME_MS);
  }
  console.log(`  +${String(count).padStart(2, '0')} frames  ${label}`);
}

async function isGuideOpen(page) {
  return page.evaluate(() => {
    if (window.matchMedia('(max-width: 1180px)').matches) {
      return document.body.classList.contains('guide-open');
    }
    return !document.body.classList.contains('guide-closed');
  });
}

async function openGuide(page) {
  if (!(await isGuideOpen(page))) await page.getByRole('button', { name: 'Guide' }).click();
  await waitForPage(
    page,
    () => {
      if (window.matchMedia('(max-width: 1180px)').matches) {
        return document.body.classList.contains('guide-open');
      }
      return !document.body.classList.contains('guide-closed');
    },
    3000,
    'guide open'
  );
}

async function closeGuide(page) {
  await page.locator('[data-action="guide-close"]').click();
  await waitForPage(
    page,
    () => {
      if (window.matchMedia('(max-width: 1180px)').matches) {
        return !document.body.classList.contains('guide-open');
      }
      return document.body.classList.contains('guide-closed');
    },
    3000,
    'guide closed'
  );
}

async function runEditor(page, label) {
  const before = await statusText(page);
  await page.locator('[data-action-run]').click();
  await waitFor(
    async () => {
      const status = await statusText(page);
      return (
        status !== before &&
        !/running/i.test(status) &&
        /(ran in|executed|passed|error)/i.test(status)
      );
    },
    8000,
    `${label} run`
  );
}

async function checkEditor(page, label, expected) {
  await page.locator('[data-action-check]').click();
  await waitFor(
    async () => new RegExp(expected).test(await statusText(page)),
    8000,
    `${label} check`
  );
}

async function completeChapter(page, label) {
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await waitForPage(
    page,
    () =>
      (document.querySelector('[data-complete-status]')?.textContent || '').includes(
        'Chapter marked complete'
      ),
    5000,
    `${label} complete`
  );
}

function buildGif(width, fps) {
  execFileSync(
    'ffmpeg',
    [
      '-y',
      '-framerate',
      String(fps),
      '-i',
      path.join(FRAMES, 'frame-%04d.png'),
      '-vf',
      `scale=${width}:-1:flags=lanczos,split[s0][s1];[s0]palettegen=max_colors=128:stats_mode=diff[p];[s1][p]paletteuse=dither=bayer:bayer_scale=3`,
      '-loop',
      '0',
      OUT
    ],
    { stdio: 'inherit' }
  );
}

(async () => {
  let browser;
  const errors = [];

  try {
    await waitForServer();

    browser = await chromium.launch({ headless: true });
    const context = await browser.newContext({
      viewport: { width: 1600, height: 1000 },
      deviceScaleFactor: 1
    });
    const page = await context.newPage();
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });

    await page.goto(`${BASE}/walkthrough/`, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => document.querySelectorAll('.wt-chapter').length === 40);

    // Intro: the full 40-entry rail, its end (chapter 38/Epilogue), and the top.
    await captureFrames(page, 8, 'chapter rail');
    await page.locator('[data-rail]').evaluate((el) => el.scrollTo(0, el.scrollHeight));
    await waitForPage(
      page,
      () => {
        const el = document.querySelector('[data-rail]');
        return Boolean(el && el.scrollTop + el.clientHeight >= el.scrollHeight - 2);
      },
      3000,
      'rail scrolled to end'
    );
    await captureFrames(page, 6, 'rail end (chapter 38/Epilogue)');
    await page.locator('[data-rail]').evaluate((el) => el.scrollTo(0, 0));
    await waitForPage(
      page,
      () => {
        const el = document.querySelector('[data-rail]');
        return Boolean(el && el.scrollTop === 0);
      },
      3000,
      'rail scrolled to top'
    );
    await captureFrames(page, 5, 'rail top');

    // Chapter 1: prose, line mode, CodeMirror Run/Check 3/3, complete.
    await page.locator('.wt-chapter[data-id="1"]').click();
    await waitFor(
      async () => (await titleText(page)).includes('The Hum'),
      5000,
      'chapter 1 title'
    );
    await captureFrames(page, 6, 'chapter 1 opening');

    await page.evaluate(() => window.scrollTo({ top: window.innerHeight * 1.4, behavior: 'smooth' }));
    await waitForPage(page, () => window.scrollY > 100, 3000, 'chapter 1 scroll');
    await captureFrames(page, 8, 'chapter 1 prose scroll');

    await page.getByRole('button', { name: 'Line mode' }).click();
    await page.waitForFunction(() => document.querySelectorAll('.wt-sentence').length > 20, 5000, 'line mode sentences');
    await captureFrames(page, 7, 'chapter 1 line mode');

    await page.getByRole('button', { name: 'Line mode' }).click();
    await page.waitForFunction(() => document.querySelectorAll('.wt-paragraph').length > 10, 5000, 'paragraph mode');
    await captureFrames(page, 5, 'chapter 1 paragraphs');

    await page.getByRole('button', { name: 'Open code studio' }).click();
    await page.waitForSelector('.cm-editor', { state: 'visible' });
    await captureFrames(page, 7, 'chapter 1 code studio');

    await runEditor(page, 'chapter 1');
    await captureFrames(page, 5, 'chapter 1 run result');

    await checkEditor(page, 'chapter 1', 'Passed 3\\/3');
    await captureFrames(page, 12, 'chapter 1 Passed 3/3');

    await page.locator('[data-action-close]').click();
    await page.waitForFunction(
      () => document.querySelector('[data-editor-panel]')?.hidden === true,
      3000,
      'chapter 1 editor closed'
    );
    await captureFrames(page, 5, 'chapter 1 editor closed');

    await completeChapter(page, 'chapter 1');
    await captureFrames(page, 12, 'chapter 1 complete');

    // Chapter 2: authored guide, reference, CodeMirror Check 5/5, complete.
    await page.locator('.wt-chapter[data-id="2"]').click();
    await waitFor(
      async () => (await titleText(page)).includes('The Offer'),
      5000,
      'chapter 2 title'
    );
    await captureFrames(page, 6, 'chapter 2 opening');

    await openGuide(page);
    await page.waitForFunction(
      () => (document.querySelector('[data-guide-body]')?.textContent || '').includes('offer intake'),
      3000,
      'chapter 2 guide'
    );
    await captureFrames(page, 10, 'chapter 2 authored guide');
    await closeGuide(page);

    await page.getByRole('button', { name: 'Open code studio' }).click();
    await page.waitForSelector('.cm-editor', { state: 'visible' });
    await page.waitForFunction(
      () => (document.querySelector('[data-lesson-title]')?.textContent || '').includes('Offer validation'),
      5000,
      'chapter 2 lesson'
    );
    await captureFrames(page, 8, 'chapter 2 code studio');

    await runEditor(page, 'chapter 2');
    await captureFrames(page, 5, 'chapter 2 run result');

    await page.getByRole('button', { name: 'Use reference' }).click();
    await sleep(300);
    await captureFrames(page, 5, 'chapter 2 reference loaded');

    await checkEditor(page, 'chapter 2', 'Passed 5\\/5');
    await captureFrames(page, 12, 'chapter 2 Passed 5/5');

    await page.locator('[data-action-close]').click();
    await page.waitForFunction(
      () => document.querySelector('[data-editor-panel]')?.hidden === true,
      3000,
      'chapter 2 editor closed'
    );
    await captureFrames(page, 5, 'chapter 2 editor closed');

    await completeChapter(page, 'chapter 2');
    await captureFrames(page, 10, 'chapter 2 complete');

    // Chapter 3: authored guide, reference, CodeMirror Check 5/5, complete.
    await page.locator('.wt-chapter[data-id="3"]').click();
    await waitFor(
      async () => (await titleText(page)).includes('The Charter'),
      5000,
      'chapter 3 title'
    );
    await captureFrames(page, 6, 'chapter 3 opening');

    await openGuide(page);
    await page.waitForFunction(
      () => (document.querySelector('[data-guide-body]')?.textContent || '').toLowerCase().includes('clause'),
      3000,
      'chapter 3 guide'
    );
    await captureFrames(page, 8, 'chapter 3 authored guide');
    await closeGuide(page);

    await page.getByRole('button', { name: 'Open code studio' }).click();
    await page.waitForSelector('.cm-editor', { state: 'visible' });
    await page.waitForFunction(
      () => (document.querySelector('[data-lesson-title]')?.textContent || '').includes('Clause parser'),
      5000,
      'chapter 3 lesson'
    );
    await captureFrames(page, 6, 'chapter 3 code studio');

    await runEditor(page, 'chapter 3');
    await captureFrames(page, 5, 'chapter 3 run result');

    await page.getByRole('button', { name: 'Use reference' }).click();
    await sleep(300);
    await captureFrames(page, 5, 'chapter 3 reference loaded');

    await checkEditor(page, 'chapter 3', 'Passed 5\\/5');
    await captureFrames(page, 10, 'chapter 3 Passed 5/5');

    await page.locator('[data-action-close]').click();
    await page.waitForFunction(
      () => document.querySelector('[data-editor-panel]')?.hidden === true,
      3000,
      'chapter 3 editor closed'
    );
    await captureFrames(page, 5, 'chapter 3 editor closed');

    await completeChapter(page, 'chapter 3');
    await captureFrames(page, 8, 'chapter 3 complete');

    // Outro: show the rail top with completed chapters 1-3.
    await page.locator('[data-rail]').evaluate((el) => el.scrollTo(0, 0));
    await waitForPage(
      page,
      () => {
        const el = document.querySelector('[data-rail]');
        return Boolean(el && el.scrollTop === 0);
      },
      3000,
      'rail back to top'
    );
    await captureFrames(page, 6, 'outro rail');

    await browser.close();
    browser = null;

    assert.ok(frameIndex > 0, 'no frames captured');
    if (errors.length > 0) throw new Error(`page errors:\n${errors.join('\n')}`);

    buildGif(WIDTH, FPS);
    let size = fs.statSync(OUT).size;
    if (size > 8 * 1024 * 1024) {
      buildGif(900, FPS);
      size = fs.statSync(OUT).size;
    }
    if (size > 8 * 1024 * 1024) {
      buildGif(900, 8);
      size = fs.statSync(OUT).size;
    }

    console.log(
      `wrote ${OUT} (${(size / 1024 / 1024).toFixed(2)} MB, ${frameIndex} frames, ${(frameIndex / FPS).toFixed(1)}s)`
    );
  } finally {
    if (browser) await browser.close().catch(() => {});
    server.kill('SIGTERM');
    fs.rmSync(TMP, { recursive: true, force: true });
  }
})();