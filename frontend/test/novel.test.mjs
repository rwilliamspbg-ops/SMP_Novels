import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';

import {
  loadNovelContent,
  normalizeUnifiedContent,
  normalizeVNContent
} from '../novel/src/novel/content-adapter.js';
import {
  SAVE_VERSION,
  advanceFromEntry,
  applyChoice,
  clearStorage,
  createRun,
  exportSummary,
  getEntry,
  importRun,
  loadFromStorage,
  recordCodeBeat,
  saveToStorage,
  summarizeRun,
  STORAGE_KEY
} from '../novel/src/novel/state.js';
import { checkFramePool } from '../novel/src/novel/terminal.js';
import {
  proceduralBackground,
  proceduralPortrait,
  resolveLegacyAsset,
  resolveNovelAsset,
  sha256Hex
} from '../novel/src/novel/art.js';

const ROOT = path.resolve(import.meta.dirname, '..', '..');

function memoryFetch(files) {
  return async (url) => {
    if (!Object.prototype.hasOwnProperty.call(files, url)) {
      return { ok: false, status: 404, json: async () => { throw new Error('not found'); } };
    }
    return { ok: true, status: 200, json: async () => files[url] };
  };
}

function realVNFiles({ includePrologue = true } = {}) {
  const manifest = JSON.parse(readFileSync(path.join(ROOT, 'content/visual-novel/manifest.json'), 'utf8'));
  const files = {
    '/content/visual-novel/manifest.json': manifest
  };

  for (const chapter of manifest.chapters) {
    const name = `ch-${String(chapter.number).padStart(2, '0')}.json`;
    files[`/content/visual-novel/scenes/${name}`] = JSON.parse(
      readFileSync(path.join(ROOT, 'content/visual-novel/scenes', name), 'utf8')
    );
  }

  if (includePrologue) {
    files['/content/walkthrough/manifest.json'] = JSON.parse(
      readFileSync(path.join(ROOT, 'content/walkthrough/manifest.json'), 'utf8')
    );
    files['/backend/src/content/manuscript/bodies/prologue.json'] = JSON.parse(
      readFileSync(path.join(ROOT, 'backend/src/content/manuscript/bodies/prologue.json'), 'utf8')
    );
  }

  return files;
}

