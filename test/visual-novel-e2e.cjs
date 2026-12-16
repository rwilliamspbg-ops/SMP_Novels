'use strict';

/**
 * Playwright end-to-end check for the standalone Visual Novel pilot.
 *
 * Expects the backend to be running against a disposable database with real
 * content/visual-novel content, e.g.:
 *
 *   cd backend && DB_HOST=/var/run/postgresql DB_USER=ryan \
 *     DB_NAME=interactive_novel_test PORT=3101 LOG_LEVEL=error \
 *     node src/server_fastify.js
 *
 *   node test/visual-novel-e2e.cjs
 *
 * The test registers a throwaway reader, drives ch-01 through the FramePool
 * challenge and the G-2029-047 vote to ending 5, checks export/reload restore,
 * journal/codex/map/settings, mobile layout, reduced motion, keyboard choice
 * activation, and the unauthenticated API boundary. It does not commit or push.
 */
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require(path.join(__dirname, '..', 'node_modules', 'playwright'));

const AXE_PATH = require.resolve('axe-core/axe.min.js');

const BASE = process.env.BASE || 'http://127.0.0.1:3101';
const USER = `vn_e2e_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`.slice(0, 32);
const PASS = 'password123';
const SOLUTION = `function solution(frameSize) {
  const free = [];
  return {
    acquire() {
      if (free.length > 0) return free.pop();
      return new Uint8Array(frameSize);
    },
    release(buffer) {
      if (buffer && buffer.length === frameSize) free.push(buffer);
    }
  };
}`;

async function restart(api) {
  const response = await api.post('/api/visual-novel/restart');
  assert.equal(response.status(), 200, `restart: ${response.status()} ${response.text()}`);
}

async function state(api) {
  const response = await api.get('/api/visual-novel/state');
  assert.equal(response.status(), 200, `state: ${response.status()} ${response.text()}`);
  return response.json();
}

async function waitForContent(page) {
  await page.waitForFunction(() => window.brassProtocolApp?.content && window.brassProtocolApp?.run, null, { timeout: 15000 });
}

async function waitForTitle(page) {
  await page.waitForSelector('#vn-title-view:not([hidden])', { timeout: 10000 });
  await page.waitForFunction(() => /Continue saved run|Begin the pilot/.test(document.querySelector('.vn-title-actions')?.textContent || ''), null, { timeout: 10000 });
}

async function gotoTitle(page) {
  await page.goto(`${BASE}/visual-novel/`, { waitUntil: 'domcontentloaded', timeout: 20000 });
  await waitForContent(page);
  await waitForTitle(page);
}

function collectAssets(page) {
  const assets = [];
  page.on('response', (response) => {
    if (response.url().includes('/visual-novel/assets/')) {
      assets.push({ url: response.url(), status: response.status() });
    }
  });
  return assets;
}

async function assertAssets(assets, label, minimum = 2) {
  const failures = assets.filter((asset) => asset.status !== 200);
  assert.deepEqual(failures, [], `${label}: failed asset requests: ${JSON.stringify(failures)}`);
  assert.ok(assets.length >= minimum, `${label}: expected at least ${minimum} asset requests, got ${assets.length}`);
  const unique = new Set(assets.map((asset) => asset.url));
  assert.ok(unique.size >= 2, `${label}: expected distinct asset URLs, got ${unique.size}`);
}

async function assertNoAxe(page, label) {
  await page.addScriptTag({ path: AXE_PATH });
  const results = await page.evaluate(async () => axe.run(document, {
    runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] }
  }));
  assert.equal(results.violations.length, 0, `${label} axe violations: ${JSON.stringify(results.violations, null, 2)}`);
}

async function performanceReport(page) {
  await page.waitForLoadState('load');
  return page.evaluate(() => {
    const navigation = performance.getEntriesByType('navigation')[0] || {};
    const resources = performance.getEntriesByType('resource').filter((entry) => entry.name.includes('/visual-novel/'));
    const transferBytes = resources.reduce((sum, entry) => sum + (entry.transferSize || 0), 0);
    const decodedBytes = resources.reduce((sum, entry) => sum + (entry.decodedBodySize || 0), 0);
    return {
      requests: resources.length,
      transferBytes,
      decodedBytes,
      domContentLoadedMs: Math.round(navigation.domContentLoadedEventEnd || 0),
      loadMs: Math.round(navigation.loadEventEnd || 0)
    };
  });
}

async function codeChallenge(page) {
  await page.waitForSelector('.vn-code-panel', { timeout: 10000 });
  await page.waitForSelector('.vn-code-editor', { timeout: 10000 });
  assert.match(await page.textContent('.vn-text'), /FramePool/);
  assert.ok((await page.locator('.vn-choice').count()) >= 2, 'ch-01 should offer at least two choices');
  await page.locator('.vn-code-editor').fill(SOLUTION);
  await page.getByRole('button', { name: 'Check' }).click();
  await page.waitForFunction(() => document.querySelector('.vn-code-status')?.textContent.includes('Challenge complete'), null, { timeout: 20000 });
  assert.match(await page.textContent('.vn-code-status'), /completed/i);
}

