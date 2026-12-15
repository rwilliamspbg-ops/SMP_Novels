import {writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {join} from 'node:path';

import {startServer} from './serve.mjs';
import {lesson} from '../src/lesson.js';

const require = createRequire(import.meta.url);

function loadPlaywright() {
  try {
    return require('playwright');
  } catch {
    // The repo root has Playwright installed as a dev dependency; the spike
    // intentionally does not duplicate that ~MB package.
    return require('/home/ryan/SMP_Novels/node_modules/playwright');
  }
}

const {chromium} = loadPlaywright();

const correctSolution = `function solution(readings) {
  if (readings.length === 0) return { median: null, outliers: [] };
  const sorted = [...readings].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  const median = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  return { median, outliers: readings.filter((r) => Math.abs(r - median) > 2 * median) };
}`;

const buggySolution = `function solution(readings) {
  if (readings.length === 0) return { median: null, outliers: [] };
  const sorted = [...readings].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  const median = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  return { median, outliers: [] };
}`;

const runtimeError = `function solution(readings) {
  return readings.map((r) => r * 2)
}
const boom = notDefined`;

const syntaxError = `function solution(readings) {
const = 3;
  return readings;
}`;

const results = [];
const pageErrors = [];
const consoleErrors = [];

function record(name, ok, detail = '') {
  results.push({name, ok: Boolean(ok), detail});
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
}

async function typeCode(page, code) {
  await page.locator('[data-editor-host] .cm-content').click();
  await page.keyboard.press('ControlOrMeta+a');
  const lines = code.split('\n');
  for (let index = 0; index < lines.length; index += 1) {
    if (lines[index]) await page.keyboard.type(lines[index]);
    if (index < lines.length - 1) await page.keyboard.press('Enter');
  }
  await page.waitForTimeout(200);
}

async function getCurrentDoc(page) {
  return page.evaluate(() => document.querySelector('[data-editor-spike]').__spike.getDoc());
}

async function waitForStatus(page, needle, timeout = 15000) {
  await page.waitForFunction(
    (needle) => {
      const el = document.querySelector('[data-status]');
      return el && el.textContent.includes(needle);
    },
    needle,
    {timeout}
  );
}

async function waitForErrorCard(page, timeout = 15000) {
  await page.waitForFunction(() => Boolean(document.querySelector('.error-card')), null, {timeout});
}

async function readErrorCard(page) {
  return page.evaluate(() => {
    const card = document.querySelector('.error-card');
    if (!card) return null;
    return {
      line: card.dataset.line ? Number(card.dataset.line) : null,
      column: card.dataset.column ? Number(card.dataset.column) : null,
      mapped: card.dataset.mapped ?? null,
      text: card.innerText
    };
  });
}

async function testFeatures(page) {
  const info = await page.evaluate(() => {
    const root = document.querySelector('[data-editor-spike]');
    const nums = document.querySelectorAll('[data-editor-host] .cm-lineNumbers .cm-gutterElement').length;
    const active = document.querySelectorAll('.cm-activeLine').length;
    const ref = document.querySelector('[data-ref-host]').innerText;
    const api = Boolean(root.__spike);
    return {nums, active, refHasReference: ref.includes('Reference: same contract'), api};
  });

  record('line numbers rendered', info.nums > 3, `${info.nums} line-number rows`);
  record('active line highlighted', info.active > 0, `${info.active} .cm-activeLine element(s)`);
  record('read-only reference pane loaded', info.refHasReference);
  record('QA/integration API mounted', info.api);

  // Autocomplete: type a prefix of a local variable and let typing activate
  // the completion menu; the menu must list the variable.
  await page.evaluate(() =>
    document.querySelector('[data-editor-spike]').__spike.setValue(
      'function f() {\n  const alpha = 1;\n  return '
    )
  );
  await page.waitForTimeout(300);
  await page.locator('[data-editor-host] .cm-content').click();
  await page.keyboard.press('End');
  await page.keyboard.type('al');
  await page.waitForTimeout(1200);
  const labels = await page
    .locator('[data-editor-host] .cm-tooltip-autocomplete .cm-completionLabel')
    .allInnerTexts();
  record('autocomplete menu lists a scoped variable', labels.includes('alpha'), labels.slice(0, 6).join(' | '));
  if (labels.length) await page.keyboard.press('Escape');

  // Bracket matching: with the cursor next to an opening bracket, both the
  // opening and closing bracket are marked.
  await page.evaluate(() => {
    const api = document.querySelector('[data-editor-spike]').__spike;
    api.setValue('const x = (1 + 2);');
    api.setCursor(11);
  });
  await page.waitForTimeout(300);
  const brackets = await page.locator('[data-editor-host] .cm-matchingBracket').allInnerTexts();
  record(
    'bracket matching marks the pair',
    brackets.includes('(') && brackets.includes(')'),
    brackets.join(', ')
  );

  // Lint: the editor parser must report a syntax diagnostic for bad code.
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('const = 3;');
  await page.waitForTimeout(400);
  const diagnostics = await page.evaluate(() =>
    document.querySelector('[data-editor-spike]').__spike.getDiagnostics()
  );
  record('syntax lint reports a diagnostic', diagnostics.length > 0, JSON.stringify(diagnostics.slice(0, 2)));
}

const browser = await chromium.launch();
const server = await startServer({root: new URL('..', import.meta.url).pathname, port: 0});
const context = await browser.newContext({viewport: {width: 1440, height: 900}});
const page = await context.newPage();

page.on('pageerror', (error) => pageErrors.push(String(error)));
page.on('console', (message) => {
  if (message.type() === 'error') consoleErrors.push(message.text());
});

try {
  await page.goto(`${server.url}/index.html`, {waitUntil: 'networkidle'});
  await page.waitForSelector('.cm-editor', {timeout: 15000});
  await page.waitForTimeout(500);

  await testFeatures(page);

  // 1. Correct solution: Run then Check.
  const correctWithProbe = `${correctSolution}\nconsole.log('probe ok');`;
  await typeCode(page, correctWithProbe);
  await page.click('[data-action-run]');
  await waitForStatus(page, 'Ran in');
  await page.waitForTimeout(300);
  const runState = await page.evaluate(() => ({
    error: Boolean(document.querySelector('.error-card')),
    console: document.querySelector('[data-console]').textContent.trim()
  }));
  record('Run executes without an error card', !runState.error);
  record('Run captures console output', runState.console.includes('probe ok'), JSON.stringify(runState.console.slice(0, 80)));

  await page.click('[data-action-check]');
  await waitForStatus(page, 'Passed 3/3');
  const passState = await page.evaluate(() => ({
    passes: document.querySelectorAll('.test.pass').length,
    fails: document.querySelectorAll('.test.fail').length,
    status: document.querySelector('[data-status]').textContent
  }));
  record('Check passes 3/3 with the correct solution', passState.passes === 3 && passState.fails === 0, passState.status);
  await page.screenshot({path: 'screenshots/desktop-editor.png'});

  // 2. Check failure: expected vs actual.
  await typeCode(page, buggySolution);
  await page.click('[data-action-check]');
  await waitForStatus(page, 'Check failed');
  const failState = await page.evaluate(() => {
    const item = document.querySelector('.test.fail');
    return {
      fails: document.querySelectorAll('.test.fail').length,
      text: item ? item.innerText : ''
    };
  });
  record(
    'Check fail reports one failing test',
    failState.fails === 1 && failState.text.includes('outliers flagged'),
    failState.text.replace(/\s+/g, ' ').slice(0, 160)
  );
  record(
    'Check fail shows expected and actual',
    failState.text.includes('expected:') && failState.text.includes('actual:')
  );

  // 3. Runtime error line/column, computed from the actual document.
  await typeCode(page, runtimeError);
  const docBefore = await getCurrentDoc(page);
  const targetLine = docBefore.split('\n').findIndex((line) => line.includes('notDefined')) + 1;
  const targetColumn = docBefore.split('\n')[targetLine - 1].indexOf('notDefined') + 1;

  await page.click('[data-action-run]');
  await waitForErrorCard(page);
  const card = await readErrorCard(page);
  record(
    'Runtime error maps to the exact editor line/column',
    card?.line === targetLine && card?.column === targetColumn,
    `card=${JSON.stringify({line: card?.line, column: card?.column})} expected=${targetLine}:${targetColumn}`
  );
  record(
    'Runtime error is not off by one',
    card?.line !== targetLine + 1 && card?.line !== targetLine - 1,
    `reported line ${card?.line}`
  );
  record(
    'Runtime error is marked as user code',
    card?.mapped === 'true'
  );
  await page.screenshot({path: 'screenshots/desktop-error.png'});

  // 4. Syntax error: the editor parser supplies the position.
  await typeCode(page, syntaxError);
  const syntaxDoc = await getCurrentDoc(page);
  const syntaxLine = syntaxDoc.split('\n').findIndex((line) => line.includes('const =')) + 1;

  await page.click('[data-action-run]');
  await page.waitForFunction(
    (needle) => {
      const card = document.querySelector('.error-card');
      return card && card.innerText.includes(needle);
    },
    'Unexpected token',
    {timeout: 15000}
  );
  const syntaxCard = await readErrorCard(page);
  record(
    'Syntax error line comes from the editor parser',
    syntaxCard?.line === syntaxLine,
    `card=${syntaxCard?.line} expected=${syntaxLine}`
  );

  // 4b. Hard timeout: an infinite loop must be terminated on the main thread
  // and the editor must recover for the next run.
  await typeCode(page, 'while (true) {}\n');
  await page.click('[data-action-run]');
  await waitForStatus(page, 'Timed out after 2.5s', 20000);
  const timeoutCard = await readErrorCard(page);
  record(
    'Hard 2.5s timeout terminates the worker',
    Boolean(timeoutCard) && /exceeded the 2.5s hard limit/.test(timeoutCard.text),
    timeoutCard?.text.replace(/\s+/g, ' ').slice(0, 120)
  );

  await typeCode(page, correctSolution);
  await page.click('[data-action-run]');
  await waitForStatus(page, 'Ran in');
  record('UI recovers and runs again after a timeout', true);

  // 5. Draft autosave and restore.
  await page.locator('[data-editor-host] .cm-content').click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('Enter');
  await page.keyboard.type('const draftProbe = 42;');
  await page.waitForTimeout(1200);
  const draftSaved = await page.evaluate(() =>
    Object.keys(localStorage).some((key) => key.startsWith('editor-spike:draft:'))
  );
  record('Draft autosaves to localStorage', draftSaved);

  await page.reload({waitUntil: 'networkidle'});
  await page.waitForSelector('.cm-editor', {timeout: 15000});
  await page.waitForTimeout(400);
  const restored = await page.evaluate(() => ({
    status: document.querySelector('[data-status]').textContent,
    draft: document.querySelector('[data-draft-status]').textContent,
    doc: document.querySelector('[data-editor-spike]').__spike.getDoc()
  }));
  record(
    'Draft restored after reload',
    restored.doc.includes('draftProbe') && restored.draft.includes('Draft restored'),
    `draft=${restored.draft} tail=${JSON.stringify(restored.doc.slice(-80))}`
  );

  // 6. Reset clears draft and restores the starter.
  await page.click('[data-action-reset]');
  await page.waitForTimeout(300);
  const afterReset = await page.evaluate(() => ({
    doc: document.querySelector('[data-editor-spike]').__spike.getDoc(),
    draftKeys: Object.keys(localStorage).filter((key) => key.startsWith('editor-spike:draft:')),
    status: document.querySelector('[data-draft-status]').textContent
  }));
  record('Reset restores the starter code', afterReset.doc === lesson.practiceStarter);
  record('Reset clears the saved draft', afterReset.draftKeys.length === 0, afterReset.status);

  // 7. Plain textarea fallback: real textarea, still runs, syncs back.
  await page.click('[data-action-fallback]');
  const fallbackState = await page.evaluate(() => ({
    textareaVisible: !document.querySelector('[data-fallback-host]').hidden,
    cmHidden: document.querySelector('[data-editor-host]').hidden,
    isTextarea: Boolean(document.querySelector('#fallback-text'))
  }));
  record('Fallback shows a real textarea and hides the editor', fallbackState.textareaVisible && fallbackState.cmHidden && fallbackState.isTextarea);

  await page.fill('#fallback-text', correctSolution);
  await page.click('[data-action-run]');
  await waitForStatus(page, 'Ran in');
  const fallbackRun = await page.evaluate(() => ({
    error: Boolean(document.querySelector('.error-card')),
    status: document.querySelector('[data-status]').textContent
  }));
  record('Fallback textarea executes correctly', !fallbackRun.error, fallbackRun.status);

  await page.click('[data-action-fallback]');
  const synced = await page.evaluate(() => ({
    doc: document.querySelector('[data-editor-spike]').__spike.getDoc(),
    cmVisible: !document.querySelector('[data-editor-host]').hidden
  }));
  record('Switching back syncs the textarea into CodeMirror', synced.doc === correctSolution && synced.cmVisible);

  // 8. Mobile layout.
  const mobile = await browser.newContext({viewport: {width: 360, height: 640}, isMobile: true, hasTouch: true});
  const mobilePage = await mobile.newPage();
  mobilePage.on('pageerror', (error) => pageErrors.push(`mobile: ${error}`));
  await mobilePage.goto(`${server.url}/index.html`, {waitUntil: 'networkidle'});
  await mobilePage.waitForSelector('.cm-editor', {timeout: 15000});
  await typeCode(mobilePage, correctSolution);
  await mobilePage.click('[data-action-check]');
  await waitForStatus(mobilePage, 'Passed 3/3');
  const mobileLayout = await mobilePage.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
    editorVisible: Boolean(document.querySelector('.cm-editor') && !document.querySelector('[data-editor-host]').hidden)
  }));
  record(
    'Mobile 360x640 has no horizontal overflow',
    mobileLayout.scrollWidth <= mobileLayout.innerWidth,
    `scrollWidth=${mobileLayout.scrollWidth} innerWidth=${mobileLayout.innerWidth}`
  );
  record('Mobile editor is visible and Check passes', mobileLayout.editorVisible);
  await mobilePage.screenshot({path: 'screenshots/mobile-360x640.png'});

  await context.close();
  await mobile.close();
} finally {
  await server.close();
  await browser.close();
}

const report = {
  generatedAt: new Date().toISOString(),
  passed: results.filter((result) => result.ok).length,
  failed: results.filter((result) => !result.ok).length,
  total: results.length,
  pageErrors,
  consoleErrors,
  results
};

await writeFile(join(new URL('..', import.meta.url).pathname, 'e2e-report.json'), `${JSON.stringify(report, null, 2)}\n`);

console.log('');
console.log(`${report.passed}/${report.total} checks passed`);
if (pageErrors.length) console.log('Page errors:', pageErrors);
if (consoleErrors.length) console.log('Console errors:', consoleErrors);

if (report.failed > 0 || pageErrors.length > 0 || consoleErrors.length > 0) {
  process.exitCode = 1;
}
