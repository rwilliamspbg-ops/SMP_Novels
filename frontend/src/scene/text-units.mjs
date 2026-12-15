/**
 * Text unit helpers for the walkthrough.
 *
 * A "paragraph" is a blank-line-separated block. A "sentence" is a rough
 * sentence unit used by Line mode. The splitter is intentionally simple:
 * it handles the normalized manuscript text and common abbreviations well
 * enough for cue placement, but it is not a grammar parser.
 */

export function normalizeText(text) {
  return String(text ?? '').replace(/\r\n?/g, '\n');
}

export function splitParagraphs(text) {
  return normalizeText(text)
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);
}

export function splitSentences(paragraph) {
  const matches = String(paragraph ?? '').match(/[^.!?]+[.!?]?(?:\s+|$)/g);
  return (matches ?? [])
    .map((sentence) => sentence.trim())
    .filter(Boolean);
}

export function buildUnits(text) {
  const paragraphs = splitParagraphs(text).map((paragraph, paragraphIndex) => {
    const sentences = splitSentences(paragraph).map((sentence, sentenceIndex) => ({
      id: `p${paragraphIndex + 1}-s${sentenceIndex + 1}`,
      paragraphIndex,
      sentenceIndex,
      text: sentence
    }));

    return {
      index: paragraphIndex,
      text: paragraph,
      sentences
    };
  });

  const sentences = paragraphs.flatMap((paragraph) => paragraph.sentences);

  return {
    paragraphs,
    sentences,
    paragraphCount: paragraphs.length,
    sentenceCount: sentences.length
  };
}
