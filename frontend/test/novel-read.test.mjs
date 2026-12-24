import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';

import {
  ManuscriptError,
  chapterById,
  chapterPosition,
  createReadState,
  loadReadState,
  normalizeManuscript,
  openChapter,
  previousChapter,
  nextChapter,
  readProgress,
  saveReadState
} from '../novel/src/novel/read-model.js';

const ROOT = path.resolve(import.meta.dirname, '..', '..');

function memoryStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem: (key) => (values.has(key) ? values.get(key) : null),
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key)
  };
}

const manuscript = normalizeManuscript(
  JSON.parse(readFileSync(path.join(ROOT, 'frontend/novel/content/manuscript.json'), 'utf8'))
);

test('manuscript bundle loads all 40 chapters with prose', () => {
  assert.equal(manuscript.chapterCount, 40);
  assert.equal(manuscript.chapters.length, 40);
  assert.equal(manuscript.wordCount, 19818);
  assert.equal(manuscript.chapters[0].id, 'prologue');
  assert.equal(manuscript.chapters.at(-1).id, 'epilogue');
  assert.ok(manuscript.chapters.every((chapter) => chapter.paragraphs.length > 0));
  assert.ok(manuscript.chapters.every((chapter) => chapter.words > 0));
  assert.equal(manuscript.chapters.reduce((total, chapter) => total + chapter.words, 0), manuscript.wordCount);
});

test('read state starts at the prologue and records opened chapters', () => {
  const state = createReadState(manuscript);
  assert.deepEqual(state.read, ['prologue']);
  assert.equal(state.lastChapterId, 'prologue');

  const { state: next, chapter } = openChapter(manuscript, state, '1');
  assert.equal(chapter.id, '1');
  assert.deepEqual(next.read, ['prologue', '1']);
  assert.equal(next.lastChapterId, '1');

  const again = openChapter(manuscript, next, '1');
  assert.equal(again.state.read.length, 2);
  assert.equal(again.state.read[1], '1');
});

test('read progress counts unique chapters and handles boundaries', () => {
  const state = createReadState(manuscript);
  let current = state;
  for (const id of ['1', '2', 'epilogue']) current = openChapter(manuscript, current, id).state;

  assert.deepEqual(readProgress(manuscript, current), {
    readCount: 4,
    total: 40,
    percent: 10
  });

  assert.equal(chapterById(manuscript, 'nope'), null);
  assert.equal(chapterPosition(manuscript, 'epilogue'), 40);
  assert.equal(previousChapter(manuscript, 'prologue'), null);
  assert.equal(nextChapter(manuscript, 'epilogue'), null);
  assert.equal(previousChapter(manuscript, '1').id, 'prologue');
  assert.equal(nextChapter(manuscript, '1').id, '2');
});

test('read state persists and survives reload with valid chapters only', () => {
  const storage = memoryStorage();
  const state = createReadState(manuscript);
  saveReadState(storage, openChapter(manuscript, state, '7').state);

  const loaded = loadReadState(storage, manuscript);
  assert.equal(loaded.lastChapterId, '7');
  assert.deepEqual(loaded.read, ['prologue', '7']);

  storage.setItem('brass-protocol-read-v1', JSON.stringify({
    version: 1,
    lastChapterId: 'missing',
    read: ['prologue', 'missing', '7', '7'],
    updatedAt: '2026-01-01T00:00:00.000Z'
  }));
  const repaired = loadReadState(storage, manuscript);
  assert.equal(repaired.lastChapterId, '7');
  assert.deepEqual(repaired.read, ['prologue', '7']);
});

test('read state falls back when storage is empty, corrupted, or outdated', () => {
  const assertFallback = (state) => {
    assert.equal(state.version, 1);
    assert.deepEqual(state.read, ['prologue']);
    assert.equal(state.lastChapterId, 'prologue');
  };

  assertFallback(loadReadState(memoryStorage(), manuscript));
  assertFallback(loadReadState(memoryStorage({ 'brass-protocol-read-v1': 'not json' }), manuscript));
  assertFallback(loadReadState(memoryStorage({ 'brass-protocol-read-v1': JSON.stringify({ version: 99, read: ['1'] }) }), manuscript));
  assertFallback(loadReadState(null, manuscript));
});

test('normalizeManuscript rejects malformed bundles', () => {
  assert.throws(() => normalizeManuscript(null), ManuscriptError);
  assert.throws(() => normalizeManuscript({}), ManuscriptError);
  assert.throws(() => normalizeManuscript({ chapters: [{ id: 'a', text: 'ok' }, { id: 'a', text: 'duplicate' }] }), /Duplicate chapter id/);
  assert.throws(() => normalizeManuscript({ chapters: [{ id: 'a', text: '   ' }] }), /is empty/);
  assert.throws(() => normalizeManuscript({ chapters: [{ text: 'no id' }] }), /missing an id/);
});