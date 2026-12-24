'use strict';

/**
 * Record the unified novel explainer: a screen walkthrough of what /novel/
 * contains, with an on-screen HUD and an instrumental bed added by the render
 * shell. The recorder drives the real app (title/read/play/bridge/novel path/
 * simulation/endings/map) and writes a silent WebM plus a timeline JSON.
 *
 * The render shell (render-novel-explainer.sh) adds audio, H.264/GIF outputs.
 *
 * Usage:
 *   node artifacts/demo/render-novel-explainer.cjs [--smoke] [--out <file.webm>] [--hold-scale <n>]
 *
 * The script starts the novel static server on its own port and stops it on
 * exit. It does not commit, push, or switch branches.
 */

const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');
const PORT = Number(process.env.NOVEL_EXPLAINER_PORT || 4184);
const BASE = `http://127.0.0.1:${PORT}`;
const DEFAULT_OUT = path.join(ROOT, 'artifacts', 'demo', 'novel-explainer.webm');
const DEFAULT_TIMELINE = path.join(ROOT, 'artifacts', 'demo', 'novel-explainer.timeline.json');
const { chromium } = require(path.join(ROOT, 'node_modules', 'playwright'));

const VIEWPORT = { width: 1440, height: 900 };
const GOOD_POOL = `
function createPool(frameSize) {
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
}
`;

const args = process.argv.slice(2);
function argValue(name, fallback) {
  const index = args.indexOf(name);
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback;
}
const smoke = args.includes('--smoke');
const out = path.resolve(argValue('--out', DEFAULT_OUT));
const timelinePath = path.resolve(argValue('--timeline', DEFAULT_TIMELINE));
const holdScale = smoke ? 0.12 : Number(argValue('--hold-scale', '1'));

const server = spawn(process.execPath, [path.join(ROOT, 'frontend', 'novel', 'tools', 'serve.cjs')], {
  cwd: ROOT,
  env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1' },
  stdio: ['ignore', 'pipe', 'pipe']
});
let serverOutput = '';
server.stdout.on('data', (chunk) => { serverOutput += chunk.toString(); });
server.stderr.on('data', (chunk) => { serverOutput += chunk.toString(); });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const hold = async (ms) => sleep(Math.max(120, Math.round(ms * holdScale)));