async function playEndingFive(page) {
  await page.getByRole('button', { name: /Examine the terminal yourself/ }).click();
  await page.waitForFunction(() => [...document.querySelectorAll('.vn-choice')].some((button) => button.textContent.includes('Follow the leak to the consensus layer')));
  await page.getByRole('button', { name: /Follow the leak to the consensus layer/ }).click();
  await page.waitForFunction(() => [...document.querySelectorAll('.vn-choice')].some((button) => button.textContent.includes('Ask what a Byzantine failure is')));
  await page.getByRole('button', { name: /Ask what a Byzantine failure is/ }).click();
  await page.waitForFunction(() => document.querySelector('.vn-vote-prompt')?.textContent.includes('G-2029-047'));
  await page.getByRole('button', { name: /Maintain the 55\.5% threshold/ }).click();
  await page.waitForFunction(() => {
    const banner = document.querySelector('.vn-vote-banner');
    return banner && banner.textContent.includes('Vote recorded');
  });
  assert.match(await page.textContent('.vn-vote-banner'), /Maintain the 55\.5% threshold/);
  await page.getByRole('button', { name: /Accept the cost and keep the integrity/ }).click();
  await page.waitForSelector('.vn-ledger-title', { timeout: 10000 });
  assert.match(await page.textContent('.vn-ledger-title'), /Ending 5/);
  assert.match(await page.textContent('.vn-ledger-vote'), /G-2029-047/);
  assert.match(await page.textContent('.vn-ledger-vote'), /Maintain the 55\.5% threshold/);
  assert.match(await page.textContent('.vn-ledger-list'), /chapter1_framepool · completed/);
}

