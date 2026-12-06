const {
  getManifest,
  getChapter,
  getChapterIds,
  getAllChapters
} = require('./manuscript-data');

/**
 * Backwards-compatible manuscript facade.
 *
 * `getManuscript()` returns the manifest (metadata only). Chapter bodies are
 * served by `/api/manuscript/:id` from the normalized body files.
 */
function getManuscript() {
  return getManifest();
}

module.exports = {
  manuscript: getManifest(),
  getManuscript,
  getChapter,
  getChapterIds,
  getAllChapters
};