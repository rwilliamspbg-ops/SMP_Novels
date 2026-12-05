const manuscript = require('./content/manuscript.json');

function getManuscript() {
  return manuscript;
}

function getChapter(id) {
  if (id === undefined || id === null) return null;
  const key = String(id);
  return manuscript.chapters.find((chapter) => String(chapter.id) === key) || null;
}

function getChapterIds() {
  return manuscript.chapters.map((chapter) => chapter.id);
}

module.exports = { manuscript, getManuscript, getChapter, getChapterIds };