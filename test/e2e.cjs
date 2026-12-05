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
    // The anonymous /auth/me probe is expected to return 401; the app shows the login form.
    if (message.type() === 'error' && !message.text().includes('status of 401 (Unauthorized)')) {
      errors.push(`console: ${message.text()}`);
    }
  });
  page.on('response', (response) => {
    if (response.status() === 401 && !response.url().endsWith('/auth/me')) {
      console.log('unexpected 401', response.url());
    }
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

  await page.click('#view-manuscript');
  await page.waitForFunction(() => document.querySelectorAll('#manuscript-select option').length === 40, null, { timeout: 10000 });
  assert.ok((await page.textContent('#manuscript-text')).length > 100, 'manuscript chapter text');
  assert.match(await page.textContent('#manuscript-meta'), /The Hum|page/i, 'manuscript meta');

  await page.click('#view-training');
  await page.click('#training-train');
  await page.waitForFunction(() => (document.getElementById('training-output')?.textContent || '').includes('Model trained'), null, { timeout: 30000 });
  await page.click('#training-generate');
  await page.waitForFunction(() => (document.getElementById('training-status')?.textContent || '').includes('Generated'), null, { timeout: 30000 });
  assert.ok((await page.textContent('#training-output')).length > 50, 'generated passage');

  page.once('dialog', (dialog) => dialog.accept());
  await page.click('#restart');
  await page.waitForFunction(() => document.getElementById('metric-chapter')?.textContent === '1', null, { timeout: 10000 });
  await page.waitForFunction(() => (document.getElementById('training-status')?.textContent || '').includes('No model loaded'), null, { timeout: 10000 });
  assert.equal(await page.textContent('#metric-chapter'), '1', 'restart resets chapter');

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