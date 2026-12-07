const { chromium, request } = require('playwright');
const assert = require('node:assert');

const BASE = process.env.BASE_URL || 'http://127.0.0.1:3001';
const PASSWORD = 'password123';
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const FRAMEPOOL_SOLUTION = `function solution(frameSize) {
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
const results = [];

async function registerUser() {
  const api = await request.newContext({ baseURL: BASE });
  const username = `ux_${Date.now().toString(36)}`;
  const response = await api.post('/auth/register', { data: { username, password: PASSWORD } });
  assert.equal(response.status(), 201, `registration failed: ${response.status()} ${await response.text()}`);
  const state = await api.storageState();
  await api.dispose();
  return { username, state };
}

function assertNoPageErrors(pageErrors) {
  assert.deepEqual(pageErrors, [], `unexpected page errors: ${pageErrors.join('; ')}`);
}

async function gotoStory(page) {
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => {
    const story = document.getElementById('story-panel');
    return story && !story.hidden;
  }, null, { timeout: 10000 });
}

async function waitForChapter(page, chapter) {
  await page.waitForFunction((expected) => document.getElementById('metric-chapter')?.textContent === String(expected), chapter, { timeout: 10000 });
}

async function restartUser(storageState) {
  const api = await request.newContext({ baseURL: BASE, storageState });
  const response = await api.post('/api/restart', { data: {} });
  assert.equal(response.status(), 200, `restart failed: ${response.status()} ${await response.text()}`);
  await api.dispose();
}

(async () => {
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_EXE ? { executablePath: process.env.CHROMIUM_EXE } : {}) });
  const { username, state } = await registerUser();
  console.log(`user=${username}`);

  async function test(name, fn, options = {}) {
    const context = await browser.newContext({
      ...(options.state === undefined ? { storageState: state } : options.state === null ? {} : { storageState: options.state }),
      ...(options.viewport ? { viewport: options.viewport } : {})
    });
    const page = await context.newPage();
    const pageErrors = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));
    try {
      await fn({ context, page, pageErrors });
      results.push({ name, ok: true });
      console.log(`ok - ${name}`);
    } catch (error) {
      results.push({ name, ok: false });
      console.error(`not ok - ${name}`);
      console.error(error);
    } finally {
      await context.close();
    }
  }

  await test('boot shows a loading state before revealing the authenticated story', async ({ context, page, pageErrors }) => {
    await page.route('**/auth/me', async (route) => {
      await delay(700);
      await route.continue();
    });
    await page.goto(BASE, { waitUntil: 'domcontentloaded' });

    assert.equal(await page.locator('#boot-panel').isVisible(), true, 'boot panel is visible');
    assert.equal(await page.locator('#auth-panel').isVisible(), false, 'auth panel is hidden while booting');
    assert.match((await page.textContent('#boot-status')).trim(), /Loading your session/);

    await page.waitForFunction(() => !document.getElementById('story-panel').hidden, null, { timeout: 10000 });
    assert.equal(await page.locator('#boot-panel').isHidden(), true, 'boot panel hides after load');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'story-panel', 'focus moves to the story panel');
    assertNoPageErrors(pageErrors);
    
  });

  await test('a progress failure shows a retryable boot error and recovers', async ({ context, page, pageErrors }) => {
    await page.route('**/chapter/1', (route) => route.fulfill({
      status: 500,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'boom' })
    }));
    await page.goto(BASE, { waitUntil: 'domcontentloaded' });

    await page.waitForSelector('#boot-retry', { state: 'visible', timeout: 10000 });
    assert.equal(await page.locator('#boot-error').isVisible(), true, 'boot error is visible');
    assert.match(await page.textContent('#boot-error'), /Unable to load your session/);
    assert.equal(await page.locator('#auth-panel').isVisible(), false, 'login form is not shown for a server failure');

    await page.unroute('**/chapter/1');
    await page.click('#boot-retry');
    await page.waitForFunction(() => !document.getElementById('story-panel').hidden, null, { timeout: 10000 });
    // The retry can briefly reset the metric while the final progress render
    // settles; assert the stable final state, not the transient value.
    await page.waitForTimeout(200);
    assert.equal(await page.textContent('#metric-chapter'), '1');
    assert.equal(await page.locator('#boot-panel').isHidden(), true);
    assertNoPageErrors(pageErrors);
    
  });

  await test('the manuscript view reports loading while chapters are fetched', async ({ context, page }) => {
    await gotoStory(page);
    await page.route('**/api/manuscript', async (route) => {
      await delay(700);
      await route.continue();
    });

    await page.click('#view-manuscript');
    await page.waitForFunction(() => !document.getElementById('manuscript-panel').hidden);
    assert.equal(await page.locator('#manuscript-status').isVisible(), true, 'manuscript loading status is visible');
    assert.match(await page.textContent('#manuscript-status'), /Loading chapters/);
    assert.equal(await page.getAttribute('#manuscript-panel', 'aria-busy'), 'true');

    await page.waitForFunction(() => document.querySelectorAll('#manuscript-select option').length === 40, null, { timeout: 10000 });
    assert.equal(await page.locator('#manuscript-status').isHidden(), true, 'loading status hides after success');
    assert.equal(await page.getAttribute('#manuscript-panel', 'aria-busy'), 'false');
    
  });

  await test('a manuscript failure shows a retryable error and recovers', async ({ context, page }) => {
    await gotoStory(page);
    await page.route('**/api/manuscript', (route) => route.fulfill({
      status: 500,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'ms boom' })
    }));

    await page.click('#view-manuscript');
    await page.waitForSelector('#manuscript-retry', { state: 'visible', timeout: 10000 });
    assert.equal(await page.locator('#manuscript-error').isVisible(), true, 'manuscript error is visible');
    assert.match(await page.textContent('#manuscript-error'), /ms boom/);

    await page.unroute('**/api/manuscript');
    await page.click('#manuscript-retry');
    await page.waitForFunction(() => document.querySelectorAll('#manuscript-select option').length === 40, null, { timeout: 10000 });
    assert.equal(await page.locator('#manuscript-error').isHidden(), true, 'manuscript error clears after retry');
    await page.waitForFunction(
      () => (document.getElementById('manuscript-text')?.textContent || '').length > 100,
      null,
      { timeout: 10000 }
    );
    assert.ok((await page.textContent('#manuscript-text')).length > 100, 'chapter text renders after retry');
    
  });

  await test('recording a choice disables controls, announces progress, and restores focus', async ({ context, page }) => {
    await gotoStory(page);
    await page.route('**/choice', async (route) => {
      await delay(700);
      await route.continue();
    });

    await page.locator('#choices-container .choice').first().click();
    await page.waitForFunction(() => document.getElementById('story-panel').getAttribute('aria-busy') === 'true');
    assert.equal(await page.locator('#choices-container .choice').evaluateAll((buttons) => buttons.every((button) => button.disabled)), true, 'all choices are disabled while recording');
    assert.match(await page.textContent('#status'), /Recording choice/);
    assert.equal(await page.getAttribute('#story-panel', 'aria-busy'), 'true');

    await waitForChapter(page, 2);
    assert.equal(await page.evaluate(() => document.activeElement.className), 'choice', 'focus moves to the first choice');
    assert.equal(await page.getAttribute('#story-panel', 'aria-busy'), 'false');
    
  });

  await test('a failed choice shows an inline error, re-enables choices, and can be retried', async ({ context, page }) => {
    await gotoStory(page);
    await page.route('**/choice', (route) => route.abort());

    await page.locator('#choices-container .choice').first().click();
    await page.waitForSelector('#story-error', { state: 'visible', timeout: 10000 });
    assert.match(await page.textContent('#story-error'), /Network error/);
    assert.equal(await page.locator('#choices-container .choice').evaluateAll((buttons) => buttons.every((button) => !button.disabled)), true, 'choices are re-enabled');
    assert.equal(await page.getAttribute('#story-panel', 'aria-busy'), 'false');

    await page.unroute('**/choice');
    await page.locator('#choices-container .choice').first().click();
    await waitForChapter(page, 2);
    assert.equal(await page.locator('#story-error').isHidden(), true, 'story error clears on success');
    
  });

  await test('a training status failure shows a retryable error and recovers', async ({ context, page }) => {
    await gotoStory(page);
    await page.route('**/api/training/status', (route) => route.fulfill({
      status: 500,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'train boom' })
    }));

    await page.click('#view-training');
    await page.waitForSelector('#training-retry', { state: 'visible', timeout: 10000 });
    assert.equal(await page.locator('#training-error').isVisible(), true, 'training error is visible');
    assert.match(await page.textContent('#training-error'), /train boom/);
    assert.equal(await page.locator('#training-generate').isDisabled(), true, 'generate stays disabled without a model');

    await page.unroute('**/api/training/status');
    await page.click('#training-retry');
    await page.waitForFunction(() => document.getElementById('training-error').hidden, null, { timeout: 10000 });
    assert.match(await page.textContent('#training-status'), /No model loaded/);
    assert.equal(await page.locator('#training-generate').isDisabled(), true);
    
  });

  await test('the layout stays inside a phone viewport and choice targets are large enough', async ({ context, page }) => {
    await restartUser(state);
    await gotoStory(page);
    await page.setViewportSize({ width: 320, height: 700 });
    await page.waitForTimeout(150);

    let overflow = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, inner: window.innerWidth }));
    assert.ok(overflow.scroll <= overflow.inner + 1, `no horizontal overflow on story: ${JSON.stringify(overflow)}`);

    const choiceBox = await page.locator('#choices-container .choice').first().boundingBox();
    assert.ok(choiceBox.width <= 320 + 1, 'choice fits the viewport');
    assert.ok(choiceBox.height >= 44, 'choice target is at least 44px tall');

    await page.click('#view-manuscript');
    await page.waitForFunction(() => document.querySelectorAll('#manuscript-select option').length === 40, null, { timeout: 10000 });
    overflow = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, inner: window.innerWidth }));
    assert.ok(overflow.scroll <= overflow.inner + 1, `no horizontal overflow on manuscript: ${JSON.stringify(overflow)}`);
  }, { viewport: { width: 320, height: 700 } });

  await test('interactive controls have accessible names and the current view is exposed', async ({ context, page }) => {
    await gotoStory(page);

    const unnamed = await page.evaluate(() => {
      return Array.from(document.querySelectorAll('button, a, input, select'))
        .filter((element) => element.getClientRects().length > 0)
        .map((element) => {
          const text = (element.innerText || '').trim();
          const label = element.getAttribute('aria-label') || '';
          const tied = element.labels ? Array.from(element.labels).map((item) => item.textContent.trim()).join(' ') : '';
          return text || label || tied;
        })
        .filter((name) => name.length === 0);
    });
    assert.deepEqual(unnamed, [], `controls without accessible names: ${unnamed.length}`);

    assert.equal(await page.getAttribute('#view-story', 'aria-current'), 'page');
    await page.click('#view-manuscript');
    await page.waitForFunction(() => document.querySelectorAll('#manuscript-select option').length === 40, null, { timeout: 10000 });
    assert.equal(await page.getAttribute('#view-manuscript', 'aria-current'), 'page');
    assert.equal(await page.getAttribute('#view-story', 'aria-current'), null);
    
  });

  await test('signing in announces progress and moves focus to the reader', async ({ context, page, pageErrors }) => {
    await page.route('**/auth/login', async (route) => {
      await delay(700);
      await route.continue();
    });
    await page.goto(BASE, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#username', { state: 'visible', timeout: 10000 });
    await page.fill('#username', username);
    await page.fill('#password', PASSWORD);
    await page.click('#auth-submit');

    await page.waitForFunction(() => document.getElementById('auth-submit').disabled, null, { timeout: 10000 });
    assert.match(await page.textContent('#auth-submit'), /Signing in/);
    assert.equal(await page.getAttribute('#auth-submit', 'aria-busy'), 'true');

    await page.waitForFunction(() => !document.getElementById('story-panel').hidden, null, { timeout: 10000 });
    await page.waitForFunction(
      () => document.activeElement?.id === 'story-panel',
      null,
      { timeout: 10000 }
    );
    assert.equal(await page.evaluate(() => document.activeElement.id), 'story-panel', 'focus moves to the story panel');
    assertNoPageErrors(pageErrors);
  }, { state: null });

  await test('the Sandbox opens FramePool and the lesson checks pass', async ({ context, page, pageErrors }) => {
    await gotoStory(page);
    await page.click('#view-sandbox');
    await page.waitForSelector('.sandbox-catalog-item[data-lesson-id="chapter1_framepool"]');
    await page.click('.sandbox-catalog-item[data-lesson-id="chapter1_framepool"]');
    await page.waitForFunction(() =>
      document.querySelector('#sandbox-panel .lesson-title')?.textContent.includes('FramePool')
    );
    const editor = page.locator('#sandbox-panel .code-editor');
    await editor.waitFor({ state: 'visible' });
    await editor.fill(FRAMEPOOL_SOLUTION);
    await page.click('#sandbox-panel .lesson-check');
    await page.waitForFunction(() =>
      document.querySelector('#sandbox-panel .lesson-status')?.textContent.includes('Passed 3/3')
    , null, { timeout: 10000 });
    assert.match(await page.textContent('#sandbox-panel .lesson-output'), /PASS\s+Returns a frame/);
    assertNoPageErrors(pageErrors);
  });

  await test('the blank lab runs local output and enforces the worker timeout', async ({ context, page, pageErrors }) => {
    await gotoStory(page);
    await page.click('#view-sandbox');
    await page.waitForSelector('.sandbox-catalog-item[data-lesson-id="blank_lab"]');
    await page.click('.sandbox-catalog-item[data-lesson-id="blank_lab"]');
    const editor = page.locator('#sandbox-panel .code-editor');
    await editor.waitFor({ state: 'visible' });
    await editor.fill("console.log('sandbox-ok');");
    await page.click('#sandbox-panel .lesson-run');
    await page.waitForFunction(() =>
      document.querySelector('#sandbox-panel .lesson-output')?.textContent.includes('sandbox-ok')
    , null, { timeout: 10000 });
    assert.match(await page.textContent('#sandbox-panel .lesson-status'), /Complete/);
    assert.equal(await page.locator('#sandbox-panel .lesson-check').isDisabled(), true);

    await page.waitForFunction(() => !document.querySelector('#sandbox-panel .code-editor')?.disabled);
    await editor.fill('while (true) {}');
    await page.click('#sandbox-panel .lesson-run');
    await page.waitForFunction(() => /timed out/i.test(document.querySelector('#sandbox-panel .lesson-output')?.textContent || ''), null, { timeout: 10000 });
    assert.match(await page.textContent('#sandbox-panel .lesson-status'), /Action needs attention/);
    assertNoPageErrors(pageErrors);
  });

  await test('the Sandbox worker blocks network and parent posting', async ({ context, page, pageErrors }) => {
    await gotoStory(page);
    await page.click('#view-sandbox');
    await page.waitForSelector('.sandbox-catalog-item[data-lesson-id="blank_lab"]');
    await page.click('.sandbox-catalog-item[data-lesson-id="blank_lab"]');
    const editor = page.locator('#sandbox-panel .code-editor');
    await editor.waitFor({ state: 'visible' });
    await editor.fill(`try { fetch('https://example.com'); } catch (error) { console.log('blocked fetch', error.message); }
