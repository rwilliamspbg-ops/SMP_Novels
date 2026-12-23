#!/usr/bin/env node
'use strict';

/**
 * artifacts/demo/demo-film.cjs
 *
 * Records a silent 1440x900 Playwright demo of the unified techno-thriller:
 *
 *   1. /novel/ prologue (title card + cold open)
 *   2. /novel/ ch-01-open with the diegetic FramePool terminal
 *      (fill a safe pool, run the diagnostic, show the pass)
 *   3. Root app Sandbox: register/login a unique user, open the Sandbox view
 *   4. Root app Sandbox free practice lab (chapter1_framepool), run/check a
 *      safe FramePool solution, show the 3/3 pass
 *   5. Root app Sandbox blank_lab, run console.log('sandbox-ok')
 *
 * The film is silent by construction: Playwright's recordVideo is used without
 * recordAudio, so the WebM has a video stream and no audio track. Audio muxing
 * is a separate, later step and is intentionally not done here.
 *
 * This script never modifies app content, asset manifests, or audio. It also
 * never commits, pushes, or switches branches.
 *
 * Usage:
 *   node artifacts/demo/demo-film.cjs
 *   node artifacts/demo/demo-film.cjs --smoke --no-video
 *   BASE_NOVEL=... BASE_ROOT=... CHROMIUM_EXECUTABLE_PATH=... node artifacts/demo/demo-film.cjs
 *
 * Environment:
 *   BASE_NOVEL                 novel base URL (default http://127.0.0.1:4175/novel/)
 *   BASE_ROOT                  root app URL (default http://127.0.0.1:3001/)
 *   CHROMIUM_EXECUTABLE_PATH   Chromium executable (Playwright 1.60 workaround)
 *   DEMO_OUT                   output .webm path (default artifacts/demo/demo-film.webm)
 *   HOLD_SCALE                 multiply all pacing holds (default 1)
 *   START_SERVERS=1            spawn missing servers instead of exiting
 *   STRICT_UI=1                fail if the Sandbox mislabels a successful run
 *
 * Options:
 *   --out <path.webm>       output video path (must end in .webm)
 *   --no-video              functional run only; do not record
 *   --smoke                 short holds (0.12x); still records unless --no-video
 *   --start-servers         spawn missing novel/backend servers
 *   --keep-servers          with --start-servers, leave spawned servers running
 *   --strict-ui             turn the known Sandbox mislabel warning into a failure
 *   --help                  show this help
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const DEMO_DIR = path.join(ROOT, 'artifacts', 'demo');
const DEFAULT_NOVEL = 'http://127.0.0.1:4175/novel/';
const DEFAULT_ROOT = 'http://127.0.0.1:3001/';
const VIEWPORT = { width: 1440, height: 900 };

// Solutions lifted from the project's own E2E suites so the demo exercises the
// same safe code the tests use.
const NOVEL_POOL = `function createPool(frameSize) {
  const free = [];
  const checkedOut = new Set();

  return {
    acquire() {
      if (free.length > 0) {
        const buffer = free.pop();
        checkedOut.add(buffer);
        return buffer;
      }
      const buffer = new Uint8Array(frameSize);
      checkedOut.add(buffer);
      return buffer;
    },
    release(buffer) {
      if (!buffer || buffer.length !== frameSize) return;
      if (!checkedOut.has(buffer)) return;
      checkedOut.delete(buffer);
      free.push(buffer);
    }
  };
}`;

const SANDBOX_POOL = `function solution(frameSize) {
  const free = [];

  return {
    acquire() {
      return free.pop() || new Uint8Array(frameSize);
    },
    release(buffer) {
      if (buffer.length === frameSize) free.push(buffer);
    }
  };
}`;

const BLANK_CODE = `console.log('sandbox-ok');`;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function parseArgs(argv) {
  const opts = {
    out: path.join(DEMO_DIR, 'demo-film.webm'),
    video: true,
    smoke: false,
    startServers: false,
    keepServers: false,
    strictUi: process.env.STRICT_UI === '1',
    holdScale: 1,
    chromium: process.env.CHROMIUM_EXECUTABLE_PATH || undefined
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    switch (arg) {
      case '--out':
        opts.out = path.resolve(ROOT, argv[++i]);
        break;
      case '--no-video':
        opts.video = false;
        break;
      case '--smoke':
        opts.smoke = true;
        opts.holdScale = 0.12;
        break;
      case '--start-servers':
        opts.startServers = true;
        break;
      case '--keep-servers':
        opts.keepServers = true;
        break;
      case '--strict-ui':
        opts.strictUi = true;
        break;
      case '--hold-scale': {
        const value = Number(argv[++i]);
        if (!Number.isFinite(value) || value <= 0) throw new Error('--hold-scale needs a positive number');
        opts.holdScale = value;
        break;
      }
      case '--help':
      case '-h':
        process.stdout.write(`${readmeUsage()}\n`);
        process.exit(0);
        break;
      default:
        throw new Error(`Unknown argument: ${arg}`);
    }
  }

  if (process.env.DEMO_OUT) opts.out = path.resolve(ROOT, process.env.DEMO_OUT);
  if (process.env.HOLD_SCALE) {
    const value = Number(process.env.HOLD_SCALE);
    if (!Number.isFinite(value) || value <= 0) throw new Error('HOLD_SCALE must be a positive number');
    opts.holdScale = value;
  }
  if (!opts.out.toLowerCase().endsWith('.webm')) {
    throw new Error(`Output must be a .webm file (Playwright records WebM): ${opts.out}`);
  }
  return opts;
}

function readmeUsage() {
  return [
    'Usage: node artifacts/demo/demo-film.cjs [options]',
    '',
    'Options:',
    '  --out <path.webm>     output video (default artifacts/demo/demo-film.webm)',
    '  --no-video            functional run without recording',
    '  --smoke               short holds (0.12x); still records unless --no-video',
    '  --start-servers       spawn missing novel/backend servers',
    '  --keep-servers        with --start-servers, leave spawned servers running',
    '  --strict-ui           fail if Sandbox labels a successful run as an error',
    '  --hold-scale <n>      multiply pacing holds (default 1)',
    '  -h, --help            show this help',
    '',
    'Environment: BASE_NOVEL, BASE_ROOT, CHROMIUM_EXECUTABLE_PATH, DEMO_OUT,',
    'HOLD_SCALE, START_SERVERS, STRICT_UI'
  ].join('\n');
}

function normalizeNovelBase(value) {
  const url = new URL(value);
  if (url.pathname === '/' || url.pathname === '') url.pathname = '/novel/';
  else if (!url.pathname.endsWith('/')) url.pathname += '/';
  return url.toString();
}

function normalizeRootBase(value) {
  const url = new URL(value);
  if (url.pathname === '') url.pathname = '/';
  return url.toString();
}

const novelBase = normalizeNovelBase(process.env.BASE_NOVEL || DEFAULT_NOVEL);
const rootBase = normalizeRootBase(process.env.BASE_ROOT || DEFAULT_ROOT);

const opts = parseArgs(process.argv.slice(2));
const holdScale = opts.holdScale;
const DEMO_START = Date.now();

async function hold(ms) {
  await sleep(Math.max(120, Math.round(ms * holdScale)));
}

const timeline = [];
let currentSection = null;

function startSection(name) {
  currentSection = { name, start: Date.now() };
  console.log(`\n▶ ${name}`);
  console.log(`  start ${new Date(currentSection.start).toISOString()} (+${((Date.now() - DEMO_START) / 1000).toFixed(2)}s)`);
}

function endSection(note = '') {
  if (!currentSection) return;
  currentSection.end = Date.now();
  currentSection.duration = (currentSection.end - currentSection.start) / 1000;
  currentSection.note = note;
  timeline.push(currentSection);
  console.log(`  end   ${new Date(currentSection.end).toISOString()} (+${((currentSection.end - DEMO_START) / 1000).toFixed(2)}s) — ${currentSection.duration.toFixed(2)}s${note ? ` — ${note}` : ''}`);
  currentSection = null;
}

async function section(name, fn) {
  startSection(name);
  try {
    await fn();
    endSection('ok');
  } catch (error) {
    endSection(`FAILED: ${error.message}`);
    throw error;
  }
}

function writeTimeline(failed) {
  if (!opts.video || failed) return;
  const videoPath = path.resolve(opts.out);
  const base = path.basename(videoPath, path.extname(videoPath));
  const timelinePath = path.join(path.dirname(videoPath), `${base}.timeline.json`);
  const total = timeline.reduce((sum, item) => sum + (item.duration || 0), 0);
  const payload = {
    generatedAt: new Date().toISOString(),
    video: videoPath,
    sections: timeline.map((item, index) => ({
      index: index + 1,
      name: item.name,
      start: new Date(item.start).toISOString(),
      end: item.end ? new Date(item.end).toISOString() : null,
      duration: item.duration,
      note: item.note || null
    })),
    totalSectionSeconds: total
  };
  fs.writeFileSync(timelinePath, `${JSON.stringify(payload, null, 2)}\n`);
  console.log(`\nTimeline: ${timelinePath}`);
}

function printTimeline() {
  console.log('\nSection timeline');
  for (const item of timeline) {
    const start = new Date(item.start).toISOString();
    const end = item.end ? new Date(item.end).toISOString() : '(not finished)';
    console.log(`  ${item.name}`);
    console.log(`    start ${start}  end ${end}  duration ${item.duration ? item.duration.toFixed(2) + 's' : 'n/a'}`);
  }
  const total = timeline.reduce((sum, item) => sum + (item.duration || 0), 0);
  console.log(`  total section time: ${total.toFixed(2)}s`);
}

// ---------------------------------------------------------------------------
// Servers
// ---------------------------------------------------------------------------

async function isUp(url, timeoutMs = 3000) {
  try {
    const response = await fetch(url, { method: 'GET' });
    return response.status < 500;
  } catch {
    return false;
  }
}

async function waitForHttp(url, label, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  let lastError;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url, { method: 'GET' });
      if (response.status < 500) return response;
      lastError = new Error(`${url} returned ${response.status}`);
    } catch (error) {
      lastError = error;
    }
    await sleep(250);
  }
  throw new Error(`Timed out waiting for ${label} (${url}): ${lastError?.message || 'no response'}`);
}

function spawnServer(label, command, args, cwd, env) {
  const child = spawn(command, args, {
    cwd,
    env: { ...process.env, ...env },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let output = '';
  child.stdout.on('data', (chunk) => { output += chunk.toString(); });
  child.stderr.on('data', (chunk) => { output += chunk.toString(); });
  child.on('exit', (code, signal) => {
    console.log(`[server] ${label} exited (${signal || code})`);
  });
  return { child, label, get output() { return output; } };
}

async function ensureServers(startServers) {
  const novelHealth = new URL('/api/novel/health', novelBase).toString();
  const rootUrl = `${rootBase}/`;
  const [novelUp, rootUp] = await Promise.all([isUp(novelHealth), isUp(rootUrl)]);

  if (novelUp && rootUp) {
    console.log('Servers: both already running; using the existing processes.');
    return { spawned: [] };
  }

  if (!startServers) {
    console.error('Servers are not reachable:');
    if (!novelUp) console.error(`  novel: ${novelHealth} did not respond`);
    if (!rootUp) console.error(`  root:   ${rootUrl} did not respond`);
    console.error('Start them (for example the novel static server on :4175 and the backend on :3001),');
    console.error('or re-run with --start-servers to let this script spawn missing servers.');
    process.exitCode = 2;
    return { spawned: [], missing: true };
  }

  console.log('Servers: starting missing processes...');
  const spawned = [];
  if (!novelUp) {
    const port = new URL(novelBase).port || '80';
    spawned.push(spawnServer('novel', process.execPath, [path.join(ROOT, 'frontend', 'novel', 'tools', 'serve.cjs')], ROOT, {
      PORT: port,
      HOST: '127.0.0.1'
    }));
  }
  if (!rootUp) {
    const port = new URL(rootBase).port || '3001';
    spawned.push(spawnServer('root', process.execPath, ['src/server_fastify.js'], path.join(ROOT, 'backend'), { PORT: port }));
  }

  try {
    if (!novelUp) await waitForHttp(novelHealth, 'novel health', 20000);
    if (!rootUp) await waitForHttp(rootUrl, 'root app', 20000);
  } catch (error) {
    console.error(error.message);
    for (const entry of spawned) console.error(`--- ${entry.label} output ---\n${entry.output.slice(-4000)}`);
    process.exitCode = 2;
    return { spawned, missing: true };
  }
  console.log('Servers: both up.');
  return { spawned };
}

// ---------------------------------------------------------------------------
// Sandbox UI helper
// ---------------------------------------------------------------------------

/**
 * The current Sandbox build labels every successful check/run as
 * "Execution failed" (buildReport treats an empty worker error as an
 * execution failure before it handles check mode), while the status, exit
 * status, and PASS lines are correct. Assert the semantics, warn about the
 * label, and let STRICT_UI=1 turn the warning into a failure so a future UI
 * fix can be gated without modifying app content.
 */
