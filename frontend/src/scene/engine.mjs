/**
 * Data-driven scene/cue resolution for the Cognoscent Echo walkthrough.
 *
 * Cue shape:
 *   { id, at: 'paragraph' | 'line', index: number, motif: string, note?: string }
 *
 * Spread mode uses paragraph cues. Line mode prefers line cues and falls
 * back to paragraph cues. Resolution never mutates the chapter data.
 */

export const SCENE_IDS = [
  'F1', 'F2', 'F3', 'F4', 'F5', 'F6',
  'F7', 'F8', 'F9', 'F10', 'F11', 'F12'
];

export function normalizeCues(cues) {
  if (!Array.isArray(cues)) return [];

  return cues
    .map((cue, index) => {
      if (!cue || typeof cue !== 'object') return null;
      const at = cue.at === 'line' || cue.at === 'percent' ? cue.at : 'paragraph';
      const rawIndex = Number.isInteger(cue.index) ? cue.index : Number(cue.index);
      return {
        ...cue,
        at,
        index: Number.isInteger(rawIndex) ? rawIndex : index,
        motif: typeof cue.motif === 'string' ? cue.motif : 'ambient'
      };
    })
    .filter(Boolean);
}

function lastCueAtOrBefore(cues, mode, paragraphIndex, sentenceIndex) {
  const pool = cues.filter((cue) => mode === 'line'
    ? cue.at !== 'paragraph'
    : cue.at !== 'line');
  const source = pool.length ? pool : cues;

  if (mode === 'line') {
    const exact = source
      .map((cue, index) => ({ cue, index }))
      .filter(({ cue }) => cue.at === 'line' && cue.index === sentenceIndex);
    if (exact.length > 0) return exact[0];

    const byParagraph = source
      .map((cue, index) => ({ cue, index }))
      .filter(({ cue }) => cue.at === 'paragraph' && cue.index <= paragraphIndex);
    if (byParagraph.length > 0) return byParagraph[byParagraph.length - 1];
  } else {
    const byParagraph = source
      .map((cue, index) => ({ cue, index }))
      .filter(({ cue }) => cue.at !== 'line' && cue.index <= paragraphIndex);
    if (byParagraph.length > 0) return byParagraph[byParagraph.length - 1];
  }

  return { cue: source[0] ?? null, index: 0 };
}

export function resolveCue(chapter, units, position = {}) {
  if (!chapter) {
    return { cue: null, chapter: null, index: -1, total: 0, mode: 'spread' };
  }

  const cues = normalizeCues(chapter.cues);
  if (cues.length === 0) {
    return { cue: null, chapter, index: -1, total: 0, mode: position.mode === 'line' ? 'line' : 'spread' };
  }

  const mode = position.mode === 'line' ? 'line' : 'spread';
  const paragraphIndex = Number.isInteger(position.paragraphIndex)
    ? position.paragraphIndex
    : Math.max(0, (units?.paragraphCount ?? 1) - 1);
  const sentenceIndex = Number.isInteger(position.sentenceIndex)
    ? position.sentenceIndex
    : 0;

  const match = lastCueAtOrBefore(cues, mode, paragraphIndex, sentenceIndex);

  return {
    cue: match.cue
      ? { ...match.cue, chapterId: chapter.id }
      : null,
    chapter,
    index: match.cue ? match.index : -1,
    total: cues.length,
    mode
  };
}

export function sceneForChapter(chapter) {
  return SCENE_IDS.includes(chapter?.scene) ? chapter.scene : 'F1';
}
