/**
 * Read-view DOM for the full manuscript.
 *
 * The read mode is a view inside the /novel/ shell, not a second app: the same
 * header, art pipeline, save model and accessibility behavior as the play view.
 * Chapter text is inserted as text nodes, never innerHTML, so the canonical
 * manuscript cannot inject markup.
 */

import { chapterPosition, nextChapter, previousChapter, readProgress } from './read-model.js';

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function chapterLabel(chapter) {
  const number = String(chapter.number);
  if (number === 'Prologue' || number === 'Epilogue') return number;
  return `Chapter ${number}`;
}

export function createReadView(manuscript, state, onAction) {
  const view = el('section', 'novel-view novel-view--read');
  view.id = 'novel-read-view';
  view.dataset.view = 'read';
  view.hidden = false;

  const topbar = el('div', 'read-topbar');
  const back = el('button', 'read-back', '← Back to the novel');
  back.type = 'button';
  back.dataset.action = 'read-back';
  const title = el('p', 'read-title', 'The full manuscript');
  const progress = el('p', 'read-progress', '');
  progress.dataset.readProgress = 'true';
  topbar.append(back, title, progress);

  const bar = el('div', 'read-progress-bar');
  const barFill = el('span');
  barFill.dataset.readBar = 'true';
  bar.append(barFill);

  const layout = el('div', 'read-layout');

  const rail = el('aside', 'read-rail');
  rail.setAttribute('aria-label', 'Chapters');
  const railLabel = el('p', 'read-rail-label', 'Chapters');
  const select = el('select', 'read-select');
  select.id = 'read-chapter-select';
  select.name = 'chapter';
  const selectLabel = el('label', 'sr-only', 'Choose a chapter');
  selectLabel.htmlFor = select.id;
  for (const chapter of manuscript.chapters) {
    const option = document.createElement('option');
    option.value = chapter.id;
    option.textContent = `${chapterLabel(chapter)} — ${chapter.title}`;
    select.append(option);
  }
  const list = buildReadRail(manuscript, onAction);

  select.addEventListener('change', () => {
    onAction('read-chapter', { chapterId: select.value });
  });

  rail.append(railLabel, selectLabel, select, list);

  const main = el('main', 'read-main');
  const article = el('article', 'read-article');
  const eyebrow = el('p', 'read-eyebrow');
  eyebrow.dataset.readEyebrow = 'true';
  const heading = el('h2', 'read-title');
  heading.id = 'read-heading';
  heading.dataset.readTitle = 'true';
  heading.tabIndex = -1;
  const body = el('div', 'read-text');
  body.dataset.readText = 'true';
  const footer = el('div', 'read-footer');
  const prev = el('button', 'read-nav-button', 'Previous');
  prev.type = 'button';
  prev.dataset.action = 'read-prev';
  prev.dataset.readPrev = 'true';
  const next = el('button', 'read-nav-button', 'Next chapter');
  next.type = 'button';
  next.dataset.action = 'read-next';
  next.dataset.readNext = 'true';
  footer.append(prev, next);
  article.append(eyebrow, heading, body, footer);
  main.append(article);

  layout.append(rail, main);
  view.append(topbar, bar, layout);

  updateReadView(view, manuscript, state, onAction);
  return view;
}

export function updateReadView(view, manuscript, state, onAction) {
  if (!view || view.hidden) return;

  const current = manuscript.chapters.find((chapter) => chapter.id === state.lastChapterId)
    || manuscript.chapters[0];
  if (!current) return;

  const { readCount, total, percent } = readProgress(manuscript, state);
  const position = chapterPosition(manuscript, current.id);

  const progress = view.querySelector('[data-read-progress]');
  if (progress) progress.textContent = `${position} of ${total} · ${readCount} read`;
  const bar = view.querySelector('[data-read-bar]');
  if (bar) bar.style.width = `${percent}%`;

  const select = view.querySelector('select');
  if (select && select.value !== current.id) select.value = current.id;

  const list = view.querySelector('[data-read-rail]');
  if (list) {
    for (const button of list.querySelectorAll('[data-chapter-id]')) {
      const active = button.dataset.chapterId === current.id;
      button.classList.toggle('is-active', active);
      if (active) button.setAttribute('aria-current', 'true');
      else button.removeAttribute('aria-current');
    }
  }

  const eyebrow = view.querySelector('[data-read-eyebrow]');
  if (eyebrow) {
    const number = String(current.number);
    eyebrow.textContent = number === 'Prologue' || number === 'Epilogue'
      ? `${number} · ${current.words.toLocaleString()} words`
      : `Chapter ${current.number} · ${current.words.toLocaleString()} words`;
  }

  const heading = view.querySelector('[data-read-title]');
  if (heading) heading.textContent = current.title;

  const body = view.querySelector('[data-read-text]');
  if (body) {
    body.replaceChildren();
    for (const paragraph of current.paragraphs) body.append(el('p', 'read-paragraph', paragraph));
  }

  const previous = previousChapter(manuscript, current.id);
  const next = nextChapter(manuscript, current.id);
  const prevButton = view.querySelector('[data-read-prev]');
  const nextButton = view.querySelector('[data-read-next]');
  if (prevButton) {
    prevButton.disabled = !previous;
    prevButton.textContent = previous ? `← ${chapterLabel(previous)}` : '← Previous';
  }
  if (nextButton) {
    nextButton.disabled = !next;
    nextButton.textContent = next ? `${chapterLabel(next)} →` : 'Next chapter →';
  }
}

export function buildReadRail(manuscript, onAction) {
  const list = el('nav', 'read-rail-list');
  list.setAttribute('aria-label', 'Chapter list');
  list.dataset.readRail = 'true';

  for (const chapter of manuscript.chapters) {
    const button = el('button', 'read-rail-item');
    button.type = 'button';
    button.dataset.action = 'read-chapter';
    button.dataset.chapterId = chapter.id;
    button.append(el('span', 'read-rail-number', String(chapter.number)));
    button.append(el('span', 'read-rail-title', chapter.title));
    button.addEventListener('click', () => onAction('read-chapter', { chapterId: chapter.id }));
    list.append(button);
  }

  return list;
}