async function sandboxUiReport(page, { strict = false } = {}) {
  const output = ((await page.locator('#sandbox-panel .lesson-output').first().textContent()) || '').trim();
  const status = ((await page.locator('#sandbox-panel .lesson-status').first().textContent()) || '').trim();
  const mislabeled = /Execution failed/i.test(output) && !/error|failed/i.test(status);
  if (mislabeled) {
    const message = `Sandbox UI labels a successful run as "Execution failed" (status: "${status}"); this is a current-build UX bug, not a demo failure`;
    if (strict) throw new Error(message);
    console.log(`  WARNING: ${message}`);
  }
  return { output, status };
}

// ---------------------------------------------------------------------------
// Section 1: /novel/ prologue
// ---------------------------------------------------------------------------

async function recordNovelPrologue(page) {
  await page.goto(novelBase, { waitUntil: 'domcontentloaded', timeout: 20000 });
  await page.waitForFunction(() => window.brassProtocolNovel?.content?.entries?.length > 0, null, { timeout: 20000 });
  await page.waitForSelector('#novel-title-view:not([hidden])', { timeout: 10000 });

  const source = await page.evaluate(() => window.brassProtocolNovel?.source);
  const entries = await page.evaluate(() => window.brassProtocolNovel?.content?.entries?.length);
  console.log(`  novel source: ${source}; entries: ${entries}`);

  const title = page.locator('#novel-title-view .novel-title').first();
  assert.equal(await title.isVisible(), true, 'novel title should be visible');
  assert.match((await title.textContent()).replace(/\s+/g, ' '), /The Brass Protocol/, 'unexpected novel title');

  const begin = page.getByRole('button', { name: /Begin the prototype|Continue saved run/ }).first();
  assert.equal(await begin.isVisible(), true, 'novel primary CTA should be visible');
  assert.match((await begin.innerText()).trim(), /Begin the prototype/, 'expected a fresh prologue, not a saved-run resume');

  await hold(4000); // let the title card breathe
  await begin.click();
  await page.waitForSelector('#novel-play-view:not([hidden])', { timeout: 10000 });
  await page.waitForFunction(() => window.brassProtocolNovel.run.currentEntry === 'prologue', null, { timeout: 10000 });

  const text = page.locator('#novel-play-view .novel-text').first();
  await text.scrollIntoViewIfNeeded();
  assert.equal(await text.isVisible(), true, 'prologue text should be visible');
  const prose = (await text.textContent()).replace(/\s+/g, ' ').trim();
  assert.match(prose, /hum|Elias|Aegis/i, 'prologue should open on the hum/Elias/Aegis premise');
  console.log(`  prologue: ${prose.length} chars of cold-open prose`);
  await hold(16000);
}

