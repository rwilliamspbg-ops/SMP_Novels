'use strict';

/**
 * Generate the README demo of the chapter 1 walkthrough.
 *
 * Starts the walkthrough dev server on an isolated port, captures a timed
 * Playwright sequence (prose, scroll, line mode, CodeStudio Run/Check, close,
 * chapter completion), and converts the frames to an optimized GIF with
 * ffmpeg. Requires ffmpeg and Playwright (root devDependency).
 *
 * Usage: npm run demo:walkthrough
 */

const { chromium } = require('playwright');
const { spawn, execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '../../..');
const PORT = 4176;
const BASE = `http://127.0.0.1:${PORT}`;
const OUT = path.join(ROOT, 'docs/walkthrough-chapter-1-demo.gif');
const SCRATCH = process.env.BH_AGENT_WORKSPACE || '/home/ryan/.hermes/profiles/desk-mini/cache/scratch';
const TMP = fs.mkdtempSync(path.join(SCRATCH, 'walkthrough-demo-'));
const FRAMES = path.join(TMP, 'frames');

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
      `scale=${width}:-1:flags=lanczos,split[s0][s1];[s0]palettegen=max_colors=128[p];[s1][p]paletteuse=dither=bayer:bayer_scale=3`,
      '-loop',
      '0',
      OUT
    ],
    { stdio: 'inherit' }
  );
}

(async () => {
  let browser;
  let page;
  let frameIndex = 0;

  async function captureFor(ms) {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      await page.screenshot({
        path: path.join(FRAMES, `frame-${String(++frameIndex).padStart(4, '0')}.png`)
      });
      await sleep(90);
    }
  }

  try {
    await waitForServer();

    browser = await chromium.launch({ headless: true });
    const context = await browser.newContext({
      viewport: { width: 1600, height: 1000 },
      deviceScaleFactor: 1
    });
    page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });

    await page.goto(`${BASE}/walkthrough/`, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => document.querySelectorAll('.wt-chapter').length === 40);
    await page.locator('.wt-chapter[data-id="1"]').click();
    await page.waitForFunction(() =>
      (document.querySelector('[data-title]')?.textContent || '').includes('The Hum')
    );
    await captureFor(2200);

    // Advance through the opening prose so the cue and hum trace move.
    await page.evaluate(() => window.scrollTo({ top: window.innerHeight * 1.4, behavior: 'smooth' }));
    await captureFor(2600);

    // Show the line-by-line view, then return to paragraphs.
    await page.getByRole('button', { name: 'Line mode' }).click();
    await page.waitForFunction(() => document.querySelectorAll('.wt-sentence').length > 20);
    await captureFor(2400);
    await page.getByRole('button', { name: 'Line mode' }).click();
    await page.waitForFunction(() => document.querySelectorAll('.wt-paragraph').length > 10);
    await captureFor(1400);

    // Open the CodeMirror studio, run the starter, and check it.
    await page.getByRole('button', { name: 'Open code studio' }).click();
    await page.waitForSelector('.cm-editor', { state: 'visible' });
    await captureFor(1800);

    await page.locator('[data-action-run]').click();
    await page.waitForFunction(() =>
      /(ran in|executed|passed|error)/i.test(document.querySelector('[data-status]')?.textContent || '')
    );
    await captureFor(1200);

    await page.locator('[data-action-check]').click();
    await page.waitForFunction(() =>
      /Passed 3\/3/i.test(document.querySelector('[data-status]')?.textContent || '')
    );
    await captureFor(2600);

    await page.locator('[data-action-close]').click();
    await page.waitForFunction(() => document.querySelector('[data-editor-panel]')?.hidden === true);
    await captureFor(1400);

    // Finish the chapter so the demo shows the completion state.
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.waitForFunction(() =>
      (document.querySelector('[data-complete-status]')?.textContent || '').includes('Chapter marked complete')
    );
    await captureFor(2600);

    await browser.close();
    browser = null;

    if (errors.length > 0) {
      throw new Error(`page errors:\n${errors.join('\n')}`);
    }

    buildGif(1100, 10);
    if (fs.statSync(OUT).size > 12 * 1024 * 1024) {
      buildGif(900, 8);
    }

    const size = fs.statSync(OUT).size;
    console.log(`wrote ${OUT} (${(size / 1024 / 1024).toFixed(2)} MB, ${frameIndex} frames)`);
  } finally {
    if (browser) await browser.close().catch(() => {});
    server.kill('SIGTERM');
    fs.rmSync(TMP, { recursive: true, force: true });
  }
})();