async function openPanels(page) {
  await page.getByRole('button', { name: 'Journal' }).first().click();
  await page.waitForSelector('dialog[open] .vn-journal-entry');
  assert.ok((await page.locator('dialog[open] .vn-journal-entry').count()) > 0);
  await assertNoAxe(page, 'Journal dialog');
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Codex' }).first().click();
  await page.waitForSelector('dialog[open] .vn-journal-entry');
  assert.ok((await page.locator('dialog[open] .vn-journal-entry').count()) >= 4);
  await assertNoAxe(page, 'Codex dialog');
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Chapter map' }).first().click();
  await page.waitForSelector('dialog[open] .vn-map-row');
  assert.equal(await page.locator('dialog[open] .vn-map-row').count(), 5);
  await assertNoAxe(page, 'Chapter map dialog');
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Settings' }).first().click();
  await page.waitForSelector('dialog[open] input[data-setting="audioEnabled"]');
  assert.equal(await page.locator('input[data-setting="audioEnabled"]').isChecked(), false);
  assert.equal(await page.locator('select[data-setting="reduceMotion"]').inputValue(), 'auto');
  await assertNoAxe(page, 'Settings dialog');
  await page.keyboard.press('Escape');
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ baseURL: BASE, viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const api = context.request;

  const registered = await api.post('/auth/register', { data: { username: USER, password: PASS } });
  assert.equal(registered.status(), 201, `register: ${registered.status()} ${registered.text()}`);
  await restart(api);
  const initial = await state(api);
  assert.equal(initial.run.currentScene, 'ch-01-open');
  assert.equal(initial.run.version, 1);

  const page = await context.newPage();
  const assets = collectAssets(page);
  const errors = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });

  await gotoTitle(page);
  assert.match(await page.textContent('.vn-title'), /The Brass Protocol/);
  assert.equal(await page.locator('#vn-boot').evaluate((node) => node.hidden), true);
  await assertNoAxe(page, 'title');

  await page.getByRole('button', { name: /Continue saved run|Begin the pilot/ }).click();
  await page.waitForSelector('#vn-play-view:not([hidden])', { timeout: 10000 });
  await page.waitForFunction(() => document.images.length >= 2 && [...document.images].every((image) => image.complete), null, { timeout: 10000 });
  await assertAssets(assets, 'title/play assets');

  await codeChallenge(page);
  console.log('[e2e] code challenge ok');
  await assertNoAxe(page, 'play with FramePool challenge');
  await playEndingFive(page);
  console.log('[e2e] ending 5 ok');
  await assertNoAxe(page, 'ledger ending 5');
  await assertAssets(assets, 'ending assets', 3);
  const perf = await performanceReport(page);
  console.log(`[e2e] perf: ${perf.requests} requests, ${(perf.decodedBytes / 1024).toFixed(1)} KiB decoded, DOM ${perf.domContentLoadedMs}ms, load ${perf.loadMs}ms`);
  assert.ok(perf.decodedBytes < 2_000_000, `visual novel payload too large: ${perf.decodedBytes} bytes`);

  const downloadPromise = page.waitForEvent('download', { timeout: 10000 });
  await page.getByRole('button', { name: /Export summary/ }).click();
  const download = await downloadPromise;
  assert.equal(download.suggestedFilename(), 'brass-protocol-summary.json');
  console.log('[e2e] export ok');

  await page.reload({ waitUntil: 'domcontentloaded', timeout: 20000 });
  await waitForContent(page);
  await page.waitForSelector('.vn-ledger-title', { timeout: 15000 });
  assert.match(await page.textContent('.vn-ledger-title'), /Ending 5/);
  console.log('[e2e] reload restore ok');
  await assertNoAxe(page, 'ledger after reload');

  // The reloaded run is the authenticated server run, not a local save.
  const restored = await state(api);
  assert.equal(restored.run.currentScene, 'ch-05-ledger');
  assert.equal(restored.run.ending, 5);

  await openPanels(page);
  console.log('[e2e] panels ok');

  // Mobile 360x640: no horizontal overflow and 44px targets.
  await restart(api);
  const mobileContext = await browser.newContext({
    viewport: { width: 360, height: 640 },
    storageState: context.storageState()
  });
  const mobile = await mobileContext.newPage();
  const mobileErrors = [];
  mobile.on('pageerror', (error) => mobileErrors.push(error.message));
  await gotoTitle(mobile);
  const overflow = await mobile.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(overflow <= 1, `mobile horizontal overflow: ${overflow}px`);
  const primaryBox = await mobile.locator('.vn-title-actions .vn-btn').first().boundingBox();
  assert.ok(primaryBox.height >= 44, `mobile target height ${primaryBox.height}`);
  await mobileContext.close();
  console.log('[e2e] mobile ok');

  // Reduced motion is honored from the system preference.
  const reducedContext = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    reducedMotion: 'reduce',
    storageState: context.storageState()
  });
  const reduced = await reducedContext.newPage();
  const reducedErrors = [];
  reduced.on('pageerror', (error) => reducedErrors.push(error.message));
  await gotoTitle(reduced);
  assert.equal(await reduced.evaluate(() => document.documentElement.classList.contains('reduce-motion')), true);
  await reducedContext.close();
  console.log('[e2e] reduced motion ok');

  // Keyboard activation on a fresh run.
  await restart(api);
  const keyboardContext = await browser.newContext({ viewport: { width: 1440, height: 900 }, storageState: context.storageState() });
  const keyboard = await keyboardContext.newPage();
  const keyboardErrors = [];
  keyboard.on('pageerror', (error) => keyboardErrors.push(error.message));
  await gotoTitle(keyboard);
  await keyboard.getByRole('button', { name: /Continue saved run|Begin the pilot/ }).click();
  await keyboard.waitForSelector('#vn-play-view:not([hidden])', { timeout: 10000 });
  await codeChallenge(keyboard);
  await keyboard.locator('.vn-choice').first().focus();
  await keyboard.keyboard.press('Enter');
  await keyboard.waitForFunction(() => [...document.querySelectorAll('.vn-choice')].some((button) => button.textContent.includes('Ask how the FramePool lost its buffers')));
  assert.equal(await keyboard.evaluate(() => window.brassProtocolApp.run.path.at(-1).sceneId), 'ch-01-elias');
  await keyboardContext.close();
  console.log('[e2e] keyboard ok');

  // Unauthenticated VN endpoints are rejected.
  const anonContext = await browser.newContext({ baseURL: BASE, viewport: { width: 1280, height: 800 } });
  const anon = anonContext.request;
  assert.equal((await anon.get('/api/visual-novel/state')).status(), 401);
  assert.equal((await anon.post('/api/visual-novel/choice', { data: { sceneId: 'ch-01-open', choiceId: 'examine-terminal' } })).status(), 401);
  await anonContext.close();

  // Public content, static shell, and content asset paths.
  const content = await (await api.get('/api/visual-novel/content')).json();
  assert.equal(content.scenes.length, 14);
  assert.equal(content.startScene, 'ch-01-open');
  const quorum = content.scenes.find((scene) => scene.id === 'ch-02-quorum');
  assert.deepEqual(quorum.vote.options.map((option) => option.id), [1, 2]);
  assert.equal(quorum.vote.options[0].impact, 'Vulnerability opens; centralization increases.');
  assert.equal((await (await api.get('/visual-novel/')).status()), 200);
  assert.equal((await (await api.get('/visual-novel/assets/visual-novel/bg/ch-01-machine-hall.svg')).status()), 200);
  console.log('[e2e] content/static ok');

  assert.deepEqual(errors, [], `console/page errors: ${JSON.stringify(errors)}`);
  assert.deepEqual(mobileErrors, [], `mobile errors: ${JSON.stringify(mobileErrors)}`);
  assert.deepEqual(reducedErrors, [], `reduced-motion errors: ${JSON.stringify(reducedErrors)}`);
  assert.deepEqual(keyboardErrors, [], `keyboard errors: ${JSON.stringify(keyboardErrors)}`);

  console.log(`E2E OK: real backend/content, ch-01 FramePool + G-2029-047, ending 5, export, reload restore, journal/codex/map/settings, 360x640, reduced motion, keyboard, 401 boundary, 14-scene content, assets ${assets.length} requests, ${perf.decodedBytes} bytes decoded`);
  await browser.close();
}

main().catch(async (error) => {
  console.error('E2E FAIL', error);
  process.exitCode = 1;
});