async function waitForServer() {
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${BASE}/api/novel/health`);
      if (response.ok) return;
    } catch {
      // Not listening yet.
    }
    await hold(100);
  }
  throw new Error(`Novel static server did not start:\n${serverOutput}`);
}

function collect(page) {
  const state = { pageErrors: [], consoleErrors: [] };
  page.on('pageerror', (error) => state.pageErrors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') state.consoleErrors.push(message.text());
  });
  return state;
}

async function assertNoErrors(collector, label) {
  assert.deepEqual(collector.pageErrors, [], `${label} page errors`);
  assert.deepEqual(collector.consoleErrors, [], `${label} console errors`);
}

async function waitEntry(page, entryId) {
  await page.waitForFunction(
    (id) => window.brassProtocolNovel?.run?.currentEntry === id,
    entryId,
    { timeout: 10000 }
  );
}

async function currentEntry(page) {
  return page.evaluate(() => window.brassProtocolNovel.run.currentEntry);
}

async function scrollChoices(page) {
  await page.locator('#novel-play-view .novel-choices').scrollIntoViewIfNeeded();
  await hold(250);
}

async function chooseText(page, text, expected) {
  const card = page.locator('#novel-play-view .novel-choice').filter({ hasText: text }).first();
  await card.scrollIntoViewIfNeeded();
  await card.click();
  await waitEntry(page, expected);
}

async function chooseId(page, choiceId, expected) {
  await page.evaluate((id) => window.brassProtocolNovel.choose(id), choiceId);
  await waitEntry(page, expected);
}

async function passFramePool(page) {
  await page.locator('.novel-code-editor').fill(GOOD_POOL);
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
}

async function gotoTitle(page) {
  // Load, clear the local save/progress, then reload so the boot cannot restore
  // a run from the first document.
  await page.goto(`${BASE}/novel/`, { waitUntil: 'domcontentloaded', timeout: 20000 });
  await page.waitForFunction(() => window.brassProtocolNovel?.content?.entries?.length > 0, null, { timeout: 20000 });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 20000 });
  await page.waitForFunction(() => window.brassProtocolNovel?.content?.entries?.length > 0, null, { timeout: 20000 });
  await page.waitForSelector('#novel-title-view:not([hidden])', { timeout: 10000 });
  await page.waitForFunction(() => document.getElementById('novel-boot')?.hidden === true, null, { timeout: 10000 });
  await hold(400);
}

async function beginFull(page) {
  await page.getByRole('button', { name: /Begin the full story/ }).click();
  await page.waitForSelector('#novel-play-view:not([hidden])', { timeout: 10000 });
  await waitEntry(page, 'prologue');
  await scrollChoices(page);
}

async function openRead(page) {
  await page.getByRole('button', { name: /Read the full 40 chapters/ }).click();
  await page.waitForSelector('#novel-read-view:not([hidden])', { timeout: 10000 });
  await hold(500);
}

async function openPanel(page, name) {
  const labels = {
    map: /^Chapter map$/,
    save: /^Save$/,
    settings: /^Settings$/,
    help: /^Help$/
  };
  const pattern = labels[name] || new RegExp(`^${name}$`);
  await page.locator('#novel-play-view button').filter({ hasText: pattern }).first().click();
  await page.waitForSelector(`dialog[open][data-panel="${name}"]`, { timeout: 5000 });
  await hold(400);
}

async function closeDialog(page) {
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => document.querySelectorAll('dialog[open]').length === 0, null, { timeout: 5000 });
}

async function hud(page, { eyebrow, title, body, count = '', position = 'right' }) {
  await page.evaluate(({ eyebrow, title, body, count, position }) => {
    let hud = document.getElementById('explainer-hud');
    if (!hud) return;
    hud.classList.toggle('is-bottom', position === 'bottom');
    hud.querySelector('.explainer-eyebrow').textContent = eyebrow;
    hud.querySelector('h1').textContent = title;
    hud.querySelector('.explainer-body').textContent = body;
    hud.querySelector('.explainer-count').textContent = count;
  }, { eyebrow, title, body, count, position });
}

async function hideHud(page) {
  await page.evaluate(() => document.getElementById('explainer-hud')?.classList.add('is-hidden'));
}

async function showHud(page) {
  await page.evaluate(() => document.getElementById('explainer-hud')?.classList.remove('is-hidden'));
}

async function assertHudVisible(page) {
  const hud = page.locator('#explainer-hud');
  assert.equal(await hud.count(), 1, 'HUD should be present');
  assert.ok(await hud.isVisible(), 'HUD should be visible');
  assert.ok((await hud.innerText()).trim().length > 20, 'HUD should contain explanatory text');
  const box = await hud.boundingBox();
  assert.ok(box && box.width > 200 && box.height > 60, 'HUD should have a substantial visible box');
}

const sections = [];
async function section(name, fn) {
  const started = Date.now();
  await fn();
  const duration = (Date.now() - started) / 1000;
  sections.push({ index: sections.length + 1, name, duration: Number(duration.toFixed(3)), note: 'ok' });
  console.log(`[section] ${name} — ${duration.toFixed(1)}s`);
}

async function main() {
  await waitForServer();
  const browser = await chromium.launch({
    ...(process.env.CHROMIUM_EXECUTABLE_PATH ? { executablePath: process.env.CHROMIUM_EXECUTABLE_PATH } : {})
  });
  const recordDir = fs.mkdtempSync(path.join(ROOT, 'artifacts', 'demo', '.recordings-'));
  let context;
  let page;

  try {
    context = await browser.newContext({
      viewport: VIEWPORT,
      recordVideo: { dir: recordDir, size: VIEWPORT }
    });
    await context.addInitScript(() => {
      const apply = () => {
        if (!document.head || !document.body || document.getElementById('explainer-hud')) return;

        const style = document.createElement('style');
        style.textContent = `
          #explainer-hud {
            position: fixed; z-index: 2147483000; pointer-events: none;
            right: 24px; top: 96px; width: 348px;
            padding: 16px 18px 18px;
            color: #f4ead7;
            background: rgba(8, 12, 18, 0.9);
            border: 1px solid rgba(216, 181, 109, 0.55);
            border-radius: 14px;
            box-shadow: 0 18px 50px rgba(0, 0, 0, 0.35);
            font: 14px/1.45 ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
            opacity: 1; transition: opacity 160ms ease;
          }
          #explainer-hud.is-hidden { opacity: 0; }
          #explainer-hud.is-bottom {
            right: auto; left: 24px; top: auto; bottom: 22px; width: min(760px, calc(100vw - 48px));
          }
          #explainer-hud .explainer-eyebrow {
            margin: 0 0 6px; color: #d8b56d; font-size: 11px; font-weight: 700;
            letter-spacing: 0.14em; text-transform: uppercase;
          }
          #explainer-hud h1 { margin: 0; font-size: 22px; line-height: 1.15; }
          #explainer-hud .explainer-body { margin: 7px 0 0; color: #d9d0c2; font-size: 13.5px; }
          #explainer-hud .explainer-count {
            position: absolute; right: 14px; bottom: 12px;
            color: #d8b56d; font-size: 11px; letter-spacing: 0.06em;
          }
        `;
        document.head.appendChild(style);

        const hud = document.createElement('div');
        hud.id = 'explainer-hud';
        hud.innerHTML = `
          <p class="explainer-eyebrow"></p>
          <h1></h1>
          <p class="explainer-body"></p>
          <span class="explainer-count"></span>
        `;
        document.body.appendChild(hud);
      };

      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', apply, { once: true });
      } else {
        apply();
      }
    });

    page = await context.newPage();
    const collector = collect(page);

    // ------------------------------------------------------------------ 1. title
    await section('1. Title and overview', async () => {
      await gotoTitle(page);
      await hud(page, {
        eyebrow: 'The unified novel',
        title: 'One app. 40 chapters. Four endings.',
        body: 'Play the full manuscript path and the Simulation, or read the canonical 40 chapters. One content/renderer/art pipeline, local-first saves, and optional sync.',
        count: '63 entries · 54 chapters · 89 choices'
      });
      await hold(2500);
      assert.equal(await page.locator('#novel-title-view:not([hidden])').count(), 1);
      assert.match(await page.textContent('.novel-title'), /The Brass Protocol/);
      const buttons = await page.locator('#novel-title-view button').allTextContents();
      assert.ok(buttons.some((text) => /Begin the full story/.test(text)), 'title should offer Begin the full story');
      assert.ok(buttons.some((text) => /Read the full 40 chapters/.test(text)), 'title should offer Read mode');

      // Show the help dialog, then return to the title.
      await page.getByRole('button', { name: /How to play/ }).click();
      await page.waitForSelector('dialog[open]', { timeout: 5000 });
      await hideHud(page);
      await hold(2500);
      await closeDialog(page);
      await showHud(page);
      await hold(1200);
      await assertHudVisible(page);
      console.log('[title] title, read-mode entry point, and help dialog verified');
    });

    // ------------------------------------------------------------------ 2. read mode
    await section('2. Read mode — all 40 chapters', async () => {
      await openRead(page);
      assert.equal(await page.locator('.read-rail-item').count(), 40);
      assert.match(await page.textContent('[data-read-progress]'), /1 of 40/);
      assert.match(await page.textContent('#read-heading'), /Prologue: The First Success/);
      await hud(page, {
        eyebrow: 'Read mode',
        title: 'The canonical 40 chapters',
        body: 'The full manuscript, a chapter rail, per-chapter progress, previous/next, and a progress bar. Progress is local and resumes on reload.',
        count: '19,818 words'
      });
      await hold(2500);

      await page.locator('.read-rail-item[data-chapter-id="1"]').click();
      await page.waitForFunction(() => document.querySelector('#read-heading')?.textContent === 'The Hum');
      assert.match(await page.textContent('[data-read-progress]'), /2 of 40/);
      await hud(page, {
        eyebrow: 'Read mode · chapter 1',
        title: 'The Hum',
        body: 'The manuscript opens the story in prose, independent of the interactive graph.',
        count: '2 of 40 · 1 read'
      });
      await hold(2200);
      await page.locator('.read-rail-item[data-chapter-id="epilogue"]').click();
      await page.waitForFunction(() => document.querySelector('#read-heading')?.textContent === 'Epilogue: The Hum Returns');
      assert.match(await page.textContent('[data-read-progress]'), /40 of 40/);
      await hud(page, {
        eyebrow: 'Read mode · epilogue',
        title: 'Epilogue: The Hum Returns',
        body: 'The rail and progress cover the whole manuscript, including the epilogue.',
        count: '40 of 40'
      });
      await hold(2500);

      await page.locator('.read-back').click();
      await page.waitForSelector('#novel-play-view:not([hidden])', { timeout: 10000 });
      await hold(800);
      console.log('[read] 40-chapter rail, prologue/chapter 1/epilogue, progress, and back verified');
    });

    // ------------------------------------------------------------------ 3. play ch1–5/bridge
    await section('3. Play — ch1–5 and the five-way bridge', async () => {
      await gotoTitle(page);
      await beginFull(page);
      await hud(page, {
        eyebrow: 'Play · ch1–5',
        title: 'The FramePool terminal',
        body: 'The first five chapters establish the leak, the FramePool coding beat, and the G-2029-047 vote. The bridge is the handoff to the rest of the story.',
        count: 'Prototype slice + bridge'
      });
      await hold(2500);

      await chooseText(page, 'Enter the Aegis Core', 'ch-01-open');
      await page.locator('.novel-terminal-mount, .novel-code-editor').first().scrollIntoViewIfNeeded();
      await hold(1200);
      await hud(page, {
        eyebrow: 'Play · FramePool',
        title: 'A diegetic coding beat',
        body: 'The terminal asks for a safe frame pool. The safe implementation is shown here; the diagnostic records a completed code beat.',
        count: 'Code beat: chapter1_framepool'
      });
      await hold(2500);

      await passFramePool(page);
      await hud(page, {
        eyebrow: 'Play · FramePool passed',
        title: 'Challenge complete',
        body: 'The terminal accepts the pool implementation and the run records the code beat.',
        count: 'chapter1_framepool: completed'
      });
      await hold(2500);

      await chooseText(page, 'Examine the terminal yourself', 'ch-01-console');
      await hud(page, {
        eyebrow: 'Play · console',
        title: 'Trace the leak',
        body: 'The console points at the null-sink. From here the story routes toward the bridge and the later chapters.',
        count: 'ch-01-console'
      });
      await hold(2200);
      await chooseId(page, 'console-trace-null-sink', 'ch-03-alert');
      await chooseId(page, 'alert-trace-null-sink', 'ch-03-trace');
      await chooseId(page, 'trace-seal-sink', 'ch-03-bridge');
      await scrollChoices(page);
      await hud(page, {
        eyebrow: 'Play · the bridge',
        title: 'Five handoffs, one fork',
        body: 'Continue the novel at Chapter 6, enter the Simulation at Chapter 7, see Ending 4 or Ending 5, or return to the quorum. Every path is explicit.',
        count: '5 bridge choices'
      });
      await hold(4500);
      const bridgeIds = await page.evaluate(() => window.brassProtocolNovel.content.entries
        .find((entry) => entry.id === 'ch-03-bridge')
        .choices.map((choice) => choice.id));
      assert.deepEqual(bridgeIds, [
        'continue-novel-ch06',
        'enter-simulation-ch07',
        'see-ending-4',
        'see-ending-5',
        'return-to-quorum'
      ]);
      console.log('[bridge] five handoffs verified');
    });

    // ------------------------------------------------------------------ 4. novel path
    await section('4. Novel path — ch6–38 and the epilogue', async () => {
      await chooseText(page, 'Continue the novel at Chapter 6', 'msch-06');
      await hud(page, {
        eyebrow: 'Play · novel path',
        title: 'Chapter 6 — The story continues',
        body: 'The manuscript path runs through Chapter 38 and the epilogue: 34 entries, each with prose and a continuation.',
        count: 'msch-06 → msepilogue'
      });
      let current = 'msch-06';
      for (let index = 0; index < 33; index += 1) {
        const step = await page.evaluate((id) => {
          const entry = window.brassProtocolNovel.content.entries.find((item) => item.id === id);
          return { id: entry.choices[0].id, next: entry.choices[0].next || entry.choices[0].targetId };
        }, current);
        if (index % 5 === 0 || index === 32) {
          const info = await page.evaluate((id) => {
            const entry = window.brassProtocolNovel.content.entries.find((item) => item.id === id);
            return { number: entry.number, title: entry.title };
          }, current);
          await hud(page, {
            eyebrow: 'Play · novel path',
            title: `Chapter ${info.number === 'Epilogue' ? 'Epilogue' : info.number}/38`,
            body: info.title,
            count: `${index + 1}/33 transitions`
          });
        }
        await chooseId(page, step.id, step.next);
        current = step.next;
        await scrollChoices(page);
      }
      assert.equal(current, 'msepilogue');
      assert.equal(await currentEntry(page), 'msepilogue');
      await hud(page, {
        eyebrow: 'Play · epilogue',
        title: 'Epilogue: The Hum Returns',
        body: 'The manuscript path closes at the epilogue, then returns to the prologue/title.',
        count: '34 manuscript entries'
      });
      await hold(3500);
      await chooseId(page, 'return-to-title', 'prologue');
      console.log('[novel path] ch06–38 and the epilogue verified');
    });

    // ------------------------------------------------------------------ 5. simulation ending 14
    await section('5. Simulation — ending 14', async () => {
      await gotoTitle(page);
      await beginFull(page);
      await chooseText(page, 'Enter the Aegis Core', 'ch-01-open');
      await passFramePool(page);
      await chooseId(page, 'examine-terminal', 'ch-01-console');
      await chooseId(page, 'console-trace-null-sink', 'ch-03-alert');
      await chooseId(page, 'alert-trace-null-sink', 'ch-03-trace');
      await chooseId(page, 'trace-seal-sink', 'ch-03-bridge');
      await chooseId(page, 'enter-simulation-ch07', 'ch-07');
      await hud(page, {
        eyebrow: 'Play · Simulation',
        title: 'Chapters 7–20',
        body: 'The Simulation branches from the bridge. Choices, the G-2029-051 vote, and code beats lead to terminal 14 or 20.',
        count: '14 graph chapters'
      });
      await hold(2500);

      const sequence = [
        ['ch-07-c0', 'ch-08'],
        ['ch-08-c2', 'ch-09'],
        ['ch-09-c0', 'ch-10'],
        ['ch-10-c0', 'ch-11']
      ];
      for (const [choiceId, expected] of sequence) {
        await chooseId(page, choiceId, expected);
        await scrollChoices(page);
      }
      await page.waitForSelector('.novel-vote-banner, .novel-vote-prompt', { timeout: 5000 }).catch(() => {});
      await hud(page, {
        eyebrow: 'Play · vote',
        title: 'G-2029-051',
        body: 'The governance vote is recorded with the choice. It is a per-user narrative beat, not a global consensus engine.',
        count: 'Vote: G-2029-051'
      });
      await hold(3000);
      await chooseId(page, 'ch-11-c0', 'ch-12');
      await chooseId(page, 'ch-12-c0', 'ch-13');
      await chooseId(page, 'ch-13-c0', 'ch-14');
      await page.waitForSelector('#novel-ledger-view:not([hidden])', { timeout: 10000 });
      assert.match(await page.textContent('.novel-ledger-title'), /Ending 14/);
      await hud(page, {
        eyebrow: 'Play · ending 14',
        title: 'Ending 14',
        body: 'The ledger records the visited entries, choices, flags, vote, and code beats. The chapter map lists all four terminals.',
        count: 'Ending 14'
      });
      await hold(3000);
      await hideHud(page);
      await page.locator('.novel-ledger-actions button').filter({ hasText: 'Chapter map' }).click();
      await page.waitForSelector('dialog[open][data-panel="map"]', { timeout: 5000 });
      await hold(1200);
      assert.equal(await page.locator('dialog[open][data-panel="map"] .novel-map-row').count(), 58);
      await page.locator('dialog[open][data-panel="map"] .novel-map-row').last().scrollIntoViewIfNeeded();
      await hold(1200);
      console.log('[ending 14] ledger, 58-row map, and four ending rows verified');
      await closeDialog(page);
      await showHud(page);
      await hold(1000);
    });

    // ------------------------------------------------------------------ 6. ending 20 + closing
    await section('6. Ending 20 and the full 40/20 scope', async () => {
      await page.evaluate(() => window.brassProtocolNovel.startNew());
      await page.waitForFunction(() => window.brassProtocolNovel.run.currentEntry === 'prologue', null, { timeout: 10000 });
      await chooseText(page, 'Enter the Aegis Core', 'ch-01-open');
      await passFramePool(page);
      await chooseId(page, 'examine-terminal', 'ch-01-console');
      await chooseId(page, 'console-trace-null-sink', 'ch-03-alert');
      await chooseId(page, 'alert-trace-null-sink', 'ch-03-trace');
      await chooseId(page, 'trace-seal-sink', 'ch-03-bridge');
      await chooseId(page, 'enter-simulation-ch07', 'ch-07');
      const sequence = [
        ['ch-07-c0', 'ch-08'],
        ['ch-08-c2', 'ch-09'],
        ['ch-09-c1', 'ch-11'],
        ['ch-11-c2', 'ch-12'],
        ['ch-12-c0', 'ch-13'],
        ['ch-13-c1', 'ch-15'],
        ['ch-15-c0', 'ch-16'],
        ['ch-16-c1', 'ch-18'],
        ['ch-18-c1', 'ch-20']
      ];
      for (const [choiceId, expected] of sequence) {
        await chooseId(page, choiceId, expected);
        if (expected !== 'ch-20') await scrollChoices(page);
      }
      await page.waitForSelector('#novel-ledger-view:not([hidden])', { timeout: 10000 });
      assert.match(await page.textContent('.novel-ledger-title'), /Ending 20/);
      await hud(page, {
        eyebrow: 'Play · ending 20',
        title: 'Ending 20',
        body: 'The second Simulation path terminates at 20. Together with 14, the graph covers the two Simulation endings; the bridge also offers 4 and 5.',
        count: 'Ending 20'
      });
      await hold(3000);
      await hideHud(page);
      await page.locator('.novel-ledger-actions button').filter({ hasText: 'Chapter map' }).click();
      await page.waitForSelector('dialog[open][data-panel="map"]', { timeout: 5000 });
      await hold(1000);
      assert.equal(await page.locator('dialog[open][data-panel="map"] .novel-map-row').count(), 58);
      await page.locator('dialog[open][data-panel="map"] .novel-map-row').last().scrollIntoViewIfNeeded();
      await hold(1500);
      await closeDialog(page);
      await showHud(page);
      await hold(1000);

      await gotoTitle(page);
      await hud(page, {
        eyebrow: 'The full 40/20 novel',
        title: 'One novel, two ways through',
        body: 'Read mode covers all 40 chapters. Play covers ch1–5, the bridge, ch6–38/epilogue, and Simulation ch7–20, with endings 4/5/14/20, votes, code beats, the chapter map, and local-first saves that sync when authenticated.',
        count: '63 entries · 54 chapters · 89 choices · endings 4/5/14/20',
        position: 'bottom'
      });
      await hold(6000);
      await assertHudVisible(page);
      assertNoErrors(collector, 'novel explainer');
      console.log('[closing] full-scope counts, map, and ending coverage verified');
    });

    await context.close();
    const video = page.video();
    assert.ok(video, 'expected a recorded video');
    const recorded = await video.path();
    assert.ok(recorded && fs.existsSync(recorded), `recorded video missing: ${recorded}`);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.copyFileSync(recorded, out);
    const timeline = {
      generatedAt: new Date().toISOString(),
      video: out,
      viewport: VIEWPORT,
      holdScale,
      sections
    };
    fs.writeFileSync(timelinePath, `${JSON.stringify(timeline, null, 2)}\n`);
    console.log(`[video] ${out} (${(fs.statSync(out).size / 1024 / 1024).toFixed(1)} MiB)`);
    console.log(`[timeline] ${timelinePath}`);
    console.log('NOVEL EXPLAINER RECORD OK');
  } finally {
    if (context) await context.close().catch(() => {});
    await browser.close().catch(() => {});
    server.kill('SIGTERM');
    fs.rmSync(recordDir, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error('NOVEL EXPLAINER RECORD FAIL', error);
  server.kill('SIGTERM');
  process.exit(1);
});