// ---------------------------------------------------------------------------
// Section 2: /novel/ ch-01-open + FramePool terminal
// ---------------------------------------------------------------------------

async function recordNovelFramePool(page) {
  // The prologue's single choice leads into ch-01-open, which hosts the
  // diegetic FramePool terminal.
  await page.locator('#novel-play-view .novel-choice').first().click();
  await page.waitForFunction(() => window.brassProtocolNovel.run.currentEntry === 'ch-01-open', null, { timeout: 10000 });
  await page.waitForSelector('#novel-play-view .novel-terminal', { timeout: 10000 });

  assert.equal(await page.locator('#novel-play-view .novel-terminal').count(), 1, 'expected one diegetic FramePool terminal');
  assert.equal(await page.locator('#novel-play-view .novel-choice').count(), 2, 'expected two ch-01 choices');

  const terminal = page.locator('#novel-play-view .novel-terminal').first();
  await terminal.scrollIntoViewIfNeeded();
  assert.equal(await terminal.isVisible(), true, 'FramePool terminal should be visible');
  console.log('  terminal: FramePool zero-copy buffer reuse');
  await hold(6000);

  const audio = page.locator('#novel-play-view [data-action="toggle-audio"]');
  if (await audio.count()) {
    assert.match((await audio.first().textContent()).trim(), /Audio off/, 'novel audio should start off for a silent film');
  }

  const editor = page.locator('#novel-play-view .novel-code-editor').first();
  await editor.fill(NOVEL_POOL);
  assert.ok((await editor.inputValue()).trim().length > 100, 'FramePool editor should contain the safe pool');
  await hold(1500);

  await page.getByRole('button', { name: 'Run diagnostic' }).click();
  await page.waitForFunction(
    () => window.brassProtocolNovel?.run?.codeBeats?.chapter1_framepool?.status === 'completed',
    null,
    { timeout: 10000 }
  );
  await page.waitForFunction(
    () => document.querySelector('.novel-code-status')?.dataset.state === 'complete',
    null,
    { timeout: 5000 }
  );

  const status = ((await page.locator('.novel-code-status').first().textContent()) || '').replace(/\s+/g, ' ').trim();
  assert.match(status, /complet|pass/i, `FramePool diagnostic should pass, got: "${status}"`);
  console.log(`  diagnostic: ${status}`);
  await hold(12000);
}

