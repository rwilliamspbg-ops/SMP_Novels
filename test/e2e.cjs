const { chromium } = require('playwright');
const assert = require('node:assert');

const BASE = process.env.BASE_URL || 'http://localhost:3001';

(async () => {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext();
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });

  await page.goto(`${BASE}/?e2e=${Date.now()}`, { waitUntil: 'networkidle' });
  await page.waitForSelector('#username', { timeout: 10000 });

  const username = `e2e_${Date.now().toString(36)}`;
  await page.click('#toggle-mode');
  await page.fill('#username', username);
  await page.fill('#password', 'password123');
  await page.click('#auth-submit');

  await page.waitForFunction(() => {
    const story = document.getElementById('story-text');
    return story && story.textContent.trim().length > 0 && document.getElementById('auth-panel').hidden;
  }, null, { timeout: 10000 });

  assert.equal(await page.textContent('#metric-chapter'), '1', 'should start at chapter 1');
  assert.match(await page.textContent('#story-text'), /Aegis Core|FramePool/i, 'chapter 1 text');

  await page.click('.choice');
  await page.waitForFunction(() => document.getElementById('metric-chapter')?.textContent === '2', null, { timeout: 10000 });
  assert.match(await page.textContent('#story-text'), /Byzantine|consensus/i, 'chapter 2 text');
  assert.ok(await page.$('#interactive-zone .vote-panel'), 'governance vote panel should render');

  await page.click('.choice');
  await page.waitForFunction(() => document.getElementById('metric-chapter')?.textContent === '4', null, { timeout: 10000 });
  assert.match(await page.textContent('#story-text'), /Protocol|stabiliz|central/i, 'chapter 4 text');
  assert.match(await page.textContent('#status'), /Run complete/, 'terminal status');

  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => document.getElementById('metric-chapter')?.textContent === '4', null, { timeout: 10000 });
  assert.equal(await page.textContent('#metric-chapter'), '4', 'progress should survive reload');
  assert.ok((await page.textContent('#story-text')).length > 0, 'chapter 4 should render after reload');

  const pdf = await page.request.get(`${BASE}/novel.pdf`);
  assert.equal(pdf.status(), 200, 'PDF should be served');
  assert.match(pdf.headers()['content-type'] || '', /application\/pdf/, 'PDF content type');

  const anonymousContext = await browser.newContext();
  const anonymousAdmin = await anonymousContext.request.get(`${BASE}/admin/chapters`);
  assert.equal(anonymousAdmin.status(), 401, 'admin should require a session');
  await anonymousContext.close();

  console.log('E2E OK');
  console.log(`username=${username}`);
  console.log(`chapter_after_reload=${await page.textContent('#metric-chapter')}`);
  console.log(`story_chars=${(await page.textContent('#story-text')).length}`);
  console.log(`page_errors=${errors.length}`);
  if (errors.length) console.log(errors.join('\n'));

  await browser.close();
})().catch((error) => {
  console.error('E2E FAILED');
  console.error(error);
  process.exit(1);
});