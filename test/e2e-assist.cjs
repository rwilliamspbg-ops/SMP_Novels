'use strict';

/**
 * Successful AI-assist round trip.
 *
 * test/e2e.cjs and test/e2e-ux.cjs only exercise the *unconfigured* 503 path of
 * POST /api/sandbox/assist. This suite points the backend at the deterministic
 * fake OpenAI-compatible provider (test/fake-openai.cjs) and drives the real UI:
 * register -> Sandbox -> lesson -> Ask AI -> Explain/Fix -> response rendered.
 *
 * Skips with exit code 0 when SANDBOX_AI_BASE_URL is not set, so a local run
 * against an unconfigured server stays green. Any assertion failure exits 1.
 */

const { chromium } = require('playwright');
const assert = require('node:assert');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

// require() does not start the listener (guarded by require.main in that file);
// it only borrows the marker the provider puts in every reply.
const { MARKER } = require('./fake-openai.cjs');

const BASE = process.env.BASE_URL || 'http://localhost:3001';
const AI_BASE_URL = (process.env.SANDBOX_AI_BASE_URL || '').trim();
const RESULTS_DIR = path.resolve(
  process.env.E2E_RESULTS_DIR || path.join(__dirname, '..', 'test-results')
);
const RUN_ID = process.env.E2E_RUN_ID
  || `assist-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
const STARTED_AT = new Date().toISOString();
const LESSON_ID = 'ring_buffer';
// The fake provider answers instantly; the timeout only has to cover a cold
// server plus the request round trip, so it stays generous on purpose.
const ASSIST_TIMEOUT_MS = 60000;

const pageErrors = [];
const consoleErrors = [];
const unexpected401s = [];
const steps = [];
let stepIndex = 0;

function step(name) {
  stepIndex += 1;
  steps.push(`${stepIndex}. ${name}`);
  console.log(`[assist-e2e ${stepIndex}] ${name}`);
}

function writeJson(name, payload) {
  fs.mkdirSync(RESULTS_DIR, { recursive: true });
  fs.writeFileSync(path.join(RESULTS_DIR, name), `${JSON.stringify(payload, null, 2)}\n`);
}

async function captureFailure(error, page) {
  const failure = {
    runId: RUN_ID,
    baseUrl: BASE,
    aiBaseUrl: AI_BASE_URL,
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
    writeJson('e2e-assist-failure.json', failure);
  } catch (writeError) {
    console.error(`Could not write assist E2E failure report: ${writeError.message}`);
  }

  if (page && !page.isClosed()) {
    try {
      await page.screenshot({
        path: path.join(RESULTS_DIR, 'e2e-assist-failure.png'),
        fullPage: true
      });
    } catch (screenshotError) {
      console.error(`Could not capture assist E2E screenshot: ${screenshotError.message}`);
    }
  }
}

/**
 * Register through the same DOM flow as test/e2e.cjs (#toggle-mode / #username /
 * #password / #auth-submit) so no selector is invented here.
 */
async function registerAndEnter(page) {
  await page.goto(`${BASE}/?e2e=${encodeURIComponent(RUN_ID)}`, {
    waitUntil: 'networkidle',
    timeout: 30000
  });
  await page.waitForSelector('#username', { timeout: 10000 });

  const username = `ai_${crypto.randomBytes(6).toString('hex')}`;
  await page.click('#toggle-mode');
  await page.fill('#username', username);
  await page.fill('#password', 'password123');
  await page.click('#auth-submit');

  await page.waitForFunction(() => {
    const story = document.getElementById('story-text');
    return story && story.textContent.trim().length > 0 && document.getElementById('auth-panel').hidden;
  }, null, { timeout: 15000 });

  return username;
}

async function openLesson(page) {
  await page.click('#view-sandbox');
  await page.waitForSelector(`.sandbox-catalog-item[data-lesson-id="${LESSON_ID}"]`, { timeout: 20000 });
  await page.click(`.sandbox-catalog-item[data-lesson-id="${LESSON_ID}"]`);
  await page.waitForSelector('#sandbox-panel .ai-panel', { state: 'visible', timeout: 15000 });
  await page.waitForFunction(() => {
    const body = document.querySelector('#sandbox-panel .ai-body');
    return Boolean(body && body.dataset.state !== 'loading');
  }, null, { timeout: 10000 });
}

/**
 * Observes every ai-body mutation so neither the loading state nor the arrival
 * of a reply can be missed: the fake provider answers in a few milliseconds, so
 * polling from the driver would race. Records { state, text, editorDisabled }
 * snapshots plus one reply per loading -> ready transition.
 */
async function watchAi(page) {
  await page.evaluate(() => {
    if (window.__aiObserver) window.__aiObserver.disconnect();
    window.__aiLog = [];
    window.__aiReplies = [];
    let lastKey = null;
    let lastState = '';
    const record = () => {
      const body = document.querySelector('#sandbox-panel .ai-body');
      const state = body?.dataset.state || '';
      const text = (body?.textContent || '').trim();
      const editorDisabled = Boolean(document.querySelector('#sandbox-panel .code-editor')?.disabled);
      const key = `${state}|${editorDisabled}|${text}`;
      if (key === lastKey) return;
      lastKey = key;
      window.__aiLog.push({ state, text, editorDisabled });
      if (state === 'ready' && lastState !== 'ready') window.__aiReplies.push(text);
      lastState = state;
    };
    window.__aiObserver = new MutationObserver(record);
    const panel = document.getElementById('sandbox-panel');
    if (panel) {
      window.__aiObserver.observe(panel, {
        subtree: true,
        childList: true,
        characterData: true,
        attributes: true,
        attributeFilter: ['data-state']
      });
    }
  });
}

async function aiLog(page) {
  return page.evaluate(() => window.__aiLog || []);
}

/** Clicks a mode control and waits for the *next* completed reply. */
async function askMode(page, mode) {
  const previous = await page.evaluate(() => (window.__aiReplies || []).length);
  await page.click(`#sandbox-panel [data-ai-mode="${mode}"]`);
  await page.waitForFunction(
    (expected) => (window.__aiReplies || []).length > expected,
    previous,
    { timeout: ASSIST_TIMEOUT_MS }
  );
  const text = await page.evaluate(() => window.__aiReplies[window.__aiReplies.length - 1]);
  assert.ok(text && text.trim().length > 0, `${mode}: expected a non-empty assistant response`);
  return text.trim();
}