// ---------------------------------------------------------------------------
// Section 3: root app register/login + open Sandbox
// ---------------------------------------------------------------------------

async function recordRootRegister(page) {
  await page.goto(rootBase, { waitUntil: 'domcontentloaded', timeout: 20000 });
  await page.waitForFunction(() => {
    const auth = document.getElementById('auth-panel');
    const story = document.getElementById('story-panel');
    return (auth && !auth.hidden) || (story && !story.hidden);
  }, null, { timeout: 20000 });

  const storyVisible = await page.locator('#story-panel').isVisible().catch(() => false);
  let username;
  if (storyVisible) {
    username = (await page.locator('#user-label').textContent().catch(() => '')) || '(existing session)';
    console.log(`  root app: already authenticated as ${username}; skipping registration`);
  } else {
    const toggle = page.locator('#toggle-mode');
    await toggle.waitFor({ state: 'visible', timeout: 10000 });
    // The root app renders the landing and auth panels together and can still
    // be settling its first paint; retry the mode switch instead of assuming
    // one click landed.
    let switched = false;
    let lastClickError = null;
    await page.waitForTimeout(500);
    for (let attempt = 0; attempt < 6; attempt += 1) {
      if (/create/i.test(await page.locator('#auth-submit').innerText())) {
        switched = true;
        break;
      }
      try {
        await toggle.click({ timeout: 3000 });
      } catch (error) {
        lastClickError = error;
      }
      await page.waitForTimeout(400);
    }
    if (!switched) {
      throw new Error(`could not switch the root auth form to registration mode${lastClickError ? ` (${lastClickError.message})` : ''}`);
    }
    await page.waitForFunction(
      () => /create/i.test(document.getElementById('auth-submit')?.textContent || ''),
      null,
      { timeout: 5000 }
    );

    username = `demo_${Date.now().toString(36)}_${Math.floor(Math.random() * 100000)}`;
    assert.ok(username.length >= 3 && username.length <= 32, 'username must be 3-32 characters');
    await page.locator('#username').fill(username);
    await page.locator('#password').fill('password123');
    await page.locator('#auth-submit').click();
    await page.waitForFunction(() => !document.getElementById('story-panel').hidden, null, { timeout: 20000 });
    await page.waitForFunction(
      (expected) => document.getElementById('user-label')?.textContent === expected,
      username,
      { timeout: 10000 }
    );
    console.log(`  root app: registered unique user ${username}`);
  }

  // Show the authenticated reader briefly, then open the Sandbox view.
  await page.waitForSelector('#view-sandbox', { timeout: 10000 });
  await hold(4000);
  await page.click('#view-sandbox');
  await page.waitForFunction(() => !document.getElementById('sandbox-panel').hidden, null, { timeout: 20000 });
  await page.waitForSelector(
    '#sandbox-panel .sandbox-catalog-item[data-lesson-id="chapter1_framepool"]',
    { timeout: 20000 }
  );
  console.log('  root app: Sandbox catalog ready');
  await hold(4000);
}

