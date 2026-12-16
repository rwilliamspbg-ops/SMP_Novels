'use strict';

/**
 * Generate the README demo for the unified /novel/ app.
 *
 * Starts the novel dev server on an isolated port, opens the real unified
 * content/art, plays prologue -> chapter 1 FramePool terminal -> chapter 1
 * console -> chapter 2 warning, and converts the frames to a GIF with ffmpeg.
 * Requires ffmpeg and Playwright (root devDependency).
 *
 * Usage: npm run demo:novel
 */

const { chromium } = require('playwright');
const { spawn, execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '../../..');
const PORT = Number(process.env.NOVEL_DEMO_PORT || 4191);
const BASE = `http://127.0.0.1:${PORT}`;
const OUT = path.join(ROOT, 'docs/novel-demo.gif');
const SCRATCH = process.env.BH_AGENT_WORKSPACE || '/home/ryan/.hermes/profiles/desk-mini/cache/scratch';
const TMP = fs.mkdtempSync(path.join(SCRATCH, 'novel-demo-'));
const FRAMES = path.join(TMP, 'frames');

fs.mkdirSync(SCRATCH, { recursive: true });
fs.mkdirSync(FRAMES, { recursive: true });

const server = spawn(process.execPath, [path.join(__dirname, 'serve.cjs')], {
  cwd: ROOT,
  env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1' },
  stdio: 'ignore'
});

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitForServer() {
  for (let attempt = 0; attempt < 150; attempt += 1) {
    try {
      const response = await fetch(`${BASE}/api/novel/health`);
      if (response.ok) {
        const health = await response.json();
        if (health.source === 'unified' && health.entries === 15) return health;
      }
    } catch {
      // Not listening yet.
    }
    await sleep(100);
  }
  throw new Error('novel dev server did not start with unified content');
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

async function waitForArt(page, label) {
  await page.waitForFunction(
    () => {
      const img = document.querySelector('#novel-play-view .novel-portrait img');
      const stage = document.querySelector('#novel-play-view .novel-stage');
      return Boolean(
        img &&
        img.complete &&
        img.naturalWidth > 0 &&
        stage &&
        stage.getBoundingClientRect().height >= 300
      );
    },
    null,
    { timeout: 15000 }
  );
  await page.waitForFunction(
    () => Boolean(document.querySelector('#novel-play-view .novel-text')),
    null,
    { timeout: 10000 }
  );
  void label;
}

async function choose(page, name, expectedEntry) {
  await page.getByRole('button', { name, exact: false }).first().click();
  await page.waitForFunction(
    (id) => window.brassProtocolNovel?.run?.currentEntry === id,
    expectedEntry,
    { timeout: 15000 }
  );
  await waitForArt(page, expectedEntry);
}

(async () => {
  let browser;
  let page;
  let frameIndex = 0;
  const errors = [];

  try {
    await waitForServer();

    browser = await chromium.launch({ headless: true });
    const context = await browser.newContext({
      viewport: { width: 1100, height: 688 },
      deviceScaleFactor: 1,
      reducedMotion: 'reduce'
    });
    page = await context.newPage();
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });

    await page.goto(`${BASE}/novel/`, { waitUntil: 'networkidle' });
    await page.waitForFunction(
      () => window.brassProtocolNovel?.content?.entries?.length === 15,
      null,
      { timeout: 20000 }
    );
    await page.waitForSelector('#novel-title-view:not([hidden])', { timeout: 10000 });
    await page.evaluate(() => document.fonts?.ready?.catch(() => {}));

    // Prologue: cold open with the brass/steam background and Elias portrait.
    await page.locator('[data-action="begin"]').click();
    await page.waitForSelector('#novel-play-view:not([hidden])', { timeout: 10000 });
    await page.waitForFunction(
      () => window.brassProtocolNovel?.run?.currentEntry === 'prologue',
      null,
      { timeout: 10000 }
    );
    await waitForArt(page, 'prologue');
    await page.waitForFunction(
      () => /hum/i.test(document.querySelector('#novel-play-view .novel-text')?.textContent || ''),
      null,
      { timeout: 10000 }
    );
    for (let end = Date.now() + 2200; Date.now() < end;) {
      await page.screenshot({ path: path.join(FRAMES, `frame-${String(++frameIndex).padStart(4, '0')}.png`) });
      await sleep(90);
    }
    console.log('beat prologue frames', frameIndex);

    // Chapter 1 opening: the FramePool terminal is part of the scene.
    await choose(page, 'Enter the Aegis Core', 'ch-01-open');
    console.log('at ch-01-open');
    for (let end = Date.now() + 2200; Date.now() < end;) {
      await page.screenshot({ path: path.join(FRAMES, `frame-${String(++frameIndex).padStart(4, '0')}.png`) });
      await sleep(90);
    }
    console.log('beat ch-01-open frames', frameIndex);

    // Chapter 1 console: the reused-memory branch.
    await choose(page, 'Examine the terminal yourself', 'ch-01-console');
    console.log('at ch-01-console');
    for (let end = Date.now() + 2200; Date.now() < end;) {
      await page.screenshot({ path: path.join(FRAMES, `frame-${String(++frameIndex).padStart(4, '0')}.png`) });
      await sleep(90);
    }
    console.log('beat ch-01-console frames', frameIndex);

    // Chapter 2 warning: the leak/consensus layer.
    await choose(page, 'Follow the leak to the consensus layer', 'ch-02-warning');
    console.log('at ch-02-warning');
    for (let end = Date.now() + 2200; Date.now() < end;) {
      await page.screenshot({ path: path.join(FRAMES, `frame-${String(++frameIndex).padStart(4, '0')}.png`) });
      await sleep(90);
    }
    console.log('beat ch-02-warning frames', frameIndex);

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