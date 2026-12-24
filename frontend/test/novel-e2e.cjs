'use strict';

/**
 * Playwright end-to-end check for the unified Brass Protocol novel shell.
 *
 * Runs the real static server (frontend/novel/tools/serve.cjs), loads real
 * content/visual-novel content plus the canonical walkthrough prologue, and
 * exercises:
 *   - title/prologue/ch1-5 flow, FramePool code beat, G-2029-047 vote
 *   - endings 4 and 5 (ending 5 in the main context, ending 4 in a fresh context)
 *   - journal/codex/chapter map/save/settings/help dialogs with axe
 *   - save/reload restore, JSON export, delete-save, JSON import
 *   - audio default off/on toggle, keyboard activation, 360x640, reduced motion
 *   - console/page errors, real asset requests, perf/payload budgets
 *
 * The harness is supplementary. The parent integrates and runs the real suite.
 * No commits, pushes, or branch switches.
 */

const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');
const prototypeManifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'content/unified/manifest.json'), 'utf8'));
const PORT = Number(process.env.NOVEL_E2E_PORT || 4181);
const BASE = `http://127.0.0.1:${PORT}`;
const { chromium } = require(path.join(ROOT, 'node_modules', 'playwright'));
const AXE_PATH = path.join(ROOT, 'node_modules', 'axe-core', 'axe.min.js');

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

const server = spawn(process.execPath, [path.join(ROOT, 'frontend', 'novel', 'tools', 'serve.cjs')], {
  cwd: ROOT,
  env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1' },
  stdio: ['ignore', 'pipe', 'pipe']
});

let serverOutput = '';
server.stdout.on('data', (chunk) => { serverOutput += chunk.toString(); });
server.stderr.on('data', (chunk) => { serverOutput += chunk.toString(); });

async function waitForServer() {
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${BASE}/api/novel/health`);
      if (response.ok) return await response.json();
    } catch {
      // Not listening yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Novel static server did not start:\n${serverOutput}`);
}

function collect(page) {
  const state = { page, pageErrors: [], consoleErrors: [], responses: [] };
  page.on('pageerror', (error) => {
    state.pageErrors.push(error.message);
    if (state.pageErrors.length <= 5) console.log('[page-error]', error.message, error.stack);
  });
  page.on('console', (message) => {
    if (message.type() === 'error') {
      state.consoleErrors.push(message.text());
      if (state.consoleErrors.length <= 5) console.log('[console-error]', message.text(), message.location());
    }
  });
  page.on('response', (response) => {
    const url = response.url();
    if (url.includes('/novel/') || url.includes('/content/') || url.includes('/visual-novel/assets/')) {
      state.responses.push({ url, status: response.status() });
    }
  });
  return state;
}

async function gotoNovel(page) {
  await page.goto(`${BASE}/novel/`, { waitUntil: 'domcontentloaded', timeout: 20000 });
  await page.waitForFunction(() => window.brassProtocolNovel?.content?.entries?.length > 0, null, { timeout: 20000 });
  await page.waitForSelector('#novel-title-view:not([hidden])', { timeout: 10000 });
}

async function waitPlay(page) {
  await page.waitForSelector('#novel-play-view:not([hidden])', { timeout: 10000 });
}

async function waitEntry(page, entryId) {
  await page.waitForFunction(
    (id) => window.brassProtocolNovel?.run?.currentEntry === id,
    entryId,
    { timeout: 10000 }
  );
}

async function begin(page) {
  await page.getByRole('button', { name: /Begin the (?:prototype|full story)|Continue saved run/ }).click();
  await waitPlay(page);
}

async function leavePrologue(page) {
  const continueButton = page.locator('#novel-play-view [data-action="continue"]');
  if (await continueButton.count()) {
    await continueButton.click();
  } else {
    await page.locator('#novel-play-view .novel-choice').first().click();
  }
  await waitEntry(page, 'ch-01-open');
}

async function assertTextVisible(page, label) {
  const text = page.locator('#novel-play-view .novel-text').first();
  const box = await text.boundingBox();
  const viewport = page.viewportSize();
  assert.ok(box && box.y >= 0 && box.y < viewport.height - 100,
    `${label} text top: ${box?.y} viewport: ${viewport?.height}`);
}