// ---------------------------------------------------------------------------
// Section 4: Sandbox free practice lab (FramePool)
// ---------------------------------------------------------------------------

async function recordRootFreeLab(page, { strictUi }) {
  const item = page.locator('#sandbox-panel .sandbox-catalog-item[data-lesson-id="chapter1_framepool"]');
  await item.click();
  await page.waitForFunction(
    () => document.querySelector('#sandbox-panel .lesson-title')?.textContent.includes('FramePool'),
    null,
    { timeout: 20000 }
  );

  const title = page.locator('#sandbox-panel .lesson-title').first();
  assert.match((await title.textContent()).trim(), /FramePool/, 'expected the FramePool free lab');
  const editor = page.locator('#sandbox-panel .code-editor').first();
  await editor.waitFor({ state: 'visible', timeout: 20000 });
  console.log('  free lab: FramePool zero-copy buffer reuse');
  await hold(6000);

  // The Sandbox panel is taller than 900px. Show the lesson, scroll to the
  // editor/toolbar, type, then scroll the output into view for the result.
  await page.evaluate(() => window.scrollTo(0, 380));
  await page.waitForTimeout(200);
  await editor.fill(SANDBOX_POOL);
  assert.ok((await editor.inputValue()).trim().length > 100, 'Sandbox editor should contain the safe FramePool solution');
  await hold(2000);

  await page.click('#sandbox-panel .lesson-check');
  await page.waitForFunction(
    () => document.querySelector('#sandbox-panel .lesson-status')?.textContent.includes('Passed 3/3'),
    null,
    { timeout: 20000 }
  );

  const { output, status } = await sandboxUiReport(page, { strict: strictUi });
  assert.match(status, /Passed 3\/3/, `expected a 3/3 pass, got: "${status}"`);
  assert.match(output, /PASS\s+Returns a frame/, 'expected the "Returns a frame" check to pass');
  console.log(`  free lab result: ${status}`);

  await page.locator('#sandbox-panel .lesson-output').first().scrollIntoViewIfNeeded();
  await hold(12000);
}

