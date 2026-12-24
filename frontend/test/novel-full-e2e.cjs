'use strict';

/**
 * Playwright end-to-end check for the full 40/20 unified novel.
 *
 * Runs the real static server and the full manifest (64 entries, 55 chapters,
 * endings 4/5/14/20/21), then exercises:
 *   - ch1-5 through the bridge into the linear novel ch06-ch38/epilogue
 *   - the Simulation ch07-ch20/21 to endings 14, 20, and 21
 *   - the bridge handoffs to prototype endings 4 and 5
 *   - no console/page errors or failed content requests
 *
 * The harness is supplementary. No commits, pushes, or branch switches.
 */

const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');
const PORT = Number(process.env.NOVEL_FULL_E2E_PORT || 4182);
const BASE = `http://127.0.0.1:${PORT}`;
const { chromium } = require(path.join(ROOT, 'node_modules', 'playwright'));
const AXE_PATH = path.join(ROOT, 'node_modules', 'axe-core', 'axe.min.js');

const GOOD_POOL = `
function createPool(frameSize) {
  const free = [];
  const checkedOut = new Set();

  return {
    acquire() {
      if (free.length > 0) {
        const buffer = free.pop();
        checkedOut.add(buffer);
        return buffer;
      }
      const buffer = new Uint8Array(frameSize);
      checkedOut.add(buffer);
      return buffer;
    },
    release(buffer) {
      if (!buffer || buffer.length !== frameSize) return;
      if (!checkedOut.has(buffer)) return;
      checkedOut.delete(buffer);
      free.push(buffer);
    }
  };
}
`;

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
      if (response.ok) return await response.json();
    } catch {
      // Not listening yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Novel static server did not start:\\n${serverOutput}`);
}

function collect(page) {
  const state = { page, pageErrors: [], consoleErrors: [], responses: [] };
  page.on('pageerror', (error) => state.pageErrors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') state.consoleErrors.push(message.text());
  });
  page.on('response', (response) => {
    const url = response.url();
    if (url.includes('/content/') || url.includes('/novel/')) state.responses.push({ url, status: response.status() });
  });
  return state;
}

async function gotoNovel(page) {
  await page.goto(`${BASE}/novel/`, { waitUntil: 'domcontentloaded', timeout: 20000 });
  await page.waitForFunction(() => window.brassProtocolNovel?.content?.entries?.length > 0, null, { timeout: 20000 });
  await page.waitForSelector('#novel-title-view:not([hidden])', { timeout: 10000 });
}

async function waitPlay(page) {
  await page.waitForSelector('#novel-play-view:not([hidden])', { timeout: 10000 });
}

async function waitEntry(page, entryId) {
  await page.waitForFunction(
    (id) => window.brassProtocolNovel?.run?.currentEntry === id,
    entryId,
    { timeout: 10000 }
  );
}

async function begin(page) {
  await page.getByRole('button', { name: /Begin the full story|Continue saved run/ }).click();
  await waitPlay(page);
}

async function chooseId(page, choiceId, expectedEntry) {
  await page.evaluate((id) => window.brassProtocolNovel.choose(id), choiceId);
  await waitEntry(page, expectedEntry);
}

async function passFramePool(page) {
  await page.locator('.novel-code-editor').fill(GOOD_POOL);
  await page.getByRole('button', { name: 'Run diagnostic' }).click();
  await page.waitForFunction(
    () => window.brassProtocolNovel?.run?.codeBeats?.chapter1_framepool?.status === 'completed',
    null,
    { timeout: 10000 }
  );
  await page.waitForFunction(
    () => document.querySelector('.novel-code-status')?.dataset.state === 'complete',
    null,
    { timeout: 5000 }
  );
}

async function startFresh(page) {
  await page.evaluate(() => window.brassProtocolNovel.startNew());
  await waitEntry(page, 'prologue');
  await waitPlay(page);
}

async function openLedger(page) {
  await page.waitForSelector('#novel-ledger-view:not([hidden])', { timeout: 10000 });
}

