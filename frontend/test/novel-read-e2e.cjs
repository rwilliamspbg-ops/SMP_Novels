'use strict';

/**
 * Playwright check for the read mode: the full 40-chapter manuscript inside
 * the /novel/ shell. Exercises the title entry point, chapter rail/select,
 * prev/next, progress persistence across reload, mobile layout, axe, and
 * console/page errors.
 *
 * No commits, pushes, or branch switches.
 */

const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');
const PORT = Number(process.env.NOVEL_READ_E2E_PORT || 4183);
const BASE = `http://127.0.0.1:${PORT}`;
const { chromium } = require(path.join(ROOT, 'node_modules', 'playwright'));
const AXE_PATH = path.join(ROOT, 'node_modules', 'axe-core', 'axe.min.js');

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
      if (response.ok) return;
    } catch {
      // Not listening yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Read-mode static server did not start:\n${serverOutput}`);
}

function collect(page) {
  const state = { pageErrors: [], consoleErrors: [] };
  page.on('pageerror', (error) => state.pageErrors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') state.consoleErrors.push(message.text());
  });
  return state;
}

async function gotoNovel(page) {
  await page.goto(`${BASE}/novel/`, { waitUntil: 'domcontentloaded', timeout: 20000 });
  await page.waitForFunction(() => window.brassProtocolNovel?.content?.entries?.length > 0, null, { timeout: 20000 });
  await page.waitForSelector('#novel-title-view:not([hidden])', { timeout: 10000 });
}

async function openRead(page) {
  await page.getByRole('button', { name: /Read the full 40 chapters/ }).click();
  await page.waitForSelector('#novel-read-view:not([hidden])', { timeout: 10000 });
  await page.waitForFunction(() => Boolean(document.querySelector('[data-read-progress]')?.textContent), null, { timeout: 10000 });
}

async function assertNoAxe(page, label) {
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

async function main() {
  await waitForServer();
  const browser = await chromium.launch({
    ...(process.env.CHROMIUM_EXECUTABLE_PATH ? { executablePath: process.env.CHROMIUM_EXECUTABLE_PATH } : {})
  });

  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    const collector = collect(page);

    // Legacy landing: /novel/?mode=read opens the manuscript without the title.
    await page.goto(`${BASE}/novel/?mode=read`, { waitUntil: 'domcontentloaded', timeout: 20000 });
    await page.waitForSelector('#novel-read-view:not([hidden])', { timeout: 10000 });
    assert.equal(await page.locator('.read-rail-item').count(), 40);
    console.log('[e2e] ?mode=read lands directly in the manuscript ok');

    await gotoNovel(page);
    await openRead(page);

    assert.equal(await page.locator('.read-rail-item').count(), 40);
    assert.match(await page.textContent('[data-read-progress]'), /1 of 40/);
    assert.match(await page.textContent('#read-heading'), /Prologue: The First Success/);
    assert.ok((await page.locator('.read-paragraph').count()) > 3, 'prologue has prose paragraphs');

    await page.locator('.read-rail-item[data-chapter-id="1"]').click();
    await page.waitForFunction(() => document.querySelector('#read-heading')?.textContent === 'The Hum');
    assert.ok((await page.locator('.read-paragraph').count()) > 3, 'chapter 1 has prose paragraphs');
    assert.match(await page.textContent('[data-read-progress]'), /2 of 40/);

    await page.locator('.read-rail-item[data-chapter-id="epilogue"]').click();
    await page.waitForFunction(() => document.querySelector('#read-heading')?.textContent === 'Epilogue: The Hum Returns');
    assert.match(await page.textContent('[data-read-progress]'), /40 of 40/);

    const prevDisabled = await page.locator('[data-read-prev]').isDisabled();
    assert.equal(prevDisabled, false, 'epilogue has a previous chapter');
    await page.locator('[data-read-prev]').click();
    await page.waitForFunction(() => document.querySelector('[data-read-progress]')?.textContent.includes('39 of 40'));

    await assertNoAxe(page, 'read view');
    await assertNoErrors(collector, 'read view');
    console.log('[e2e] read mode: 40 chapters, rail/select, progress, prev/next ok');

    // Reload: the read ledger should resume at the last opened chapter.
    await page.reload();
    await gotoNovel(page);
    await openRead(page);
    await page.waitForFunction(() => document.querySelector('#read-heading')?.textContent === 'The Final Code Review');
    assert.match(await page.textContent('[data-read-progress]'), /39 of 40/);
    console.log('[e2e] read progress survives reload ok');

    // Mobile: select-based chapter rail, no horizontal overflow, axe clean.
    const mobile = await browser.newContext({ viewport: { width: 360, height: 640 } });
    const mobilePage = await mobile.newPage();
    const mobileCollector = collect(mobilePage);
    await gotoNovel(mobilePage);
    await openRead(mobilePage);
    const overflow = await mobilePage.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflow <= 1, `mobile horizontal overflow: ${overflow}px`);
    assert.equal(await mobilePage.locator('.read-select').isVisible(), true);
    assert.equal(await mobilePage.locator('.read-rail-list').isVisible(), false);
    await mobilePage.locator('.read-select').selectOption('epilogue');
    await mobilePage.waitForFunction(() => document.querySelector('#read-heading')?.textContent === 'Epilogue: The Hum Returns');
    await assertNoAxe(mobilePage, 'mobile read');
    await assertNoErrors(mobileCollector, 'mobile read');
    console.log('[e2e] read mode mobile + axe ok');

    await context.close();
    await mobile.close();
  } finally {
    await browser.close();
    server.kill('SIGTERM');
  }
}

main().catch((error) => {
  console.error(error);
  server.kill('SIGTERM');
  process.exit(1);
});