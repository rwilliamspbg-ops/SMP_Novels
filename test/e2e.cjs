const { chromium } = require('playwright');
const assert = require('node:assert');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const BASE = process.env.BASE_URL || 'http://localhost:3001';
const RESULTS_DIR = path.resolve(
  process.env.E2E_RESULTS_DIR || path.join(__dirname, '..', 'test-results')
);
const RUN_ID = process.env.E2E_RUN_ID
  || `local-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
const STARTED_AT = new Date().toISOString();

const pageErrors = [];
const consoleErrors = [];
const unexpected401s = [];
const steps = [];
let stepIndex = 0;

function step(name) {
  stepIndex += 1;
  steps.push(`${stepIndex}. ${name}`);
  console.log(`[e2e ${stepIndex}] ${name}`);
}

function writeJson(name, payload) {
  fs.mkdirSync(RESULTS_DIR, { recursive: true });
  fs.writeFileSync(path.join(RESULTS_DIR, name), `${JSON.stringify(payload, null, 2)}\n`);
}

async function captureFailure(error, page) {
  const failure = {
    runId: RUN_ID,
    baseUrl: BASE,
    startedAt: STARTED_AT,
    finishedAt: new Date().toISOString(),
    status: 'failed',
    error: {
      name: error && error.name,
      message: error && error.message,
      stack: error && error.stack
    },
    url: page && !page.isClosed() ? page.url() : undefined,
    pageErrors,
    consoleErrors,
    unexpected401s,
    steps
  };

  try {
    writeJson('e2e-failure.json', failure);
  } catch (writeError) {
    console.error(`Could not write E2E failure report: ${writeError.message}`);
  }

  if (page && !page.isClosed()) {
    try {
      await page.screenshot({
        path: path.join(RESULTS_DIR, 'e2e-failure.png'),
        fullPage: true
      });
    } catch (screenshotError) {
      console.error(`Could not capture E2E failure screenshot: ${screenshotError.message}`);
    }
  }
}

async function main() {
  fs.mkdirSync(RESULTS_DIR, { recursive: true });
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_EXE ? { executablePath: process.env.CHROMIUM_EXE } : {}) });
  const context = await browser.newContext();
  const page = await context.newPage();

  await context.tracing.start({ screenshots: true, snapshots: true, sources: true });
  page.setDefaultTimeout(15000);
  page.setDefaultNavigationTimeout(30000);

  page.on('pageerror', (error) => pageErrors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    // The anonymous /auth/me probe is expected to return 401; the app shows the login form.
    if (message.type() === 'error' && !message.text().includes('status of 401 (Unauthorized)')) {
      consoleErrors.push(`console: ${message.text()}`);
    }
  });
  page.on('response', (response) => {
    let pathname = '';
    try {
      pathname = new URL(response.url()).pathname;
    } catch {
      pathname = response.url();
    }
    if (response.status() === 401 && pathname !== '/auth/me') {
      unexpected401s.push(`${response.status()} ${response.url()}`);
    }
  });

  try {
    step('open app and sign in');
    await page.goto(`${BASE}/?e2e=${encodeURIComponent(RUN_ID)}`, {
      waitUntil: 'networkidle',
      timeout: 30000
    });
    await page.waitForSelector('#username', { timeout: 10000 });

    const username = `e2e_${crypto.randomBytes(6).toString('hex')}`;
    await page.click('#toggle-mode');
    await page.fill('#username', username);
    await page.fill('#password', 'password123');
    await page.click('#auth-submit');

    await page.waitForFunction(() => {
      const story = document.getElementById('story-text');
      return story && story.textContent.trim().length > 0 && document.getElementById('auth-panel').hidden;
    }, null, { timeout: 10000 });

    step('verify chapter 1');
    assert.equal(await page.textContent('#metric-chapter'), '1', 'should start at chapter 1');
    assert.match(await page.textContent('#story-text'), /Aegis Core|FramePool/i, 'chapter 1 text');

    step('verify chapter 2 and governance vote panel');
    await page.click('.choice');
    await page.waitForFunction(() => document.getElementById('metric-chapter')?.textContent === '2', null, { timeout: 10000 });
    assert.match(await page.textContent('#story-text'), /Byzantine|consensus/i, 'chapter 2 text');
    assert.ok(await page.$('#interactive-zone .vote-panel'), 'governance vote panel should render');

    step('verify chapter 4 terminal state');
    await page.click('.choice');
    await page.waitForFunction(() => document.getElementById('metric-chapter')?.textContent === '4', null, { timeout: 10000 });
    assert.match(await page.textContent('#story-text'), /Protocol|stabiliz|central/i, 'chapter 4 text');
    assert.match(await page.textContent('#status'), /Run complete/, 'terminal status');

    step('verify progress survives reload');
    const chapterAfterReload = (await page.textContent('#metric-chapter')).trim();
    assert.equal(chapterAfterReload, '4', 'should be on chapter 4 before reload');
    const storyCharsAfterReload = (await page.textContent('#story-text')).trim().length;
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForFunction(() => document.getElementById('metric-chapter')?.textContent === '4', null, { timeout: 10000 });
    assert.equal(await page.textContent('#metric-chapter'), '4', 'progress should survive reload');
    assert.ok((await page.textContent('#story-text')).length > 0, 'chapter 4 should render after reload');

    step('verify PDF and anonymous admin rejection');
    const pdf = await page.request.get(`${BASE}/novel.pdf`);
    assert.equal(pdf.status(), 200, 'PDF should be served');
    assert.match(pdf.headers()['content-type'] || '', /application\/pdf/, 'PDF content type');

    const anonymousContext = await browser.newContext();
    try {
      const anonymousAdmin = await anonymousContext.request.get(`${BASE}/admin/chapters`);
      assert.equal(anonymousAdmin.status(), 401, 'admin should require a session');
    } finally {
      await anonymousContext.close();
    }

    step('verify manuscript reader');
    await page.click('#view-manuscript');
    await page.waitForFunction(() => document.querySelectorAll('#manuscript-select option').length === 40, null, { timeout: 10000 });
    // The manifest is metadata only; the first body is fetched separately.
    await page.waitForFunction(() => (document.getElementById('manuscript-text')?.textContent || '').length > 100, null, { timeout: 10000 });
    assert.ok((await page.textContent('#manuscript-text')).length > 100, 'manuscript chapter text');
    assert.match(await page.textContent('#manuscript-meta'), /The Hum|page/i, 'manuscript meta');

    step('verify manuscript manifest/body split and normalization');
    const manuscriptIndex = await page.request.get(`${BASE}/api/manuscript`);
    assert.equal(manuscriptIndex.status(), 200, 'manuscript index should succeed');
    const indexBody = await manuscriptIndex.json();
    assert.equal(indexBody.entryCount, 40, 'manifest should list 40 entries');
    assert.equal(indexBody.chapters.some((chapter) => typeof chapter.text === 'string'), false, 'manifest must not embed bodies');
    const manifestEntry = indexBody.chapters.find((chapter) => chapter.id === 1);
    assert.ok(manifestEntry, 'manifest should include chapter 1');
    assert.equal(manifestEntry.words > 0, true, 'manifest should include a normalized word count');
    assert.match(manifestEntry.sha256, /^[0-9a-f]{64}$/, 'manifest should include a sha256');

    const manuscriptChapter = await page.request.get(`${BASE}/api/manuscript/1`);
    assert.equal(manuscriptChapter.status(), 200, 'manuscript body should succeed');
    const chapterBody = await manuscriptChapter.json();
    assert.ok(chapterBody.text.length > 100, 'manuscript body should include text');
    assert.equal(chapterBody.sha256, manifestEntry.sha256, 'body hash should match the manifest');
    assert.ok(!chapterBody.text.includes('soles of\nyour shoes'), 'hard wraps should be joined');

    const narrativeManifest = await page.request.get(`${BASE}/api/narrative/manifest`);
    assert.equal(narrativeManifest.status(), 200, 'narrative manifest should succeed');
    const narrative = await narrativeManifest.json();
    assert.equal(narrative.source, 'expanded', 'the default server should use the expanded graph');
        assert.equal(narrative.chapterCount, 21);
        assert.equal(narrative.choiceCount, 35);
        assert.deepEqual([...narrative.expansion.terminals].sort((a, b) => a - b), [4, 5, 14, 20, 21]);

    step('verify training, generation, and restart');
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

    step('verify no unhandled page errors');
    assert.deepEqual(pageErrors, [], 'page should not emit unhandled errors');
    assert.deepEqual(consoleErrors, [], 'console should not report errors');
    assert.deepEqual(unexpected401s, [], 'no unexpected 401 responses');

    const finishedAt = new Date().toISOString();
    writeJson('e2e-report.json', {
      runId: RUN_ID,
      baseUrl: BASE,
      status: 'passed',
      startedAt: STARTED_AT,
      finishedAt,
      durationMs: new Date(finishedAt).getTime() - new Date(STARTED_AT).getTime(),
      chapterAfterReload,
      storyCharsAfterReload,
      pageErrors,
      consoleErrors,
      unexpected401s,
      steps
    });

    console.log('E2E OK');
    console.log(`run_id=${RUN_ID}`);
    console.log(`username=${username}`);
    console.log(`chapter_after_reload=${chapterAfterReload}`);
    console.log(`story_chars_after_reload=${storyCharsAfterReload}`);
    console.log('page_errors=0 console_errors=0 unexpected_401s=0');
  } catch (error) {
    await captureFailure(error, page);
    console.error('E2E FAILED');
    console.error(error && error.stack ? error.stack : error);
    process.exitCode = 1;
  } finally {
    // Keep the trace only when the run failed; a passing local run stays clean.
    if (process.exitCode === 1) {
      try {
        await context.tracing.stop({ path: path.join(RESULTS_DIR, 'trace.zip') });
      } catch (traceError) {
        console.error(`Could not stop E2E trace: ${traceError.message}`);
      }
    }
    await browser.close().catch(() => {});
  }
}

main().catch((error) => {
  // Launcher-level failure (browser launch, results dir, etc.).
  console.error('E2E FAILED before the browser run could complete');
  console.error(error);
  process.exitCode = 1;
});