function fullManifestFiles() {
  const manifest = JSON.parse(readFileSync(path.join(ROOT, 'content/unified/manifest.full.json'), 'utf8'));
  const files = { '/content/unified/manifest.full.json': manifest };
  for (const entry of manifest.entries) {
    const relative = entry.body.ref.replace(/^content\/unified\//, '');
    files[`/content/unified/${relative}`] = JSON.parse(readFileSync(path.join(ROOT, 'content/unified', relative), 'utf8'));
  }
  return files;
}

const goodPool = `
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

const syntheticContent = () => ({
  schemaVersion: 1,
  novelId: 'test-novel',
  title: 'Test Novel',
  source: 'unified',
  startEntry: 'a',
  entries: [
    {
      id: 'a',
      kind: 'chapter',
      number: 1,
      title: 'The Waking',
      sceneFamily: 'F1',
      text: 'First scene text.\n\nSecond paragraph.',
      art: { background: '/novel/assets/backgrounds/a.svg', portrait: null },
      choices: [{ id: 'go-b', text: 'Go to B', next: 'b', flags: ['flag-a'] }],
      journal: { entry: 'A journal entry.', clues: ['clue-a'], terms: ['term-a'], characters: ['Elias Vance'] },
      codeBeat: 'beat1',
      vote: null,
      ending: null
    },
    {
      id: 'b',
      kind: 'scene',
      number: 2,
      title: 'The Quorum',
      text: 'Second scene text.',
      art: { background: '/novel/assets/backgrounds/b.svg', portrait: null },
      choices: [{ id: 'vote', text: 'Vote yes', next: 'c', voteOption: 1, proposalId: 'G-1' }],
      vote: { proposalId: 'G-1', description: 'A vote.', options: [] },
      journal: { entry: 'B journal.', clues: [], terms: [], characters: [] },
      codeBeat: null,
      ending: null
    },
    {
      id: 'c',
      kind: 'ending',
      number: 3,
      title: 'The Ledger',
      text: 'Ledger text.',
      art: { background: '/novel/assets/backgrounds/c.svg', portrait: null },
      choices: [],
      journal: { entry: 'C journal.', clues: [], terms: [], characters: [] },
      codeBeat: null,
      vote: null,
      ending: '4'
    }
  ],
  chapters: [
    { number: 1, title: 'The Waking', ending: null, scenes: ['a'] },
    { number: 2, title: 'The Quorum', ending: null, scenes: ['b'] },
    { number: 3, title: 'The Ledger', ending: '4', scenes: ['c'] }
  ],
  endings: { '4': { entry: 'c', title: 'Ending 4' } },
  meta: { characters: [], codeBeats: [{ id: 'beat1', title: 'Beat' }], votes: [], prototype: false }
});

test('VN adapter maps all 14 pilot scenes, 27 choices, code beat, vote, and endings 4/5', async () => {
  const manifest = JSON.parse(readFileSync(path.join(ROOT, 'content/visual-novel/manifest.json'), 'utf8'));
  const result = await normalizeVNContent(manifest, {
    fetch: memoryFetch(realVNFiles())
  });

  assert.equal(result.content.source, 'visual-novel');
  assert.equal(result.content.entries.length, 15, '14 VN scenes plus the prologue cold open');
  assert.equal(result.content.entries.reduce((total, entry) => total + entry.choices.length, 0), 27);
  assert.equal(result.content.startEntry, 'prologue');
  assert.equal(result.content.entries.find((entry) => entry.id === 'prologue').continueTo, 'ch-01-open');
  assert.deepEqual(Object.keys(result.content.endings).sort(), ['4', '5']);
  assert.equal(result.content.entries.find((entry) => entry.id === 'ch-04-ledger').ending, '4');
  assert.equal(result.content.entries.find((entry) => entry.id === 'ch-05-ledger').ending, '5');
  assert.equal(result.content.entries.find((entry) => entry.id === 'ch-01-open').codeBeat, 'chapter1_framepool');
  assert.equal(result.content.entries.find((entry) => entry.id === 'ch-02-quorum').vote.proposalId, 'G-2029-047');
  assert.equal(result.content.entries.find((entry) => entry.id === 'ch-03-bridge').choices[0].link.href, '/');
  assert.equal(result.content.entries.find((entry) => entry.id === 'ch-03-bridge').choices[0].returnTo, 'ch-02-quorum');
  assert.equal(result.warnings.length, 0);
});

test('unified adapter resolves bodies, art, choices, links, and endings', async () => {
  const text = 'First scene text.\n\nSecond paragraph.';
  const hash = (value) => createHash('sha256').update(value).digest('hex');
  const manifest = {
    schemaVersion: 1,
    novelId: 'test-novel',
    title: 'Test Novel',
    startEntry: 'a',
    entries: [
      {
        id: 'a',
        kind: 'chapter',
        number: 1,
        title: 'The Waking',
        sceneFamily: 'F1',
        body: { ref: 'bodies/a.json', sha256: hash(text) },
        art: { background: 'backgrounds/a.svg', portrait: 'portraits/p.svg' },
        choices: [{ id: 'go-b', text: 'Go to B', next: 'b', flags: ['x'] }],
        journal: { entry: 'A journal entry.', clues: ['clue-a'], terms: ['term-a'], characters: ['Elias Vance'] },
        codeBeat: 'beat1'
      },
      {
        id: 'b',
        kind: 'scene',
        number: 2,
        title: 'The Quorum',
        body: { text: 'Second scene text.' },
        choices: [{ id: 'go-c', text: 'Open Simulation', next: { type: 'link', href: '/', label: 'Simulation Chapter 6' } }]
      },
      {
        id: 'c',
        kind: 'ending',
        number: 3,
        title: 'The Ledger',
        body: { ref: 'bodies/c.json', sha256: hash('Ledger text.') },
        ending: '4'
      }
    ],
    endings: { '4': { entry: 'c', title: 'Ending 4' } }
  };

  const files = {
    '/content/unified/manifest.json': manifest,
    '/content/unified/bodies/a.json': { text, sha256: hash(text) },
    '/content/unified/bodies/c.json': { text: 'Ledger text.', sha256: hash('Ledger text.') }
  };

  const result = await normalizeUnifiedContent(manifest, { fetch: memoryFetch(files) });
  assert.equal(result.content.entries.length, 3);
  assert.equal(result.content.startEntry, 'a');
  assert.equal(result.content.entries[0].art.background, '/novel/assets/backgrounds/a.svg');
  assert.equal(result.content.entries[0].art.portrait, '/novel/assets/portraits/p.svg');
  assert.equal(result.content.entries[0].choices[0].flags[0], 'x');
  assert.equal(result.content.entries[1].choices[0].link.href, '/');
  assert.equal(result.content.entries[2].ending, '4');
  assert.deepEqual(Object.keys(result.content.endings), ['4']);
  assert.equal(result.warnings.length, 0);
});

test('full manifest normalizes to 64 entries, 55 chapters, and endings 4/5/14/20/21', async () => {
  const manifest = JSON.parse(readFileSync(path.join(ROOT, 'content/unified/manifest.full.json'), 'utf8'));
  const result = await normalizeUnifiedContent(manifest, { fetch: memoryFetch(fullManifestFiles()) });

  assert.equal(result.content.entries.length, 64);
  assert.equal(result.content.chapters.length, 55);
  assert.deepEqual(Object.keys(result.content.endings).sort(), ['14', '20', '21', '4', '5']);

  const bridge = result.content.entries.find((entry) => entry.id === 'ch-03-bridge');
  assert.deepEqual(bridge.choices.map((choice) => choice.id), [
    'continue-novel-ch06',
    'enter-simulation-ch07',
    'see-ending-4',
    'see-ending-5',
    'return-to-quorum'
  ]);
  assert.equal(bridge.choices.some((choice) => choice.link), false);

  assert.equal(result.content.entries.find((entry) => entry.id === 'msch-06').choices[0].next, 'msch-07');
  assert.equal(result.content.entries.find((entry) => entry.id === 'msepilogue').choices[0].next, 'prologue');
  assert.equal(result.content.entries.find((entry) => entry.id === 'ch-14').ending, '14');
  assert.equal(result.content.entries.find((entry) => entry.id === 'ch-20').ending, '20');
  assert.equal(result.content.entries.find((entry) => entry.id === 'ch-10').vote.proposalId, 'G-2029-051');
  const ch21 = result.content.entries.find((entry) => entry.id === 'ch-21');
  assert.ok(ch21, 'ch-21 must exist in the normalized full manifest');
  assert.equal(ch21.ending, '21', 'ch-21 must declare ending 21');
  assert.equal(ch21.choices.length, 0, 'ch-21 must have zero outgoing choices');
  assert.equal(ch21.weave.length, 3, 'ch-21 must have exactly three weave rules');
  assert.equal(result.warnings.length, 0);
});

test('ending 14 pilot: exactly one incoming choice from ch-13 and no outgoing choices', () => {
  const manifest = JSON.parse(readFileSync(path.join(ROOT, 'content/unified/manifest.full.json'), 'utf8'));
  const entries = manifest.entries;

  const incoming = entries
    .flatMap((entry) => (entry.choices ?? []).map((choice) => ({ entryId: entry.id, choice })))
    .filter(({ choice }) => choice.next === 'ch-14');

  assert.equal(
    incoming.length,
    1,
    `expected exactly one incoming choice to ch-14, found ${incoming.length}: ${incoming.map(({ entryId, choice }) => `${entryId}:${choice.id}`).join(', ') || '(none)'}`
  );
  assert.deepEqual(
    incoming.map(({ entryId, choice }) => [entryId, choice.id, choice.next]),
    [['ch-13', 'ch-13-c0', 'ch-14']]
  );

  const ch14 = entries.find((entry) => entry.id === 'ch-14');
  assert.ok(ch14, 'ch-14 must exist in the manifest');
  assert.equal((ch14.choices ?? []).length, 0, 'ch-14 must have no outgoing choices');
});

test('ending 20 weave guard: three incoming choices, zero outgoing, and rules covering exactly those plus G-2029-051 options 1/2', () => {
  const manifest = JSON.parse(readFileSync(path.join(ROOT, 'content/unified/manifest.full.json'), 'utf8'));
  const entries = manifest.entries;

  const incoming = entries
    .flatMap((entry) => (entry.choices ?? []).map((choice) => ({ entryId: entry.id, choice })))
    .filter(({ choice }) => choice.next === 'ch-20');

  assert.deepEqual(
    incoming.map(({ entryId, choice }) => [entryId, choice.id, choice.next]).sort((a, b) => a[1].localeCompare(b[1])),
    [
      ['ch-18', 'ch-18-c1', 'ch-20'],
      ['ch-19', 'ch-19-c0', 'ch-20'],
      ['ch-19', 'ch-19-c1', 'ch-20']
    ],
    `expected exactly three incoming choices to ch-20, found ${incoming.map(({ entryId, choice }) => `${entryId}:${choice.id}`).join(', ') || '(none)'}`
  );

  const ch20 = entries.find((entry) => entry.id === 'ch-20');
  assert.ok(ch20, 'ch-20 must exist in the manifest');
  assert.equal(ch20.choices.length, 0, 'ch-20 must have no outgoing choices');

  const vote = manifest.votes.find((item) => item.proposalId === 'G-2029-051');
  assert.ok(vote, 'G-2029-051 must exist in the manifest');
  assert.deepEqual(
    vote.options.map((option) => option.voteOption).sort((a, b) => a - b),
    [1, 2],
    'G-2029-051 must define options 1 and 2'
  );

  const rules = ch20.weave ?? [];
  assert.equal(rules.length, 5, `ch-20 must have five weave rules, found ${rules.length}`);
  assert.equal(new Set(rules.map((rule) => rule.id)).size, rules.length, 'ch-20 weave rule ids must be unique');

  const conditionKey = (rule) => {
    const when = rule?.when ?? {};
    if (typeof when.choice === 'string') return `choice:${when.choice}`;
    if (typeof when.vote === 'string' && Number.isInteger(when.option)) return `vote:${when.vote}:${when.option}`;
    return null;
  };
  const keys = rules.map(conditionKey);
  const expectedKeys = [
    'choice:ch-18-c1',
    'choice:ch-19-c0',
    'choice:ch-19-c1',
    'vote:G-2029-051:1',
    'vote:G-2029-051:2'
  ];
  assert.deepEqual(
    keys.filter((key) => key !== null).sort(),
    expectedKeys.sort(),
    `ch-20 weave conditions must cover exactly the three incoming choices plus G-2029-051 options 1/2, found ${JSON.stringify(keys)}`
  );
  assert.equal(new Set(keys).size, rules.length, 'ch-20 weave conditions must not duplicate');
  assert.equal(keys.filter((key) => key === null).length, 0, 'every ch-20 weave rule needs a choice or vote condition');
});

test('ending 21 weave guard: one incoming choice (ch-19-c2), zero outgoing, and rules covering exactly that plus G-2029-051 options 1/2', () => {
  const manifest = JSON.parse(readFileSync(path.join(ROOT, 'content/unified/manifest.full.json'), 'utf8'));
  const entries = manifest.entries;

  const incoming = entries
    .flatMap((entry) => (entry.choices ?? []).map((choice) => ({ entryId: entry.id, choice })))
    .filter(({ choice }) => choice.next === 'ch-21');

  assert.deepEqual(
    incoming.map(({ entryId, choice }) => [entryId, choice.id, choice.next]).sort((a, b) => a[1].localeCompare(b[1])),
    [['ch-19', 'ch-19-c2', 'ch-21']],
    `expected exactly one incoming choice to ch-21 (ch-19-c2), found ${incoming.map(({ entryId, choice }) => `${entryId}:${choice.id}`).join(', ') || '(none)'}`
  );

  const ch21 = entries.find((entry) => entry.id === 'ch-21');
  assert.ok(ch21, 'ch-21 must exist in the manifest');
  assert.equal(ch21.ending, 21, 'ch-21 must be ending 21');
  assert.equal(ch21.choices.length, 0, 'ch-21 must have no outgoing choices');

  const vote = manifest.votes.find((item) => item.proposalId === 'G-2029-051');
  assert.ok(vote, 'G-2029-051 must exist in the manifest');
  assert.deepEqual(
    vote.options.map((option) => option.voteOption).sort((a, b) => a - b),
    [1, 2],
    'G-2029-051 must define options 1 and 2'
  );

  const rules = ch21.weave ?? [];
  assert.equal(rules.length, 3, `ch-21 must have three weave rules, found ${rules.length}`);
  assert.equal(new Set(rules.map((rule) => rule.id)).size, rules.length, 'ch-21 weave rule ids must be unique');
  assert.ok(
    rules.every((rule) =>
      typeof rule.text === 'string' && rule.text.length > 0 &&
      /^You\b/.test(rule.text) && !/\b(?:i|me|my|we|us|our)\b/i.test(rule.text)
    ),
    'ch-21 weave texts must start with You and contain no first-person pronouns'
  );

  const conditionKey = (rule) => {
    const when = rule?.when ?? {};
    if (typeof when.choice === 'string') return `choice:${when.choice}`;
    if (typeof when.vote === 'string' && Number.isInteger(when.option)) return `vote:${when.vote}:${when.option}`;
    return null;
  };
  const keys = rules.map(conditionKey);
  const expectedKeys = [
    'choice:ch-19-c2',
    'vote:G-2029-051:1',
    'vote:G-2029-051:2'
  ];
  assert.deepEqual(
    keys.filter((key) => key !== null).sort(),
    expectedKeys.sort(),
    `ch-21 weave conditions must cover exactly ch-19-c2 plus G-2029-051 options 1/2, found ${JSON.stringify(keys)}`
  );
  assert.equal(new Set(keys).size, rules.length, 'ch-21 weave conditions must not duplicate');
  assert.equal(keys.filter((key) => key === null).length, 0, 'every ch-21 weave rule needs a choice or vote condition');

  const routes = new Set((entries.find((entry) => entry.id === 'ch-19')?.choices ?? []).map((choice) => `${choice.id}->${choice.next}`));
  for (const route of ['ch-19-c0->ch-20', 'ch-19-c1->ch-20', 'ch-19-c2->ch-21']) {
    assert.ok(routes.has(route), `ch-19 must route ${route}; found ${[...routes].join(', ')}`);
  }
});

test('loadNovelContent prefers manifest.full.json over the prototype slice', async () => {
  const full = JSON.parse(readFileSync(path.join(ROOT, 'content/unified/manifest.full.json'), 'utf8'));
  const prototype = JSON.parse(readFileSync(path.join(ROOT, 'content/unified/manifest.json'), 'utf8'));
  const result = await loadNovelContent({
    fetch: memoryFetch({
      '/content/unified/manifest.full.json': full,
      '/content/unified/manifest.json': prototype,
      ...fullManifestFiles()
    })
  });

  assert.equal(result.source, 'unified');
  assert.equal(result.content.entries.length, 64);
  assert.equal(result.content.entries.find((entry) => entry.id === 'ch-14')?.ending, '14');
});

test('unified adapter rejects choices with missing targets', async () => {
  const manifest = {
    startEntry: 'a',
    entries: [
      { id: 'a', title: 'A', body: { text: 'text' }, choices: [{ id: 'x', text: 'X', next: 'missing' }] },
      { id: 'b', title: 'B', body: { text: 'text' }, choices: [] }
    ]
  };

  await assert.rejects(
    () => normalizeUnifiedContent(manifest, { fetch: memoryFetch({}) }),
    /missing entry missing/
  );
});

test('content adapter prefers unified and falls back to VN when unified is invalid', async () => {
  const vnFiles = realVNFiles();
  const unifiedManifest = {
    startEntry: 'a',
    entries: [
      { id: 'a', title: 'A', body: { text: 'text' }, choices: [{ id: 'x', text: 'X', next: 'missing' }] },
      { id: 'b', title: 'B', body: { text: 'text' }, choices: [] }
    ]
  };

  const unifiedWins = await loadNovelContent({
    fetch: memoryFetch({
      '/content/unified/manifest.json': unifiedManifest,
      '/content/unified/bodies/a.json': { text: 'text' },
      '/content/unified/bodies/b.json': { text: 'text' },
      ...vnFiles
    })
  });
  // Invalid unified must not ship a broken graph; the adapter falls back.
  assert.equal(unifiedWins.source, 'visual-novel');
  assert.ok(unifiedWins.warnings.some((warning) => warning.includes('falling back')));

  const files = realVNFiles();
  files['/content/unified/manifest.json'] = {
    startEntry: 'a',
    entries: [
      { id: 'a', title: 'A', body: { text: 'text' }, choices: [{ id: 'x', text: 'X', next: 'b' }] },
      { id: 'b', title: 'B', body: { text: 'text' }, choices: [] }
    ]
  };
  const preferred = await loadNovelContent({ fetch: memoryFetch(files) });
  assert.equal(preferred.source, 'unified');
  assert.equal(preferred.content.entries.length, 2);
});

test('content adapter returns an explicit error state when nothing loads', async () => {
  const result = await loadNovelContent({ fetch: memoryFetch({}) });
  assert.equal(result.source, 'error');
  assert.equal(result.content.entries.length, 0);
  assert.equal(result.content.startEntry, null);
  assert.ok(result.content.error);
});

test('state: choices move the path, set flags and votes, and stop at the ending', () => {
  const content = syntheticContent();
  let run = createRun(content);
  assert.equal(run.currentEntry, 'a');

  const first = applyChoice(run, content, content.entries[0].choices[0]);
  assert.equal(first.mode, 'advance');
  run = first.run;
  assert.deepEqual(run.path, ['a', 'b']);
  assert.equal(run.flags['flag-a'], true);
  assert.equal(run.currentEntry, 'b');

  const voted = applyChoice(run, content, content.entries[1].choices[0]);
  assert.equal(voted.mode, 'advance');
  run = voted.run;
  assert.equal(run.votes['G-1'].option, 1);
  assert.equal(run.votes['G-1'].label, 'Vote yes');
  assert.equal(run.ending, '4');
  assert.equal(run.currentEntry, 'c');
  assert.equal(run.path.at(-1), 'c');

  const summary = summarizeRun(content, run);
  assert.equal(summary.ending.id, '4');
  assert.equal(summary.chapters.at(-1).status, 'ending');
  assert.equal(summary.entriesVisited, 3);
});

test('state: link choices do not advance, and prologue continues to ch-01-open', async () => {
  const content = syntheticContent();
  content.entries.push({
    id: 'link',
    number: 9,
    title: 'Bridge',
    text: 'Bridge text.',
    choices: [{ id: 'sim', text: 'Open Simulation', link: { href: '/', label: 'Simulation' } }],
    ending: null
  });
  let run = createRun(content);
  run.currentEntry = 'link';
  const result = applyChoice(run, content, content.entries.at(-1).choices[0]);
  assert.equal(result.mode, 'link');
  assert.equal(result.run.currentEntry, 'link');
  assert.equal(result.run.path.length, 1);

  content.entries.push({
    id: 'prologue',
    number: 'Prologue',
    title: 'Prologue',
    text: 'Cold open.',
    choices: [],
    continueTo: 'a'
  });
  run = createRun(content);
  run.currentEntry = 'prologue';
  const advanced = advanceFromEntry(run, content, 'prologue');
  assert.equal(advanced.mode, 'advance');
  assert.equal(advanced.run.currentEntry, 'a');
});

test('state: code beats are recorded and unknown beats are rejected', () => {
  const content = syntheticContent();
  let run = createRun(content);
  const ok = recordCodeBeat(run, content, 'beat1', 'completed');
  assert.equal(ok.mode, 'advance');
  assert.equal(ok.run.codeBeats.beat1.status, 'completed');

  const failed = recordCodeBeat(ok.run, content, 'beat1', 'failed');
  assert.equal(failed.run.codeBeats.beat1.attempts, 1);

  assert.equal(recordCodeBeat(run, content, 'missing', 'completed').mode, 'error');
  assert.equal(recordCodeBeat(run, content, 'beat1', 'sideways').mode, 'error');
});

test('save/load roundtrip, corrupt saves, and import/export', () => {
  const content = syntheticContent();
  let run = createRun(content);
  run = applyChoice(run, content, content.entries[0].choices[0]).run;
  run = applyChoice(run, content, content.entries[1].choices[0]).run;

  const store = new Map();
  const storage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key)
  };

  assert.equal(saveToStorage(storage, run), true);
  const loaded = loadFromStorage(storage, content);
  assert.equal(loaded.error, undefined);
  assert.equal(loaded.run.currentEntry, 'c');
  assert.deepEqual(loaded.run.path, run.path);
  assert.equal(loaded.run.ending, '4');

  store.set(STORAGE_KEY, '{ not json');
  assert.match(loadFromStorage(storage, content).error, /could not be read/);

  store.set(STORAGE_KEY, JSON.stringify({ version: 999, run: { ...run, version: 999 } }));
  assert.match(loadFromStorage(storage, content).error, /not supported/);

  const exported = exportSummary(content, run);
  assert.equal(exported.summary.ending.id, '4');
  const imported = importRun(JSON.stringify(exported), content);
  assert.equal(imported.error, undefined);
  assert.equal(imported.run.currentEntry, 'c');

  const wrongNovel = importRun(JSON.stringify({ ...exported, run: { ...run, novelId: 'other' } }), content);
  assert.match(wrongNovel.error, /different novel/);

  assert.equal(clearStorage(storage), true);
  assert.equal(loadFromStorage(storage, content).run, null);
});

test('terminal checker accepts a safe pool and rejects unsafe pools', () => {
  assert.equal(checkFramePool(goodPool).ok, true);
  assert.match(checkFramePool(goodPool).message, /passed/);

  const noReuse = `
    function createPool(frameSize) {
      return { acquire: () => new Uint8Array(frameSize), release: () => {} };
    }
  `;
  assert.equal(checkFramePool(noReuse).ok, false);
  assert.match(checkFramePool(noReuse).message, /not reused/);

  const naiveDoubleRelease = `
    function createPool(frameSize) {
      const free = [];
      return {
        acquire() { if (free.length) return free.pop(); return new Uint8Array(frameSize); },
        release(buffer) { if (buffer) free.push(buffer); }
      };
    }
  `;
  assert.equal(checkFramePool(naiveDoubleRelease).ok, false);
  assert.match(checkFramePool(naiveDoubleRelease).message, /Double release/);

  assert.equal(checkFramePool('').ok, false);
  assert.equal(checkFramePool('function createPool(frameSize) { acquire() {} }').ok, false);
  assert.match(checkFramePool('function createPool(frameSize) { acquire() {} }').message, /Syntax error/);
});

test('art helpers resolve URLs and produce deterministic SVG fallbacks', async () => {
  assert.equal(resolveNovelAsset('backgrounds/a.svg'), '/novel/assets/backgrounds/a.svg');
  assert.equal(resolveNovelAsset('assets/novel/backgrounds/a.svg'), '/novel/assets/backgrounds/a.svg');
  assert.equal(resolveLegacyAsset('assets/visual-novel/bg/ch-01-machine-hall.svg'), '/visual-novel/assets/visual-novel/bg/ch-01-machine-hall.svg');

  const background = proceduralBackground('ch-01-open', 'F1');
  const portrait = proceduralPortrait('ch-01-open', 'elias');
  assert.match(background, /<svg/);
  assert.match(background, /viewBox="0 0 1600 900"/);
  assert.match(portrait, /<svg/);
  assert.equal(proceduralBackground('ch-01-open', 'F1'), background);
  assert.equal(proceduralPortrait('ch-01-open', 'elias'), portrait);

  assert.equal(await sha256Hex('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
});

test('entry lookup is total and summaries handle missing runs safely', () => {
  const content = syntheticContent();
  assert.equal(getEntry(content, 'a').title, 'The Waking');
  assert.equal(getEntry(content, 'missing'), null);
  assert.equal(getEntry(null, 'a'), null);
  const summary = summarizeRun(content, createRun(content));
  assert.equal(summary.entriesVisited, 1);
  assert.equal(summary.ending, null);
});