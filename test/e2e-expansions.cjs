const { chromium } = require('playwright');
const assert = require('node:assert');

const BASE = process.env.BASE_URL || 'http://localhost:3101';

(async () => {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext();
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error' && !message.text().includes('status of 401 (Unauthorized)')) {
      errors.push(`console: ${message.text()}`);
    }
  });

  await page.goto(`${BASE}/?e2e=${Date.now()}`, { waitUntil: 'networkidle' });
  await page.waitForSelector('#username', { timeout: 10000 });

  const username = `e2e_exp_${Date.now().toString(36)}`;
  await page.click('#toggle-mode');
  await page.fill('#username', username);
  await page.fill('#password', 'password123');
  await page.click('#auth-submit');
  await page.waitForFunction(() => {
    const story = document.getElementById('story-text');
    return story && story.textContent.trim().length > 0 && document.getElementById('auth-panel').hidden;
  }, null, { timeout: 10000 });

  const manifestResponse = await page.request.get(`${BASE}/api/narrative/manifest`);
  assert.equal(manifestResponse.status(), 200, 'narrative manifest should succeed');
  const manifest = await manifestResponse.json();
  assert.equal(manifest.source, 'expanded', 'server should run with the expansion flag');
  assert.equal(manifest.chapterCount, 8, 'expanded graph should have 8 chapters');
  assert.equal(manifest.choiceCount, 13, 'expanded graph should have 13 choices');

  assert.equal(await page.textContent('#metric-chapter'), '1', 'should start at chapter 1');

  // Chapter 1 -> 3 through the unchanged baseline choice.
  await page.click('.choice:nth-child(2)');
  await page.waitForFunction(() => document.getElementById('metric-chapter')?.textContent === '3', null, { timeout: 10000 });
  assert.equal(await page.locator('.choice').count(), 3, 'chapter 3 should expose the appended expansion choice');
  assert.match(await page.textContent('.choice:nth-child(3)'), /Trace the leak to the null-sink/, 'chapter 3 choice 3');

  // Chapter 3 -> 7 -> 8 -> 5 through the new branch.
  await page.click('.choice:nth-child(3)');
  await page.waitForFunction(() => document.getElementById('metric-chapter')?.textContent === '7', null, { timeout: 10000 });
  assert.match(await page.textContent('#story-text'), /null-sink/i, 'chapter 7 text');
  assert.ok(await page.$('#interactive-zone .code-panel'), 'chapter 7 code snippet should render');

  await page.click('.choice:nth-child(1)');
  await page.waitForFunction(() => document.getElementById('metric-chapter')?.textContent === '8', null, { timeout: 10000 });
  assert.match(await page.textContent('#story-text'), /Mirror Layer/i, 'chapter 8 text');

  await page.click('.choice:nth-child(2)');
  await page.waitForFunction(() => document.getElementById('metric-chapter')?.textContent === '5', null, { timeout: 10000 });
  assert.match(await page.textContent('#status'), /Run complete/, 'chapter 5 should be terminal');

  // Restart and exercise the second insertion: chapter 6 -> 8.
  page.once('dialog', (dialog) => dialog.accept());
  await page.click('#restart');
  await page.waitForFunction(() => document.getElementById('metric-chapter')?.textContent === '1', null, { timeout: 10000 });

  await page.click('.choice:nth-child(2)');
  await page.waitForFunction(() => document.getElementById('metric-chapter')?.textContent === '3', null, { timeout: 10000 });
  await page.click('.choice:nth-child(2)');
  await page.waitForFunction(() => document.getElementById('metric-chapter')?.textContent === '6', null, { timeout: 10000 });
  await page.click('.choice:nth-child(2)');
  await page.waitForFunction(() => document.getElementById('metric-chapter')?.textContent === '8', null, { timeout: 10000 });
  assert.match(await page.textContent('#story-text'), /Mirror Layer/i, 'chapter 8 via the chapter 6 insertion');

  assert.equal(errors.length, 0, `unexpected page errors:\n${errors.join('\n')}`);
  console.log('E2E expansions OK');
  console.log(`username=${username}`);
  console.log(`path=1 > 3 > 7 > 8 > 5 and 1 > 3 > 6 > 8`);

  await browser.close();
})().catch((error) => {
  console.error('E2E EXPANSIONS FAILED');
  console.error(error);
  process.exit(1);
});