// ---------------------------------------------------------------------------
// Section 5: Sandbox blank lab console.log('sandbox-ok')
// ---------------------------------------------------------------------------

async function recordRootBlankLab(page, { strictUi }) {
  const item = page.locator('#sandbox-panel .sandbox-catalog-item[data-lesson-id="blank_lab"]');
  await item.click();
  await page.waitForFunction(
    () => document.querySelector('#sandbox-panel .lesson-title')?.textContent.toLowerCase().includes('blank'),
    null,
    { timeout: 20000 }
  );

  const title = page.locator('#sandbox-panel .lesson-title').first();
  assert.match((await title.textContent()).trim(), /blank lab/i, 'expected the blank lab');
  const editor = page.locator('#sandbox-panel .code-editor').first();
  await editor.waitFor({ state: 'visible', timeout: 20000 });
  console.log('  blank lab: free-form console.log');
  await hold(4000);

  await page.evaluate(() => window.scrollTo(0, 380));
  await page.waitForTimeout(200);
  await editor.fill(BLANK_CODE);
  await hold(1500);

  await page.click('#sandbox-panel .lesson-run');
  await page.waitForFunction(
    () => document.querySelector('#sandbox-panel .lesson-output')?.textContent.includes('sandbox-ok'),
    null,
    { timeout: 20000 }
  );
  await page.waitForFunction(
    () => /Complete/i.test(document.querySelector('#sandbox-panel .lesson-status')?.textContent || ''),
    null,
    { timeout: 5000 }
  );

  const { output, status } = await sandboxUiReport(page, { strict: strictUi });
  assert.match(output, /sandbox-ok/, "expected the blank lab to print 'sandbox-ok'");
  assert.match(status, /Complete/i, `expected the blank lab to complete, got: "${status}"`);
  assert.equal(await page.locator('#sandbox-panel .lesson-check').isDisabled(), true, 'blank lab should have no checks');
  console.log(`  blank lab result: ${status}`);

  await page.locator('#sandbox-panel .lesson-output').first().scrollIntoViewIfNeeded();
  await hold(12000);
}