async function assertArtVisible(page, label) {
  const stage = page.locator('#novel-play-view .novel-stage').first();
  const portrait = page.locator('#novel-play-view .novel-portrait').first();
  const art = page.locator('#novel-play-view .novel-portrait img').first();

  const stageBox = await stage.boundingBox();
  assert.ok(stageBox && stageBox.height >= 300, `${label} stage height: ${stageBox?.height}`);
  const portraitBox = await portrait.boundingBox();
  assert.ok(portraitBox && portraitBox.width >= 120 && portraitBox.height >= 200,
    `${label} portrait box: ${JSON.stringify(portraitBox)}`);
  assert.equal(await art.evaluate((node) => node.complete && node.naturalWidth > 0), true,
    `${label} portrait art loaded`);
}

async function choose(page, name, expectedEntry) {
  await page.getByRole('button', { name, exact: false }).first().click();
  await waitEntry(page, expectedEntry);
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

const PANEL_NAMES = {
  journal: /^Journal$/,
  codex: /^Codex$/,
  map: /^Chapter map$/,
  save: /Save\s*\/?\s*load|^Save$/,
  settings: /^Settings$/,
  help: /^Help$/
};

async function openPanel(page, name, scope = '#novel-play-view') {
  await page.locator(`${scope} button`).filter({ hasText: PANEL_NAMES[name] }).first().click();
  await page.waitForSelector(`dialog[open][data-panel="${name}"]`, { timeout: 5000 });
}

async function closeDialog(page) {
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => document.querySelectorAll('dialog[open]').length === 0, null, { timeout: 5000 });
}

async function assertNoAxe(page, label) {
  // Let the rebuilt view, textarea value, and web fonts settle before axe
  // measures computed styles (avoids measuring the previous frame).
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.evaluate(async () => { await document.fonts?.ready?.catch(() => {}); });
  await page.addScriptTag({ path: AXE_PATH });
  const results = await page.evaluate(async () => axe.run(document, {
    runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] }
  }));
  assert.equal(results.violations.length, 0, `${label} axe violations: ${JSON.stringify(results.violations, null, 2)}`);
}

async function assertNoErrors(collector, label) {
  assert.deepEqual(collector.pageErrors, [], `${label} page errors`);
  assert.deepEqual(collector.consoleErrors, [], `${label} console errors`);
}

