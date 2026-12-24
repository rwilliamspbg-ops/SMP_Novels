/**
 * Read-mode model for the full 40-entry manuscript.
 *
 * The canonical prose is backend/src/content/manuscript.json (40 chapters,
 * 19,818 words). The build script copies it to
 * frontend/novel/content/manuscript.json so the static shell can load it
 * without the backend. This module validates that bundle and owns the small
 * read-progress ledger (localStorage only; no server writes in the prototype).
 */

export const READ_VERSION = 1;
export const READ_STORAGE_KEY = 'brass-protocol-read-v1';

export class ManuscriptError extends Error {}

export function normalizeManuscript(raw) {
  if (!raw || typeof raw !== 'object') throw new ManuscriptError('Manuscript is not an object.');
  if (!Array.isArray(raw.chapters)) throw new ManuscriptError('Manuscript is missing a chapters array.');

  const chapters = raw.chapters.map((chapter, index) => {
    if (!chapter || typeof chapter !== 'object') {
      throw new ManuscriptError(`Chapter ${index + 1} is not an object.`);
    }
    const id = chapter.id == null ? '' : String(chapter.id);
    const text = typeof chapter.text === 'string' ? chapter.text : '';
    if (!id) throw new ManuscriptError(`Chapter ${index + 1} is missing an id.`);
    if (!text.trim()) throw new ManuscriptError(`Chapter "${id}" is empty.`);

    const number = chapter.number == null ? String(index + 1) : String(chapter.number);
    const words = Number(chapter.words) || text.split(/\s+/).filter(Boolean).length;

    return {
      id,
      number,
      title: chapter.title || `Chapter ${number}`,
      page: chapter.page == null ? null : Number(chapter.page),
      words,
      text,
      paragraphs: text
        .split(/\n{2,}/)
        .map((paragraph) => paragraph.trim())
        .filter(Boolean)
    };
  });

  const seen = new Set();
  for (const chapter of chapters) {
    if (seen.has(chapter.id)) throw new ManuscriptError(`Duplicate chapter id: ${chapter.id}`);
    seen.add(chapter.id);
  }

  const wordCount = chapters.reduce((total, chapter) => total + chapter.words, 0);

  return {
    title: raw.title || 'The Brass Protocol',
    subtitle: raw.subtitle || '',
    chapterCount: chapters.length,
    wordCount,
    chapters
  };
}

export async function loadManuscript(fetchImpl = fetch, url = './content/manuscript.json') {
  const response = await fetchImpl(url);
  if (!response.ok) throw new ManuscriptError(`${url} returned ${response.status}.`);
  return normalizeManuscript(await response.json());
}

export function createReadState(manuscript, now = new Date()) {
  const first = manuscript.chapters[0];
  return {
    version: READ_VERSION,
    lastChapterId: first ? first.id : null,
    read: first ? [first.id] : [],
    updatedAt: now.toISOString()
  };
}

export function loadReadState(storage, manuscript) {
  const fallback = createReadState(manuscript);
  if (!storage) return fallback;

  let raw;
  try {
    raw = JSON.parse(storage.getItem(READ_STORAGE_KEY) || 'null');
  } catch {
    return fallback;
  }

  if (!raw || raw.version !== READ_VERSION || !Array.isArray(raw.read)) return fallback;

  const valid = new Set(manuscript.chapters.map((chapter) => chapter.id));
  const read = [...new Set(raw.read.filter((id) => valid.has(id)))];
  const lastChapterId = valid.has(raw.lastChapterId)
    ? raw.lastChapterId
    : read[read.length - 1] || manuscript.chapters[0]?.id || null;

  return {
    version: READ_VERSION,
    lastChapterId,
    read,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date().toISOString()
  };
}

export function saveReadState(storage, state) {
  if (!storage) return false;
  try {
    storage.setItem(READ_STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function chapterById(manuscript, chapterId) {
  return manuscript.chapters.find((chapter) => chapter.id === String(chapterId)) || null;
}

export function openChapter(manuscript, state, chapterId) {
  const chapter = chapterById(manuscript, chapterId);
  if (!chapter) return { state, chapter: null };

  const read = state.read.includes(chapter.id) ? state.read : [...state.read, chapter.id];
  const next = {
    ...state,
    lastChapterId: chapter.id,
    read,
    updatedAt: new Date().toISOString()
  };
  return { state: next, chapter };
}

export function previousChapter(manuscript, chapterId) {
  const index = manuscript.chapters.findIndex((chapter) => chapter.id === String(chapterId));
  return index > 0 ? manuscript.chapters[index - 1] : null;
}

export function nextChapter(manuscript, chapterId) {
  const index = manuscript.chapters.findIndex((chapter) => chapter.id === String(chapterId));
  return index >= 0 && index < manuscript.chapters.length - 1
    ? manuscript.chapters[index + 1]
    : null;
}

export function readProgress(manuscript, state) {
  const total = manuscript.chapters.length;
  const readCount = state.read.filter((id) => chapterById(manuscript, id)).length;
  const percent = total === 0 ? 0 : Math.min(100, Math.round((readCount / total) * 100));
  return { readCount, total, percent };
}

export function chapterPosition(manuscript, chapterId) {
  const index = manuscript.chapters.findIndex((chapter) => chapter.id === String(chapterId));
  return index < 0 ? 0 : index + 1;
}