try { postMessage('x'); } catch (error) { console.log('blocked postMessage', error.message); }`);
    await page.click('#sandbox-panel .lesson-run');
    await page.waitForFunction(() => {
      const text = document.querySelector('#sandbox-panel .lesson-output')?.textContent || '';
      return text.includes('blocked fetch') && text.includes('blocked postMessage');
    }, null, { timeout: 10000 });
    const output = await page.textContent('#sandbox-panel .lesson-output');
    assert.match(output, /Network access is disabled/);
    assert.match(output, /Posting to the parent is disabled/);
    assertNoPageErrors(pageErrors);
  });

  await test('AI assist degrades gracefully when the backend has no model configured', async ({ context, page, pageErrors }) => {
    await gotoStory(page);
    await page.click('#view-sandbox');
    await page.waitForSelector('.sandbox-catalog-item[data-lesson-id="chapter1_framepool"]');
    await page.click('.sandbox-catalog-item[data-lesson-id="chapter1_framepool"]');
    await page.locator('#sandbox-panel .code-editor').waitFor({ state: 'visible' });
    await page.click('#sandbox-panel .ai-mode[data-ai-mode="explain"]');
    await page.waitForFunction(() =>
      /not configured|AI_NOT_CONFIGURED|Elias could not respond/.test(document.querySelector('#sandbox-panel .ai-body')?.textContent || '')
    , null, { timeout: 10000 });
    assert.match(await page.textContent('#sandbox-panel .lesson-status'), /Assist unavailable/);
    assertNoPageErrors(pageErrors);
  });

  await test('the Sandbox layout fits a phone viewport', async ({ context, page, pageErrors }) => {
    await gotoStory(page);
    await page.click('#view-sandbox');
    await page.waitForSelector('.sandbox-catalog-item[data-lesson-id="chapter1_framepool"]');
    await page.click('.sandbox-catalog-item[data-lesson-id="chapter1_framepool"]');
    const editor = page.locator('#sandbox-panel .code-editor');
    await editor.waitFor({ state: 'visible' });
    const overflow = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, inner: window.innerWidth }));
    assert.ok(overflow.scroll <= overflow.inner + 1, `no horizontal overflow on sandbox: ${JSON.stringify(overflow)}`);
    const box = await editor.boundingBox();
    assert.ok(box.width <= 390 + 1, `editor fits the 390px viewport: ${box.width}`);
    assertNoPageErrors(pageErrors);
  }, { viewport: { width: 390, height: 844 } });

  await browser.close();

  const failed = results.filter((result) => !result.ok);
  console.log(`\n${results.length - failed.length}/${results.length} UX E2E checks passed`);
  if (failed.length) process.exit(1);
})().catch((error) => {
  console.error('UX E2E FAILED TO START');
  console.error(error);
  process.exit(1);
});