async function main() {
  if (!AI_BASE_URL) {
    console.log('ASSIST E2E SKIPPED: SANDBOX_AI_BASE_URL is not set.');
    console.log('Set SANDBOX_AI_BASE_URL (and start test/fake-openai.cjs) to run the assist round trip.');
    return;
  }

  console.log(`ai_base_url=${AI_BASE_URL} marker=${MARKER}`);
  fs.mkdirSync(RESULTS_DIR, { recursive: true });

  const browser = await chromium.launch({
    headless: true,
    ...(process.env.CHROMIUM_EXE ? { executablePath: process.env.CHROMIUM_EXE } : {})
  });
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
    step('register a fresh reader and enter the app');
    const username = await registerAndEnter(page);

    step('assert POST /api/sandbox/assist returns a reply for the session');
    const apiResponse = await page.request.post(`${BASE}/api/sandbox/assist`, {
      data: { mode: 'explain', lessonId: LESSON_ID, userCode: 'function solution() {}' }
    });
    assert.equal(
      apiResponse.status(),
      200,
      `assist endpoint should succeed, got ${apiResponse.status()}: ${(await apiResponse.text()).slice(0, 300)}`
    );
    const apiBody = await apiResponse.json();
    assert.ok(
      typeof apiBody.content === 'string' && apiBody.content.includes(MARKER),
      'the endpoint response should carry the provider marker'
    );

    step('open the Sandbox and a lesson with an AI panel');
    await openLesson(page);
    const lessonTitle = (await page.textContent('#sandbox-panel .lesson-title')) || '';
    assert.ok(lessonTitle.trim().length > 0, 'lesson console should render a title');

    step('open the assistant and request an explanation');
    await watchAi(page);
    await page.click('#sandbox-panel .lesson-ai-open');
    assert.equal(
      await page.locator('#sandbox-panel .ai-mode[data-ai-mode="explain"]').isVisible(),
      true,
      'the explain control should be visible once Ask AI opens the panel'
    );
    const explainText = await askMode(page, 'explain');

    step('assert the loading state was rendered before the response');
    const log = await aiLog(page);
    const loadingFrames = log.filter((entry) => entry.state === 'loading');
    assert.ok(
      loadingFrames.length > 0,
      `assistant should render a loading state, saw states: ${[...new Set(log.map((entry) => entry.state))].join(',')}`
    );
    assert.ok(
      loadingFrames.some((entry) => entry.editorDisabled === true),
      'the practice editor should be locked while the assistant is working'
    );
    assert.equal(
      log[log.length - 1].state,
      'ready',
      `assistant should settle on ready, saw: ${log[log.length - 1].state}`
    );

    step('assert the response came from the configured provider');
    assert.ok(
      explainText.includes(MARKER),
      `assistant response should carry the fake provider marker ${MARKER}; got: ${explainText.slice(0, 300)}`
    );
    assert.match(
      await page.textContent('#sandbox-panel .lesson-status'),
      /Elias responded/,
      'status should confirm the reply'
    );

    step('request a fix and assert the suggested-code affordance');
    const fixText = await askMode(page, 'fix');
    assert.ok(fixText.includes(MARKER), 'fix response should come from the fake provider');
    const useButton = page.locator('#sandbox-panel .ai-use');
    await useButton.waitFor({ state: 'visible', timeout: ASSIST_TIMEOUT_MS });
    assert.match(
      (await useButton.textContent()) || '',
      /Use suggested code/,
      'the suggested-code affordance should be labelled'
    );

    step('apply the suggested code');
    await useButton.click();
    const editorValue = await page.locator('#sandbox-panel .code-editor').inputValue();
    assert.ok(editorValue.includes(MARKER), 'the editor should receive the fenced suggestion');
    assert.match(editorValue, /function solution\(/, 'the suggestion should be the fenced implementation');

    step('verify no unhandled page errors, console errors, or unexpected 401s');
    assert.deepEqual(pageErrors, [], 'page should not emit unhandled errors');
    assert.deepEqual(consoleErrors, [], 'console should not report errors');
    assert.deepEqual(unexpected401s, [], 'no unexpected 401 responses');

    const finishedAt = new Date().toISOString();
    writeJson('e2e-assist-report.json', {
      runId: RUN_ID,
      baseUrl: BASE,
      aiBaseUrl: AI_BASE_URL,
      marker: MARKER,
      status: 'passed',
      startedAt: STARTED_AT,
      finishedAt,
      durationMs: new Date(finishedAt).getTime() - new Date(STARTED_AT).getTime(),
      username,
      lessonId: LESSON_ID,
      assistApiChars: apiBody.content.length,
      aiStates: [...new Set(log.map((entry) => entry.state))],
      aiLogFrames: log.length,
      explainChars: explainText.length,
      fixChars: fixText.length,
      pageErrors,
      consoleErrors,
      unexpected401s,
      steps
    });

    console.log('ASSIST E2E OK');
    console.log(`run_id=${RUN_ID}`);
    console.log(`username=${username}`);
    console.log(`ai_states=${[...new Set(log.map((entry) => entry.state))].join(',')}`);
    console.log(`ai_log_frames=${log.length}`);
    console.log(`explain_chars=${explainText.length} fix_chars=${fixText.length}`);
    console.log('page_errors=0 console_errors=0 unexpected_401s=0');
  } catch (error) {
    await captureFailure(error, page);
    console.error('ASSIST E2E FAILED');
    console.error(error && error.stack ? error.stack : error);
    process.exitCode = 1;
  } finally {
    // Keep the trace only when the run failed; a passing run stays clean.
    if (process.exitCode === 1) {
      try {
        await context.tracing.stop({ path: path.join(RESULTS_DIR, 'trace.zip') });
      } catch (traceError) {
        console.error(`Could not stop assist E2E trace: ${traceError.message}`);
      }
    }
    await browser.close().catch(() => {});
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error('ASSIST E2E FAILED before the browser run could complete');
    console.error(error);
    process.exitCode = 1;
  });
}

// Exported so the DOM-level helpers can be exercised against a static harness
// without a database (see the local verification notes), and so a future suite
// can reuse the same observation logic instead of re-inventing it.
module.exports = { aiLog, askMode, main, openLesson, registerAndEnter, watchAi };
