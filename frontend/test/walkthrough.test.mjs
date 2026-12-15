import test from 'node:test';
import assert from 'node:assert/strict';

import { buildUnits } from '../src/scene/text-units.mjs';
import { resolveCue, sceneForChapter, SCENE_IDS } from '../src/scene/engine.mjs';
import {
  computeProgress,
  createWalkthroughStore
} from '../src/walkthrough/store.mjs';

function memoryStorage() {
  let value = null;
  return {
    getItem(key) { return key === 'cognoscent.walkthrough.v1' ? value : null; },
    setItem(key, next) { if (key === 'cognoscent.walkthrough.v1') value = next; },
    removeItem(key) { if (key === 'cognoscent.walkthrough.v1') value = null; }
  };
}

test('buildUnits splits paragraphs and sentences with stable ids', () => {
  const units = buildUnits('First para. Second sentence.\n\nSecond para starts here.');

  assert.equal(units.paragraphCount, 2);
  assert.equal(units.sentenceCount, 3);
  assert.equal(units.paragraphs[0].sentences[0].id, 'p1-s1');
  assert.equal(units.paragraphs[0].sentences[1].id, 'p1-s2');
  assert.equal(units.paragraphs[1].sentences[0].id, 'p2-s1');
});

test('resolveCue uses the last paragraph cue at or before the reading position', () => {
  const chapter = {
    id: 1,
    scene: 'F1',
    cues: [
      { id: 'open', at: 'paragraph', index: 0, motif: 'hum' },
      { id: 'turn', at: 'paragraph', index: 2, motif: 'drift' },
      { id: 'close', at: 'paragraph', index: 4, motif: 'echo' }
    ]
  };
  const units = buildUnits('one. two.\n\nthree.\n\nfour.\n\nfive.');

  const before = resolveCue(chapter, units, { paragraphIndex: 1 });
  assert.equal(before.cue.id, 'open');

  const after = resolveCue(chapter, units, { paragraphIndex: 3 });
  assert.equal(after.cue.id, 'turn');

  const afterEnd = resolveCue(chapter, units, { paragraphIndex: 9 });
  assert.equal(afterEnd.cue.id, 'close');
});

test('resolveCue prefers exact line cues and falls back to paragraph cues', () => {
  const chapter = {
    id: 12,
    scene: 'F7',
    cues: [
      { id: 'p0', at: 'paragraph', index: 0, motif: 'mirror' },
      { id: 'l3', at: 'line', index: 3, motif: 'shard' },
      { id: 'p5', at: 'paragraph', index: 5, motif: 'reflect' }
    ]
  };
  const units = buildUnits('one. two. three. four. five. six.');

  const exact = resolveCue(chapter, units, { mode: 'line', paragraphIndex: 1, sentenceIndex: 3 });
  assert.equal(exact.cue.id, 'l3');

  const paragraphOnly = resolveCue(
    { id: 1, scene: 'F1', cues: [{ id: 'p0', at: 'paragraph', index: 0, motif: 'hum' }] },
    units,
    { mode: 'line', paragraphIndex: 0, sentenceIndex: 0 }
  );
  assert.equal(paragraphOnly.cue.id, 'p0');
});

test('resolveCue handles empty cues and missing chapters', () => {
  assert.equal(resolveCue(null, {}, {}).cue, null);
  assert.equal(resolveCue({ id: 1, cues: [] }, {}, {}).cue, null);
});

test('sceneForChapter falls back to F1 for unknown scenes', () => {
  assert.equal(sceneForChapter({ scene: 'F7' }), 'F7');
  assert.equal(sceneForChapter({ scene: 'XX' }), 'F1');
  assert.deepEqual(SCENE_IDS.slice(0, 3), ['F1', 'F2', 'F3']);
});

test('store persists current entry, completions, code beats, and prefs', () => {
  const storage = memoryStorage();
  const store = createWalkthroughStore({ storage });

  store.setCurrentEntry('prologue');
  store.completeEntry('prologue');
  store.completeCodeBeat('lesson-signal-baseline', { hintsUsed: 2, assistsUsed: 1 });
  store.setPref('lineMode', true);

  const reloaded = createWalkthroughStore({ storage });
  const state = reloaded.getState();

  assert.equal(state.currentEntryId, 'prologue');
  assert.deepEqual(state.completedEntries, ['prologue']);
  assert.equal(state.codeBeats['lesson-signal-baseline'].hintsUsed, 2);
  assert.equal(state.codeBeats['lesson-signal-baseline'].assistsUsed, 1);
  assert.equal(state.prefs.lineMode, true);
});

test('store reset clears persisted state', () => {
  const storage = memoryStorage();
  const store = createWalkthroughStore({ storage });
  store.setCurrentEntry('1');
  store.completeEntry('1');
  store.reset();

  const state = store.getState();
  assert.equal(state.currentEntryId, null);
  assert.deepEqual(state.completedEntries, []);
  assert.deepEqual(state.codeBeats, {});
});

test('computeProgress counts entries and completed code beats', () => {
  const state = {
    completedEntries: ['1', '2', '3'],
    codeBeats: {
      a: { completed: true },
      b: { completed: false }
    }
  };

  assert.deepEqual(computeProgress(state, 40), {
    completed: 3,
    total: 40,
    percent: 8,
    codeBeatsCompleted: 1
  });
});