// ---------------------------------------------------------------------------
// Video output
// ---------------------------------------------------------------------------

function finalizeVideo(videoDir, outPath, failed) {
  const files = fs.readdirSync(videoDir).filter((name) => name.endsWith('.webm'));
  if (files.length === 0) return null;
  if (files.length > 1) throw new Error(`Expected one recorded video, found ${files.length}: ${files.join(', ')}`);
  const source = path.join(videoDir, files[0]);
  const target = failed ? outPath.replace(/\.webm$/i, '') + '.failed.webm' : outPath;
  fs.mkdirSync(path.dirname(target), { recursive: true });
  try {
    fs.renameSync(source, target);
  } catch {
    fs.copyFileSync(source, target);
    fs.unlinkSync(source);
  }
  return target;
}

function probeVideo(file) {
  const result = spawnSync('ffprobe', [
    '-v', 'error',
    '-show_entries', 'stream=codec_type,codec_name,width,height',
    '-show_entries', 'format=duration',
    '-of', 'json',
    file
  ], { encoding: 'utf8' });
  if (result.status !== 0) return null;
  try { return JSON.parse(result.stdout); } catch { return null; }
}

function describeProbe(file) {
  const probe = probeVideo(file);
  if (!probe) return 'ffprobe unavailable or could not read the file';
  const streams = (probe.streams || []).map((stream) => {
    if (stream.codec_type === 'video') {
      return `video ${stream.width}x${stream.height} ${stream.codec_name}`;
    }
    return `${stream.codec_type} ${stream.codec_name}`;
  });
  const hasAudio = (probe.streams || []).some((stream) => stream.codec_type === 'audio');
  const duration = probe.format?.duration ? `${Number(probe.format.duration).toFixed(2)}s` : 'unknown';
  return `${streams.join(', ')}; duration ${duration}; ${hasAudio ? 'HAS AUDIO' : 'no audio stream (silent)'}`;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  fs.mkdirSync(DEMO_DIR, { recursive: true });
  const videoDir = path.join(DEMO_DIR, '.video');
  fs.rmSync(videoDir, { recursive: true, force: true });
  if (opts.video) fs.mkdirSync(videoDir, { recursive: true });

  console.log(`Demo film: ${novelBase} + ${rootBase}`);
  console.log(`Output: ${opts.video ? opts.out : '(disabled, --no-video)'}`);
  console.log(`Hold scale: ${holdScale}${opts.smoke ? ' (smoke)' : ''}`);

  const servers = await ensureServers(opts.startServers);
  if (servers.missing) return;

  let browser;
  let context;
  let videoPath = null;
  let failure = null;

  try {
    browser = await chromium.launch(opts.chromium ? { executablePath: opts.chromium } : {});
    const contextOptions = { viewport: VIEWPORT };
    if (opts.video) {
      // recordAudio is intentionally omitted: the film is silent.
      contextOptions.recordVideo = { dir: videoDir, size: VIEWPORT };
    }
    context = await browser.newContext(contextOptions);
    const page = await context.newPage();

    const pageErrors = [];
    page.on('pageerror', (error) => {
      pageErrors.push(error.message);
      console.log('  [pageerror]', error.message);
    });

    await section('1. /novel/ prologue', () => recordNovelPrologue(page));
    await section('2. /novel/ ch-01-open · FramePool terminal', () => recordNovelFramePool(page));
    await section('3. root app · register/login + Sandbox', () => recordRootRegister(page));
    await section('4. root app · Sandbox free lab (FramePool)', () => recordRootFreeLab(page, { strictUi: opts.strictUi }));
    await section('5. root app · blank lab console.log("sandbox-ok")', () => recordRootBlankLab(page, { strictUi: opts.strictUi }));

    assert.deepEqual(pageErrors, [], `unexpected page errors: ${pageErrors.join('; ')}`);
    console.log('\nAll demo sections completed.');
  } catch (error) {
    failure = error;
    console.error('\nDEMO FAILED:', error.message);
    console.error(error.stack);
  } finally {
    if (context) await context.close().catch(() => {});
    if (browser) await browser.close().catch(() => {});
    if (opts.video) {
      try {
        videoPath = finalizeVideo(videoDir, opts.out, Boolean(failure));
      } catch (error) {
        console.error('Could not finalize video:', error.message);
      }
    }
    if (servers.spawned.length && !opts.keepServers) {
      for (const entry of servers.spawned) entry.child.kill('SIGTERM');
    }
    fs.rmSync(videoDir, { recursive: true, force: true });
  }

  printTimeline();
  writeTimeline(failure);

  if (videoPath) {
    const stat = fs.statSync(videoPath);
    console.log(`\nVideo: ${videoPath} (${(stat.size / 1024 / 1024).toFixed(2)} MiB)`);
    console.log(`Probe: ${describeProbe(videoPath)}`);
  } else if (opts.video) {
    console.log('\nVideo: none (no recording was finalized).');
  } else {
    console.log('\nVideo: disabled (--no-video).');
  }

  if (failure) {
    console.log('\nDEMO FAILED');
    process.exitCode = 1;
  } else {
    console.log('\nDEMO OK');
  }
}

// Playwright is resolved from the repo's node_modules first so the script works
// from a clean checkout without relying on NODE_PATH.
let chromium;
try {
  ({ chromium } = require(path.join(ROOT, 'node_modules', 'playwright')));
} catch {
  ({ chromium } = require('playwright'));
}

main().catch((error) => {
  console.error('DEMO FAILED TO START:', error);
  process.exitCode = 1;
});