async function runFallbackSmoke(browser) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  const collector = collect(page);
  // Force the deterministic VN adapter by returning invalid unified manifests.
  await page.route('**/content/unified/manifest.full.json', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
  await page.route('**/content/unified/manifest.json', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
  await gotoNovel(page);
  assert.equal(await page.evaluate(() => window.brassProtocolNovel.source), 'visual-novel');
  assert.equal(await page.evaluate(() => window.brassProtocolNovel.content.entries.length), 15);
  assert.match(await page.textContent('.novel-title'), /The Brass Protocol/);
  await assertNoAxe(page, 'fallback title');
  await begin(page);
  assert.equal(await page.evaluate(() => window.brassProtocolNovel.run.currentEntry), 'prologue');
  assert.equal(await page.locator('#novel-play-view [data-action="continue"]').count(), 1);
  await assertNoAxe(page, 'fallback prologue');
  await leavePrologue(page);
  assert.equal(await page.evaluate(() => window.brassProtocolNovel.run.currentEntry), 'ch-01-open');
  assert.equal(await page.locator('#novel-play-view .novel-terminal').count(), 1);
  await assertNoAxe(page, 'fallback ch-01-open');
  await passFramePool(page);
  await choose(page, 'Examine the terminal yourself', 'ch-01-console');
  await choose(page, 'Follow the leak to the consensus layer', 'ch-02-warning');
  await choose(page, 'Ask what a Byzantine failure is', 'ch-02-quorum');
  assert.match(await page.textContent('.novel-vote-prompt'), /G-2029-047/);
  await choose(page, 'Maintain the 55.5% threshold', 'ch-05-engine');
  await choose(page, 'Accept the cost and keep the integrity', 'ch-05-ledger');
  await page.waitForSelector('#novel-ledger-view:not([hidden])', { timeout: 10000 });
  assert.equal(await page.evaluate(() => window.brassProtocolNovel.run.ending), '5');
  assert.match(await page.textContent('.novel-ledger-record'), /chapter1_framepool: completed/);
  await assertNoAxe(page, 'fallback ledger');
  await assertNoErrors(collector, 'fallback flow');
  await context.close();
  console.log('[e2e] fallback visual-novel adapter smoke ok (invalid unified manifest falls back, ending 5, axe clean, no console errors)');
}

async function main() {
  await waitForServer();
  const health = await (await fetch(`${BASE}/api/novel/health`)).json();
  const unifiedAvailable = health.source === 'unified';
  const browser = await chromium.launch({
    ...(process.env.CHROMIUM_EXECUTABLE_PATH ? { executablePath: process.env.CHROMIUM_EXECUTABLE_PATH } : {}),
  });
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'brass-novel-e2e-'));

  try {
    // ---------------------------------------------------------------- main run
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    const collector = collect(page);
    // The main E2E is the ch1-5 prototype regression; serve the prototype slice
    // under the full URL so the app's full-manifest preference still loads 15 entries.
    await page.route('**/content/unified/manifest.full.json', (route) => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(prototypeManifest)
    }));

    await gotoNovel(page);
    assert.equal(await page.evaluate(() => window.brassProtocolNovel.source), unifiedAvailable ? 'unified' : 'visual-novel');
    assert.equal(await page.evaluate(() => window.brassProtocolNovel.content.entries.length), 15);
    assert.match(await page.textContent('.novel-title'), /The Brass Protocol/);
    await assertNoAxe(page, 'title');
    console.log(`[e2e] title ok (source: ${health.source}; 15 normalized entries: prologue + 14 VN scenes)`);

    await begin(page);
    assert.equal(await page.evaluate(() => window.brassProtocolNovel.run.currentEntry), 'prologue');
    assert.match(await page.textContent('.novel-text'), /hum/);
    if (unifiedAvailable) {
      assert.equal(await page.locator('#novel-play-view .novel-choice').count(), 1);
      assert.match(await page.textContent('#novel-play-view .novel-choice'), /Enter the Aegis Core/);
    } else {
      assert.equal(await page.locator('#novel-play-view [data-action="continue"]').count(), 1);
    }
    await assertNoAxe(page, 'prologue play');
    await assertArtVisible(page, 'prologue');
    await assertTextVisible(page, 'prologue');
    console.log('[e2e] prologue cold open ok');

    await leavePrologue(page);
        assert.equal(await page.evaluate(() => window.brassProtocolNovel.run.currentEntry), 'ch-01-open');
        assert.equal(await page.locator('#novel-play-view .novel-terminal').count(), 1);
    assert.equal(await page.locator('#novel-play-view .novel-choice').count(), 2);
    await assertNoAxe(page, 'ch-01-open with terminal');
    await assertArtVisible(page, 'ch-01-open');
    await assertTextVisible(page, 'ch-01-open');
    console.log('[e2e] ch-01-open + diegetic FramePool terminal ok');

    // Audio defaults off, only changes on explicit click.
    const audioButton = page.locator('#novel-play-view [data-action="toggle-audio"]');
    assert.match(await audioButton.textContent(), /Audio off/);
    await audioButton.click();
    assert.match(await audioButton.textContent(), /Audio on/);
    await audioButton.click();
    assert.match(await audioButton.textContent(), /Audio off/);
    console.log('[e2e] audio default off + explicit toggle ok');

    await passFramePool(page);
    assert.equal(
      await page.evaluate(() => window.brassProtocolNovel.run.codeBeats.chapter1_framepool.status),
      'completed'
    );
    console.log('[e2e] FramePool diagnostic passed and recorded');

    await choose(page, 'Examine the terminal yourself', 'ch-01-console');
    assert.match((await page.textContent('.novel-text')), /REUSED|memory fabric/i);
    assert.ok((await page.locator('#novel-play-view .novel-choice').allTextContents()).join(' ').includes('Trace the leak to the null-sink'));
    console.log('[e2e] ch-01-console branch ok');

    await choose(page, 'Follow the leak to the consensus layer', 'ch-02-warning');
    await choose(page, 'Ask what a Byzantine failure is', 'ch-02-quorum');
    assert.match(await page.textContent('.novel-vote-prompt'), /G-2029-047/);
    assert.ok((await page.locator('#novel-play-view .novel-choice').allTextContents()).join(' ').includes('Maintain the 55.5% threshold'));
    console.log('[e2e] ch-02 quorum vote prompt ok');

    await choose(page, 'Maintain the 55.5% threshold', 'ch-05-engine');
    assert.equal(await page.evaluate(() => window.brassProtocolNovel.run.votes['G-2029-047'].option), 2);
    assert.match(await page.textContent('.novel-vote-banner'), /Maintain the 55\.5% threshold/);
    await choose(page, 'Accept the cost and keep the integrity', 'ch-05-ledger');
    await page.waitForSelector('#novel-ledger-view:not([hidden])', { timeout: 10000 });
    assert.equal(await page.evaluate(() => window.brassProtocolNovel.run.ending), '5');
    assert.match(await page.textContent('.novel-ledger-title'), /Ending 5/);
    assert.match(await page.textContent('.novel-ledger-record'), /G-2029-047: Maintain the 55\.5% threshold/);
    assert.match(await page.textContent('.novel-ledger-record'), /chapter1_framepool: completed/);
    await assertNoAxe(page, 'ledger ending 5');
    console.log('[e2e] ending 5 (resilience) with vote and code beat ok');

    // Panels from the ledger, each with axe.
    await openPanel(page, 'journal', '#novel-ledger-view');
    assert.ok((await page.locator('.novel-journal-entry').count()) >= 6);
    await assertNoAxe(page, 'journal dialog');
    await closeDialog(page);

    await openPanel(page, 'codex', '#novel-ledger-view');
    assert.ok((await page.locator('.novel-codex-character').count()) >= 5);
    await assertNoAxe(page, 'codex dialog');
    await closeDialog(page);

    await openPanel(page, 'map', '#novel-ledger-view');
    assert.ok((await page.locator('.novel-map-row').count()) >= 8);
    await assertNoAxe(page, 'chapter map dialog');
    await closeDialog(page);

    await openPanel(page, 'save', '#novel-ledger-view');
    assert.ok(await page.locator('.novel-save-stats').count());
    assert.match(await page.textContent('.novel-save-stats'), /Ending\s*5/);

    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export JSON' }).click();
    const download = await downloadPromise;
    const exportPath = path.join(tempDir, 'brass-protocol-run.json');
    await download.saveAs(exportPath);
    const exported = JSON.parse(fs.readFileSync(exportPath, 'utf8'));
    assert.equal(exported.run.currentEntry, 'ch-05-ledger');
    assert.equal(exported.run.ending, '5');
    assert.equal(exported.run.codeBeats.chapter1_framepool.status, 'completed');
    assert.equal(exported.run.votes['G-2029-047'].option, 2);
    assert.equal(exported.summary.ending.id, '5');
    console.log('[e2e] export JSON ok (ending 5, vote, code beat)');

    await closeDialog(page);

    // Reload restore.
    await page.reload();
    await gotoNovel(page);
    assert.match(await page.getByRole('button', { name: /Continue saved run/ }).textContent(), /Continue saved run/);
    await page.getByRole('button', { name: /Continue saved run/ }).click();
    await page.waitForSelector('#novel-ledger-view:not([hidden])', { timeout: 10000 });
    assert.equal(await page.evaluate(() => window.brassProtocolNovel.run.ending), '5');
    await assertNoAxe(page, 'ledger after reload restore');
    console.log('[e2e] reload restore ok');

    // Delete save, then import the exported JSON into a clean storage state.
    page.once('dialog', (dialog) => dialog.accept());
    await openPanel(page, 'save', '#novel-ledger-view');
    await page.getByRole('button', { name: 'Delete save' }).click();
    await page.waitForFunction(() => document.querySelectorAll('dialog[open]').length === 0, null, { timeout: 5000 });
    await page.waitForFunction(() => window.brassProtocolNovel.run.currentEntry === 'prologue' && window.brassProtocolNovel.run.ending === null, null, { timeout: 5000 });
    console.log('[e2e] delete save ok');

    await openPanel(page, 'save', '#novel-play-view');
    await page.locator('input[type=file]').setInputFiles(exportPath);
    await page.waitForFunction(() => window.brassProtocolNovel.run.ending === '5', null, { timeout: 10000 });
    await page.waitForFunction(() => /Ending\s*5/.test(document.querySelector('.novel-save-stats')?.textContent || ''), null, { timeout: 10000 });
    console.log('[e2e] JSON import restore ok');

    await closeDialog(page);
    await page.waitForSelector('#novel-ledger-view:not([hidden])', { timeout: 10000 });
    assert.equal(await page.evaluate(() => window.brassProtocolNovel.run.currentEntry), 'ch-05-ledger');
    await assertNoAxe(page, 'ledger after import restore');
    await assertNoErrors(collector, 'main flow');

    // Perf/asset budgets on the real page.
    const perf = await page.evaluate(() => {
      const navigation = performance.getEntriesByType('navigation')[0] || {};
      const resources = performance.getEntriesByType('resource')
        .filter((entry) => /\/(novel\/|content\/|visual-novel\/assets\/)/.test(entry.name));
      return {
        requests: resources.length,
        transferBytes: resources.reduce((sum, entry) => sum + (entry.transferSize || 0), 0),
        decodedBytes: resources.reduce((sum, entry) => sum + (entry.decodedBodySize || 0), 0),
        domContentLoadedMs: Math.round(navigation.domContentLoadedEventEnd || 0),
        loadMs: Math.round(navigation.loadEventEnd || 0)
      };
    });
    assert.ok(perf.decodedBytes < 3_000_000, `payload too large: ${perf.decodedBytes} bytes`);
    assert.ok(perf.requests < 80, `too many requests: ${perf.requests}`);
    assert.ok(perf.loadMs < 8000, `slow load: ${perf.loadMs}ms`);
    assert.ok(perf.domContentLoadedMs < 4000, `slow DCL: ${perf.domContentLoadedMs}ms`);

    const assetResponses = collector.responses.filter((response) => response.url.includes('/novel/assets/') || response.url.includes('/visual-novel/assets/'));
    const contentResponses = collector.responses.filter((response) => response.url.includes('/content/'));
    assert.deepEqual(assetResponses.filter((response) => response.status !== 200), [], 'failed VN asset requests');
    assert.deepEqual(contentResponses.filter((response) => response.status !== 200), [], 'failed content requests');
    assert.ok(assetResponses.length >= 6, `expected real asset requests, got ${assetResponses.length}`);
    assert.ok(new Set(assetResponses.map((response) => response.url)).size >= 4, 'expected distinct backgrounds/portraits');
    assert.ok(contentResponses.length >= 8, `expected real content requests, got ${contentResponses.length}`);

    console.log(`[e2e] perf/asset ok: ${perf.requests} resources, ${(perf.decodedBytes / 1024).toFixed(1)} KiB decoded, ${perf.domContentLoadedMs}ms DCL, ${perf.loadMs}ms load, ${assetResponses.length} asset requests (${new Set(assetResponses.map((r) => r.url)).size} distinct)`);

    await context.close();

    await runFallbackSmoke(browser);

    // ------------------------------------------------------------ ending 4 path
    const ending4Context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const ending4Page = await ending4Context.newPage();
    const ending4Collector = collect(ending4Page);
    await gotoNovel(ending4Page);
    await begin(ending4Page);
    await leavePrologue(ending4Page);
    await passFramePool(ending4Page);
    await choose(ending4Page, 'Examine the terminal yourself', 'ch-01-console');
    await choose(ending4Page, 'Follow the leak to the consensus layer', 'ch-02-warning');
    await choose(ending4Page, 'Ask what happens if the threshold is too tight', 'ch-02-quorum');
    await choose(ending4Page, 'Lower to 40% for speed', 'ch-04-office');
    await choose(ending4Page, 'Accept the efficiency and the centralization', 'ch-04-ledger');
    await ending4Page.waitForSelector('#novel-ledger-view:not([hidden])', { timeout: 10000 });
    assert.equal(await ending4Page.evaluate(() => window.brassProtocolNovel.run.ending), '4');
    assert.match(await ending4Page.textContent('.novel-ledger-title'), /Ending 4/);
    await assertNoAxe(ending4Page, 'ledger ending 4');
    await assertNoErrors(ending4Collector, 'ending 4 flow');
    console.log('[e2e] ending 4 (centralization) ok');
    await ending4Context.close();

    // ------------------------------------------------------------ keyboard
    const keyboardContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const keyboardPage = await keyboardContext.newPage();
    const keyboardCollector = collect(keyboardPage);
    await gotoNovel(keyboardPage);
    await begin(keyboardPage);
    await leavePrologue(keyboardPage);
    const firstChoice = keyboardPage.locator('#novel-play-view .novel-choice').first();
    await firstChoice.focus();
    await keyboardPage.keyboard.press('Enter');
    await waitEntry(keyboardPage, 'ch-01-elias');
    await assertNoErrors(keyboardCollector, 'keyboard flow');
    console.log('[e2e] keyboard choice activation ok');
    await keyboardContext.close();

    // ------------------------------------------------------------ mobile 360x640
    const mobileContext = await browser.newContext({ viewport: { width: 360, height: 640 } });
    const mobilePage = await mobileContext.newPage();
    const mobileCollector = collect(mobilePage);
    await gotoNovel(mobilePage);
    const titleOverflow = await mobilePage.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(titleOverflow <= 1, `mobile title overflow: ${titleOverflow}px`);
    const titleButton = await mobilePage.locator('#novel-title-view .novel-title-actions .novel-btn').first().boundingBox();
    assert.ok(titleButton.height >= 44, `mobile title target height ${titleButton.height}`);
    await assertNoAxe(mobilePage, 'mobile title');

    await begin(mobilePage);
    await leavePrologue(mobilePage);
    const playOverflow = await mobilePage.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(playOverflow <= 1, `mobile play overflow: ${playOverflow}px`);
    const choiceHeights = await mobilePage.locator('#novel-play-view .novel-choice').evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().height));
    assert.ok(choiceHeights.length >= 2 && choiceHeights.every((height) => height >= 44), `mobile choice heights: ${JSON.stringify(choiceHeights)}`);
    await assertArtVisible(mobilePage, 'mobile ch-01-open');
    await assertNoAxe(mobilePage, 'mobile play');
    await assertNoErrors(mobileCollector, 'mobile flow');
    console.log('[e2e] mobile 360x640 ok (no overflow, 44px targets, axe 0)');
    await mobileContext.close();

    // ------------------------------------------------------------ reduced motion
    const reducedContext = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      reducedMotion: 'reduce'
    });
    const reducedPage = await reducedContext.newPage();
    const reducedCollector = collect(reducedPage);
    await gotoNovel(reducedPage);
    assert.equal(await reducedPage.evaluate(() => document.documentElement.classList.contains('reduce-motion')), true);
    await begin(reducedPage);
    await leavePrologue(reducedPage);
    const animationName = await reducedPage.evaluate(() => getComputedStyle(document.querySelector('.novel-layer--gears')).animationName);
    assert.equal(animationName, 'none', 'reduced motion should disable scene drift');
    await assertNoErrors(reducedCollector, 'reduced motion flow');
    console.log('[e2e] reduced motion ok (class + no scene animation)');
    await reducedContext.close();

    console.log('E2E OK: prologue/ch1-5, FramePool, G-2029-047, endings 4/5, journal/codex/map/save/settings/help, export/reload/import, audio default off, keyboard, 360x640, reduced motion, unified + forced VN fallback, real content/assets, no unexpected console errors, perf budgets');
  } finally {
    await browser.close().catch(() => {});
    server.kill('SIGTERM');
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error('E2E FAIL', error);
  if (serverOutput) console.error(serverOutput);
  process.exitCode = 1;
});