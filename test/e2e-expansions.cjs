const { chromium } = require('playwright');
const assert = require('node:assert');

const BASE = process.env.BASE_URL || 'http://localhost:3101';

(async () => {
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_EXE ? { executablePath: process.env.CHROMIUM_EXE } : {}) });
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

  const username = `e2e_story_${Date.now().toString(36)}`;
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
  assert.equal(manifest.source, 'expanded', 'default graph should be the expanded story');
  assert.equal(manifest.chapterCount, 21, 'story should have 21 chapters');
  assert.equal(manifest.choiceCount, 35, 'story should have 35 choices');
  assert.deepEqual([...manifest.expansion.terminals].sort((a, b) => a - b), [4, 5, 14, 20, 21]);

  assert.equal(await page.textContent('#metric-chapter'), '1', 'should start at chapter 1');

  // 1 -> 3, then the appended "trace the leak" choice -> 7.
  await page.click('.choice:nth-child(2)');
  await page.waitForFunction(() => document.getElementById('metric-chapter')?.textContent === '3', null, { timeout: 10000 });
  assert.equal(await page.locator('.choice').count(), 3, 'chapter 3 should expose the appended expansion choice');
  assert.match(await page.textContent('.choice:nth-child(3)'), /Trace the leak to the null-sink/, 'chapter 3 choice 3');

  await page.click('.choice:nth-child(3)');
  await page.waitForFunction(() => document.getElementById('metric-chapter')?.textContent === '7', null, { timeout: 10000 });
  assert.match(await page.textContent('#story-text'), /Null-Sink|null-sink/i, 'chapter 7 text');

  // 7 -> 8 -> 9 -> 10 -> 11 -> 12 -> 13 -> 14, the long path to a new ending.
  await page.click('.choice:nth-child(1)');
  await page.waitForFunction(() => document.getElementById('metric-chapter')?.textContent === '8', null, { timeout: 10000 });
  assert.match(await page.textContent('#story-text'), /Mirror Layer/i, 'chapter 8 text');

  await page.click('.choice:nth-child(3)');
  await page.waitForFunction(() => document.getElementById('metric-chapter')?.textContent === '9', null, { timeout: 10000 });
  assert.match(await page.textContent('#story-text'), /Quorum/i, 'chapter 9 text');

  await page.click('.choice:nth-child(1)');
  await page.waitForFunction(() => document.getElementById('metric-chapter')?.textContent === '10', null, { timeout: 10000 });
  assert.match(await page.textContent('#story-text'), /Test Vector/i, 'chapter 10 text');

  await page.click('.choice:nth-child(1)');
  await page.waitForFunction(() => document.getElementById('metric-chapter')?.textContent === '11', null, { timeout: 10000 });
  assert.match(await page.textContent('#story-text'), /Reading Room/i, 'chapter 11 text');

  await page.click('.choice:nth-child(1)');
  await page.waitForFunction(() => document.getElementById('metric-chapter')?.textContent === '12', null, { timeout: 10000 });
  assert.match(await page.textContent('#story-text'), /Third Reading/i, 'chapter 12 text');

  await page.click('.choice:nth-child(1)');
  await page.waitForFunction(() => document.getElementById('metric-chapter')?.textContent === '13', null, { timeout: 10000 });
  assert.match(await page.textContent('#story-text'), /Next Frame/i, 'chapter 13 text');

  await page.click('.choice:nth-child(1)');
  await page.waitForFunction(() => document.getElementById('metric-chapter')?.textContent === '14', null, { timeout: 10000 });
  assert.match(await page.textContent('#story-text'), /consensus is reborn/i, 'chapter 14 text');
  assert.match(await page.textContent('#status'), /Run complete/, 'chapter 14 should be terminal');

  // Restart and replay to the other path, through 15, to ending 21.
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

  await page.click('.choice:nth-child(3)');
  await page.waitForFunction(() => document.getElementById('metric-chapter')?.textContent === '9', null, { timeout: 10000 });
  await page.click('.choice:nth-child(1)');
  await page.waitForFunction(() => document.getElementById('metric-chapter')?.textContent === '10', null, { timeout: 10000 });
  await page.click('.choice:nth-child(1)');
  await page.waitForFunction(() => document.getElementById('metric-chapter')?.textContent === '11', null, { timeout: 10000 });
  await page.click('.choice:nth-child(1)');
  await page.waitForFunction(() => document.getElementById('metric-chapter')?.textContent === '12', null, { timeout: 10000 });
  await page.click('.choice:nth-child(1)');
  await page.waitForFunction(() => document.getElementById('metric-chapter')?.textContent === '13', null, { timeout: 10000 });
  await page.click('.choice:nth-child(2)');
  await page.waitForFunction(() => document.getElementById('metric-chapter')?.textContent === '15', null, { timeout: 10000 });
  assert.match(await page.textContent('#story-text'), /You become the witness/i, 'chapter 15 text');

  await page.click('.choice:nth-child(1)');
  await page.waitForFunction(() => document.getElementById('metric-chapter')?.textContent === '16', null, { timeout: 10000 });
  await page.click('.choice:nth-child(1)');
  await page.waitForFunction(() => document.getElementById('metric-chapter')?.textContent === '17', null, { timeout: 10000 });
  await page.click('.choice:nth-child(1)');
  await page.waitForFunction(() => document.getElementById('metric-chapter')?.textContent === '18', null, { timeout: 10000 });
  await page.click('.choice:nth-child(1)');
  await page.waitForFunction(() => document.getElementById('metric-chapter')?.textContent === '19', null, { timeout: 10000 });
  await page.click('.choice:nth-child(3)');
  await page.waitForFunction(() => document.getElementById('metric-chapter')?.textContent === '21', null, { timeout: 10000 });
  assert.match(await page.textContent('#story-text'), /OmniCorp released a quantum-mimic key/, 'chapter 21 text');
  assert.match(await page.textContent('#status'), /Run complete/, 'chapter 21 should be terminal');

  assert.equal(errors.length, 0, `unexpected page errors:\n${errors.join('\n')}`);
  console.log('E2E story OK');
  console.log(`username=${username}`);
  console.log(`path=1 > 3 > 7 > 8 > 9 > 10 > 11 > 12 > 13 > 14 and 1 > 3 > 6 > 8 > 9 > 10 > 11 > 12 > 13 > 15 > 16 > 17 > 18 > 19 > 21`);

  await browser.close();
})().catch((error) => {
  console.error('E2E STORY FAILED');
  console.error(error);
  process.exit(1);
});