async function assertNoErrors(collector, label) {
  assert.deepEqual(collector.pageErrors, [], `${label} page errors`);
  assert.deepEqual(collector.consoleErrors, [], `${label} console errors`);
  const failed = collector.responses.filter((response) => response.status >= 400);
  assert.deepEqual(failed, [], `${label} failed content requests`);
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

async function playToBridge(page) {
  await chooseId(page, 'enter-core', 'ch-01-open');
  await passFramePool(page);
  await chooseId(page, 'examine-terminal', 'ch-01-console');
  await chooseId(page, 'console-trace-null-sink', 'ch-03-alert');
  await chooseId(page, 'alert-trace-null-sink', 'ch-03-trace');
  await chooseId(page, 'trace-seal-sink', 'ch-03-bridge');
}

async function playNovelToEpilogue(page) {
  await chooseId(page, 'continue-novel-ch06', 'msch-06');
  let current = 'msch-06';
  for (let index = 0; index < 33; index += 1) {
    const entry = await page.evaluate((id) => window.brassProtocolNovel.content.entries.find((item) => item.id === id), current);
    assert.ok(entry, `missing manuscript entry ${current}`);
    assert.equal(entry.choices.length, 1, `${current} should have one continuation`);
    const choice = entry.choices[0];
    const next = choice.next || choice.targetId;
    console.log(`[e2e] novel step ${index}: ${current} --${choice.id}--> ${next}`);
    await chooseId(page, choice.id, next);
    current = next;
  }
  assert.equal(current, 'msepilogue');
  await assertNoAxe(page, 'epilogue');
  const text = await page.textContent('.novel-text');
  assert.match(text, /Hum Returns|hum/i);
  await chooseId(page, 'return-to-title', 'prologue');
}

async function playSimulationToEnding(page, sequence, expectedEnding) {
  await chooseId(page, 'enter-simulation-ch07', 'ch-07');
  for (const [choiceId, expected] of sequence) {
    await chooseId(page, choiceId, expected);
  }
  await openLedger(page);
  assert.equal(await page.evaluate(() => window.brassProtocolNovel.run.ending), String(expectedEnding));
  await assertNoAxe(page, `ledger ending ${expectedEnding}`);
  const title = await page.textContent('.novel-ledger-title');
  assert.match(title, new RegExp(`Ending ${expectedEnding}`));
}

const ENDING20_WEAVE_CASES = [
  {
    label: 'backlog, no vote',
    sequence: [
      ['ch-07-c0', 'ch-08'],
      ['ch-08-c2', 'ch-09'],
      ['ch-09-c1', 'ch-11'],
      ['ch-11-c2', 'ch-12'],
      ['ch-12-c0', 'ch-13'],
      ['ch-13-c1', 'ch-15'],
      ['ch-15-c0', 'ch-16'],
      ['ch-16-c1', 'ch-18'],
      ['ch-18-c1', 'ch-20']
    ],
    expectedWeave: ['You dropped the backlog and restarted the cycle'],
    forbiddenWeave: [
      'You signed the witness record',
      'You published the record to the living nodes',
      'You adopted the test vector as acceptance',
      'You rejected the test vector and sealed the mirror'
    ],
    voteOption: null
  },
  {
    label: 'sign + adopt',
    sequence: [
      ['ch-07-c0', 'ch-08'],
      ['ch-08-c2', 'ch-09'],
      ['ch-09-c0', 'ch-10'],
      ['ch-10-c0', 'ch-11'],
      ['ch-11-c0', 'ch-12'],
      ['ch-12-c0', 'ch-13'],
      ['ch-13-c1', 'ch-15'],
      ['ch-15-c0', 'ch-16'],
      ['ch-16-c0', 'ch-17'],
      ['ch-17-c0', 'ch-18'],
      ['ch-18-c0', 'ch-19'],
      ['ch-19-c0', 'ch-20']
    ],
    expectedWeave: [
      'You signed the witness record',
      'You adopted the test vector as acceptance'
    ],
    forbiddenWeave: [
      'You dropped the backlog and restarted the cycle',
      'You published the record to the living nodes',
      'You rejected the test vector and sealed the mirror'
    ],
    voteOption: 1,
    voteLabel: 'Adopt the test vector as acceptance'
  },
  {
    label: 'publish + seal',
    sequence: [
      ['ch-07-c0', 'ch-08'],
      ['ch-08-c2', 'ch-09'],
      ['ch-09-c0', 'ch-10'],
      ['ch-10-c1', 'ch-12'],
      ['ch-12-c0', 'ch-13'],
      ['ch-13-c1', 'ch-15'],
      ['ch-15-c0', 'ch-16'],
      ['ch-16-c0', 'ch-17'],
      ['ch-17-c1', 'ch-19'],
      ['ch-19-c1', 'ch-20']
    ],
    expectedWeave: [
      'You published the record to the living nodes',
      'You rejected the test vector and sealed the mirror'
    ],
    forbiddenWeave: [
      'You dropped the backlog and restarted the cycle',
      'You signed the witness record',
      'You adopted the test vector as acceptance'
    ],
    voteOption: 2,
    voteLabel: 'Reject the test vector and seal the mirror'
  },
  {
    label: 'backlog + seal',
    sequence: [
      ['ch-07-c0', 'ch-08'],
      ['ch-08-c2', 'ch-09'],
      ['ch-09-c0', 'ch-10'],
      ['ch-10-c1', 'ch-12'],
      ['ch-11-c0', 'ch-12'],
      ['ch-12-c0', 'ch-13'],
      ['ch-13-c1', 'ch-15'],
      ['ch-15-c0', 'ch-16'],
      ['ch-16-c1', 'ch-18'],
      ['ch-18-c1', 'ch-20']
    ],
    expectedWeave: [
      'You dropped the backlog and restarted the cycle',
      'You rejected the test vector and sealed the mirror'
    ],
    forbiddenWeave: [
      'You signed the witness record',
      'You published the record to the living nodes',
      'You adopted the test vector as acceptance'
    ],
    voteOption: 2,
    voteLabel: 'Reject the test vector and seal the mirror'
  },
  {
    label: 'sign, no vote',
    sequence: [
      ['ch-07-c0', 'ch-08'],
      ['ch-08-c2', 'ch-09'],
      ['ch-09-c1', 'ch-11'],
      ['ch-11-c0', 'ch-12'],
      ['ch-12-c0', 'ch-13'],
      ['ch-13-c1', 'ch-15'],
      ['ch-15-c0', 'ch-16'],
      ['ch-16-c0', 'ch-17'],
      ['ch-17-c0', 'ch-18'],
      ['ch-18-c0', 'ch-19'],
      ['ch-19-c0', 'ch-20']
    ],
    expectedWeave: ['You signed the witness record'],
    forbiddenWeave: [
      'You dropped the backlog and restarted the cycle',
      'You published the record to the living nodes',
      'You adopted the test vector as acceptance',
      'You rejected the test vector and sealed the mirror'
    ],
    voteOption: null
  }
];

const ENDING21_WEAVE_CASES = [
  {
    label: 'c2, no vote',
    sequence: [
      ['ch-07-c0', 'ch-08'],
      ['ch-08-c2', 'ch-09'],
      ['ch-09-c1', 'ch-11'],
      ['ch-11-c2', 'ch-12'],
      ['ch-12-c0', 'ch-13'],
      ['ch-13-c1', 'ch-15'],
      ['ch-15-c0', 'ch-16'],
      ['ch-16-c1', 'ch-18'],
      ['ch-18-c0', 'ch-19'],
      ['ch-19-c2', 'ch-21']
    ],
    expectedWeave: ['You followed the fracture to the fission point'],
    forbiddenWeave: [
      'You signed the witness record',
      'You published the record to the living nodes',
      'You accepted the first run\'s test vector',
      'You chose rejection over adoption'
    ],
    voteOption: null
  },
  {
    label: 'c2 + adopt',
    sequence: [
      ['ch-07-c0', 'ch-08'],
      ['ch-08-c2', 'ch-09'],
      ['ch-09-c0', 'ch-10'],
      ['ch-10-c0', 'ch-11'],
      ['ch-11-c0', 'ch-12'],
      ['ch-12-c0', 'ch-13'],
      ['ch-13-c1', 'ch-15'],
      ['ch-15-c0', 'ch-16'],
      ['ch-16-c0', 'ch-17'],
      ['ch-17-c0', 'ch-18'],
      ['ch-18-c0', 'ch-19'],
      ['ch-19-c2', 'ch-21']
    ],
    expectedWeave: [
      'You followed the fracture to the fission point',
      'You accepted the first run\'s test vector'
    ],
    forbiddenWeave: [
      'You signed the witness record',
      'You published the record to the living nodes',
      'You chose rejection over adoption'
    ],
    voteOption: 1,
    voteLabel: 'Adopt the test vector as acceptance'
  },
  {
    label: 'c2 + reject',
    sequence: [
      ['ch-07-c0', 'ch-08'],
      ['ch-08-c2', 'ch-09'],
      ['ch-09-c0', 'ch-10'],
      ['ch-10-c1', 'ch-12'],
      ['ch-12-c0', 'ch-13'],
      ['ch-13-c1', 'ch-15'],
      ['ch-15-c0', 'ch-16'],
      ['ch-16-c0', 'ch-17'],
      ['ch-17-c0', 'ch-18'],
      ['ch-18-c0', 'ch-19'],
      ['ch-19-c2', 'ch-21']
    ],
    expectedWeave: [
      'You followed the fracture to the fission point',
      'You chose rejection over adoption'
    ],
    forbiddenWeave: [
      'You signed the witness record',
      'You published the record to the living nodes',
      'You accepted the first run\'s test vector'
    ],
    voteOption: 2,
    voteLabel: 'Reject the test vector and seal the mirror'
  }
];

async function assertEnding20Weave(page, testCase) {
  const story = page.locator('.novel-ledger-story');
  const weave = story.locator('.novel-ledger-weave');
  const body = story.locator('p:not(.novel-ledger-weave)');

  await body.first().waitFor({ state: 'visible' });
  assert.equal(await page.evaluate(() => window.brassProtocolNovel.run.currentEntry), 'ch-20', `${testCase.label}: current entry`);
  assert.equal(await page.evaluate(() => window.brassProtocolNovel.run.ending), '20', `${testCase.label}: ending`);

  const weaveTexts = await weave.allTextContents();
  assert.equal(weaveTexts.length, testCase.expectedWeave.length, `${testCase.label}: expected ${testCase.expectedWeave.length} matching weave rule(s), found ${weaveTexts.length}`);

  for (const needle of testCase.expectedWeave) {
    assert.ok(weaveTexts.some((text) => text.includes(needle)), `${testCase.label}: missing matching weave rule ${JSON.stringify(needle)}`);
  }
  for (const needle of testCase.forbiddenWeave) {
    assert.ok(!weaveTexts.some((text) => text.includes(needle)), `${testCase.label}: non-applicable weave rule present: ${JSON.stringify(needle)}`);
  }

  // Every matching rule must precede the body's opening line in the ledger story.
  const storyText = await story.textContent();
  const bodyMarker = storyText.indexOf('The audit is boring');
  assert.ok(bodyMarker !== -1, `${testCase.label}: ch-20 body opening missing`);
  for (const needle of testCase.expectedWeave) {
    const at = storyText.indexOf(needle);
    assert.ok(at !== -1 && at < bodyMarker, `${testCase.label}: ${JSON.stringify(needle)} must precede 'The audit is boring'`);
  }

  // DOM order: the last weave node comes before the first body node.
  const layout = await page.evaluate(() => {
    const story = document.querySelector('.novel-ledger-story');
    return Array.from(story.children).map((node, index) => ({
      index,
      weave: node.classList.contains('novel-ledger-weave')
    }));
  });
  const lastWeave = Math.max(...layout.filter((node) => node.weave).map((node) => node.index));
  const firstBody = Math.min(...layout.filter((node) => !node.weave).map((node) => node.index));
  assert.ok(lastWeave < firstBody, `${testCase.label}: weave rules must precede the ledger body in DOM order`);

  // The ch-20 body remains intact (four paragraphs), including its third-person Echo report.
  const bodyTexts = await body.allTextContents();
  assert.equal(bodyTexts.length, 4, `${testCase.label}: expected the full four-paragraph ch-20 body`);
  assert.match(bodyTexts[0], /^The audit is boring, which is the point\./);
  assert.ok(bodyTexts.some((text) => text.includes('You walk the chain from genesis to the last entry')), `${testCase.label}: audit-walk paragraph missing`);
  assert.ok(bodyTexts.some((text) => text.includes('The Echo writes the report into the living log')), `${testCase.label}: third-person Echo report paragraph missing`);
  assert.ok(bodyTexts.some((text) => text.includes('The ledger will be there, with its gaps intact, waiting to be checked.')), `${testCase.label}: closing paragraph missing`);

  // The vote option must match the run state and the record panel.
  const votes = await page.evaluate(() => window.brassProtocolNovel.run.votes);
  const record = await page.locator('.novel-ledger-record').textContent();
  if (testCase.voteOption === null) {
    assert.deepEqual(votes, {}, `${testCase.label}: expected no vote`);
    assert.ok(!record.includes('G-2029-051'), `${testCase.label}: record unexpectedly shows a vote`);
  } else {
    assert.equal(votes['G-2029-051']?.option, testCase.voteOption, `${testCase.label}: vote option mismatch`);
    assert.ok(record.includes(`G-2029-051: ${testCase.voteLabel}`), `${testCase.label}: record does not show vote option ${testCase.voteOption}`);
  }
}

async function assertEnding21Weave(page, testCase) {
  const story = page.locator('.novel-ledger-story');
  const weave = story.locator('.novel-ledger-weave');
  const body = story.locator('p:not(.novel-ledger-weave)');

  await body.first().waitFor({ state: 'visible' });
  assert.equal(await page.evaluate(() => window.brassProtocolNovel.run.currentEntry), 'ch-21', `${testCase.label}: current entry`);
  assert.equal(await page.evaluate(() => window.brassProtocolNovel.run.ending), '21', `${testCase.label}: ending`);
  assert.match(await page.locator('.novel-ledger-title').textContent() ?? '', /Ending 21/, `${testCase.label}: ledger title`);

  const weaveTexts = await weave.allTextContents();
  assert.equal(weaveTexts.length, testCase.expectedWeave.length, `${testCase.label}: expected ${testCase.expectedWeave.length} matching weave rule(s), found ${weaveTexts.length}`);

  for (const needle of testCase.expectedWeave) {
    assert.ok(weaveTexts.some((text) => text.includes(needle)), `${testCase.label}: missing matching weave rule ${JSON.stringify(needle)}`);
  }
  for (const needle of testCase.forbiddenWeave) {
    assert.ok(!weaveTexts.some((text) => text.includes(needle)), `${testCase.label}: non-applicable weave rule present: ${JSON.stringify(needle)}`);
  }

  // Every matching rule must precede the body's opening line in the ledger story.
  const storyText = await story.textContent();
  const bodyMarker = 'OmniCorp released a quantum-mimic key';
  assert.ok(storyText.includes(bodyMarker), `${testCase.label}: ch-21 body opening missing`);
  for (const needle of testCase.expectedWeave) {
    const at = storyText.indexOf(needle);
    assert.ok(at !== -1 && at < storyText.indexOf(bodyMarker), `${testCase.label}: ${JSON.stringify(needle)} must precede the ch-21 body opening`);
  }

  // DOM order: the last weave node comes before the first body node.
  const layout = await page.evaluate(() => {
    const story = document.querySelector('.novel-ledger-story');
    return Array.from(story.children).map((node, index) => ({
      index,
      weave: node.classList.contains('novel-ledger-weave')
    }));
  });
  const lastWeave = Math.max(...layout.filter((node) => node.weave).map((node) => node.index));
  const firstBody = Math.min(...layout.filter((node) => !node.weave).map((node) => node.index));
  assert.ok(lastWeave < firstBody, `${testCase.label}: weave rules must precede the ledger body in DOM order`);

  // The full ch-21 manuscript remains intact: seven third-person paragraphs, including the
  // canonical msch-21 sentences. The interactive ch-21 body is four; the full
  // simulation renders the manuscript, while the weave lines are second-person.
  const bodyTexts = await body.allTextContents();
  assert.equal(bodyTexts.length, 7, `${testCase.label}: expected the full seven-paragraph msch-21 body`);
  assert.match(bodyTexts[0], /^OmniCorp released a quantum-mimic key/, `${testCase.label}: ch-21 opening missing`);
  assert.ok(bodyTexts.every((text) => !/\bYou\b/.test(text)), `${testCase.label}: ch-21 body must stay third-person`);
  assert.ok(bodyTexts.some((text) => text.includes('OmniCorp')), `${testCase.label}: OmniCorp paragraph missing`);
  assert.ok(bodyTexts.some((text) => text.includes('Quantum Fortress')), `${testCase.label}: Quantum Fortress paragraph missing`);
  assert.ok(bodyTexts.some((text) => /survival/i.test(text)), `${testCase.label}: survival paragraph missing`);
  assert.ok(bodyTexts.some((text) => text.includes("That's what survival means.")), `${testCase.label}: closing paragraph missing`);
  assert.ok(bodyTexts.some((text) => text.includes('Elias worked for forty-eight hours straight')), `${testCase.label}: repair paragraph missing`);

  // The vote option must match the run state and the record panel.
  const votes = await page.evaluate(() => window.brassProtocolNovel.run.votes);
  const record = await page.locator('.novel-ledger-record').textContent();
  if (testCase.voteOption === null) {
    assert.deepEqual(votes, {}, `${testCase.label}: expected no vote`);
    assert.ok(!record.includes('G-2029-051'), `${testCase.label}: record unexpectedly shows a vote`);
  } else {
    assert.equal(votes['G-2029-051']?.option, testCase.voteOption, `${testCase.label}: vote option mismatch`);
    assert.ok(record.includes(`G-2029-051: ${testCase.voteLabel}`), `${testCase.label}: record does not show vote option ${testCase.voteOption}`);
  }
}

async function main() {
  await waitForServer();
  const browser = await chromium.launch({
    ...(process.env.CHROMIUM_EXECUTABLE_PATH ? { executablePath: process.env.CHROMIUM_EXECUTABLE_PATH } : {})
  });

  try {
    // ---------------------------------------------------------------- novel path
    {
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const page = await context.newPage();
      const collector = collect(page);
      await gotoNovel(page);
      assert.equal(await page.evaluate(() => window.brassProtocolNovel.source), 'unified');
      assert.equal(await page.evaluate(() => window.brassProtocolNovel.content.entries.length), 64);
      assert.equal(await page.evaluate(() => window.brassProtocolNovel.content.chapters.length), 55);
      assert.deepEqual(Object.keys(await page.evaluate(() => window.brassProtocolNovel.content.endings)).sort(), ['14', '20', '21', '4', '5']);
      await assertNoAxe(page, 'full title');
      console.log('[e2e] full title ok (64 entries / 55 chapters / endings 4/5/14/20/21)');
      await begin(page);
      await assert.equal(await page.evaluate(() => window.brassProtocolNovel.run.currentEntry), 'prologue');
      await playToBridge(page);
      assert.equal(await page.evaluate(() => window.brassProtocolNovel.run.currentEntry), 'ch-03-bridge');
      console.log('[e2e] bridge ok with 5 handoffs');
      const bridgeChoices = await page.evaluate(() => window.brassProtocolNovel.content.entries.find((entry) => entry.id === 'ch-03-bridge').choices.map((choice) => choice.id));
      assert.deepEqual(bridgeChoices, [
        'continue-novel-ch06',
        'enter-simulation-ch07',
        'see-ending-4',
        'see-ending-5',
        'return-to-quorum'
      ]);
      await playNovelToEpilogue(page);
      assertNoErrors(collector, 'novel path');
      console.log('[e2e] full novel path ok: ch1-5 -> bridge -> ch06-38/epilogue -> title');
      await context.close();
    }

    // ---------------------------------------------------------------- ending 14
    {
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const page = await context.newPage();
      const collector = collect(page);
      await gotoNovel(page);
      await begin(page);
      await playToBridge(page);
      await playSimulationToEnding(page, [
        ['ch-07-c0', 'ch-08'],
        ['ch-08-c2', 'ch-09'],
        ['ch-09-c0', 'ch-10'],
        ['ch-10-c0', 'ch-11'],
        ['ch-11-c0', 'ch-12'],
        ['ch-12-c0', 'ch-13'],
        ['ch-13-c0', 'ch-14']
      ], 14);
      const ledgerStory = page.locator('.novel-ledger-story');
      await ledgerStory.waitFor({ state: 'visible' });
      assert.match(await ledgerStory.textContent() ?? '', /You had read the frame against the quorum/i);
      assert.match(await page.locator('.novel-ledger-title').textContent() ?? '', /The Consensus Reborn/);
      assert.equal(await page.evaluate(() => window.brassProtocolNovel.run.currentEntry), 'ch-14');
      const endingEntry = await page.evaluate(() => window.brassProtocolNovel.content.entries.find((entry) => entry.id === 'ch-14'));
      assert.ok(endingEntry);
      assert.equal(endingEntry.choices.length, 0);
      assertNoErrors(collector, 'ending 14');
      console.log('[e2e] full simulation ending 14 ok');
      await context.close();
    }

    // ---------------------------------------------------------------- ending 20
    for (const testCase of ENDING20_WEAVE_CASES) {
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const page = await context.newPage();
      const collector = collect(page);
      await gotoNovel(page);
      await begin(page);
      await playToBridge(page);
      await playSimulationToEnding(page, testCase.sequence, 20);
      await assertEnding20Weave(page, testCase);
      assertNoErrors(collector, `ending 20 ${testCase.label}`);
      console.log(`[e2e] full simulation ending 20 ok (${testCase.label}): ${testCase.expectedWeave.length} matching weave rule(s) before body`);
      await context.close();
    }

    // ---------------------------------------------------------------- ending 21
    for (const testCase of ENDING21_WEAVE_CASES) {
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const page = await context.newPage();
      const collector = collect(page);
      await gotoNovel(page);
      await begin(page);
      await playToBridge(page);
      await playSimulationToEnding(page, testCase.sequence, 21);
      await assertEnding21Weave(page, testCase);
      assertNoErrors(collector, `ending 21 ${testCase.label}`);
      console.log(`[e2e] full simulation ending 21 ok (${testCase.label}): ${testCase.expectedWeave.length} matching weave rule(s) before body`);
      await context.close();
    }

    // ---------------------------------------------------------------- prototype endings 4/5
    for (const [endingId, officeChoice, engineChoice] of [
      ['4', 'accept-efficiency', null],
      ['5', null, 'accept-cost']
    ]) {
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const page = await context.newPage();
      const collector = collect(page);
      await gotoNovel(page);
      await begin(page);
      await playToBridge(page);
      if (endingId === '4') {
        await chooseId(page, 'see-ending-4', 'ch-04-office');
        await chooseId(page, officeChoice, 'ch-04-ledger');
      } else {
        await chooseId(page, 'see-ending-5', 'ch-05-engine');
        await chooseId(page, engineChoice, 'ch-05-ledger');
      }
      await openLedger(page);
      assert.equal(await page.evaluate(() => window.brassProtocolNovel.run.ending), endingId);
      assertNoErrors(collector, `ending ${endingId}`);
      console.log(`[e2e] full bridge ending ${endingId} ok`);
      await context.close();
    }

    console.log('FULL E2E OK: 64 entries / 55 chapters, novel ch06-38/epilogue, simulation endings 14/20/21 (5 ending-20 weave cases + 3 ending-21 weave cases), prototype endings 4/5, axe clean, no errors');
  } catch (error) {
    console.error('FULL E2E FAIL', error);
    process.exit(1);
  } finally {
    server.kill();
    process.exit(process.exitCode || 0);
  }
}

main();