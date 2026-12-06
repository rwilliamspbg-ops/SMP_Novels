(function () {
  'use strict';

  function makeEl(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  }

  function renderSandboxView(options) {
    const {
      lessons = [],
      assist,
      progress = {},
      selectedId = null,
      onProgressChange = () => {},
      onSelect = () => {}
    } = options;

    const byId = new Map(lessons.map((lesson) => [lesson.id, lesson]));
    const storyLessons = lessons.filter((lesson) => lesson.kind === 'story');
    const freeLessons = lessons.filter((lesson) => lesson.kind !== 'story');
    const host = document.createElement('div');
    host.className = 'sandbox-view';

    let currentId = selectedId && byId.has(selectedId)
      ? selectedId
      : storyLessons[0]?.id || lessons[0]?.id || '';
    let localProgress = { ...progress };
    let consoleInstance = null;

    const layout = makeEl('div', 'sandbox-layout');
    const sidebar = makeEl('aside', 'sandbox-sidebar');
    const main = makeEl('main', 'sandbox-main');

    // Sidebar -----------------------------------------------------------------
    const sidebarHead = makeEl('div', 'sandbox-sidebar-head');
    sidebarHead.append(
      makeEl('p', 'eyebrow', 'Protocol Lab'),
      makeEl('h2', 'sandbox-sidebar-title', 'Sandbox'),
      makeEl('p', 'sandbox-sidebar-desc', 'Free practice for the Aegis Core. Pick a challenge or open the blank lab.')
    );

    const catalog = makeEl('div', 'sandbox-catalog');

    function metaText(lesson) {
      const scope = lesson.kind === 'story' ? `Chapter ${lesson.chapterId}` : 'Free lab';
      const checks = lesson.tests?.length ? `${lesson.tests.length} check${lesson.tests.length === 1 ? '' : 's'}` : 'run only';
      return `${scope} · ${lesson.difficulty || 'foundation'} · ${checks}`;
    }

    function buildItem(lesson, index) {
      const item = makeEl('button', 'sandbox-catalog-item');
      item.type = 'button';
      item.dataset.lessonId = lesson.id;

      const indexEl = makeEl('span', 'catalog-index', String(index).padStart(2, '0'));
      const copy = makeEl('span', 'catalog-copy');
      copy.append(
        makeEl('span', 'catalog-title', lesson.title),
        makeEl('span', 'catalog-meta', metaText(lesson))
      );

      const state = makeEl('span', 'catalog-state', '');
      state.setAttribute('aria-label', 'Not started');

      item.append(indexEl, copy, state);
      item.addEventListener('click', () => selectLesson(lesson.id));
      return item;
    }

    function buildGroup(label, items) {
      if (!items.length) return document.createDocumentFragment();
      const group = makeEl('div', 'sandbox-catalog-group');
      group.append(makeEl('p', 'sandbox-catalog-heading', label));
      const list = makeEl('div', 'sandbox-catalog-list');
      items.forEach((lesson, offset) => {
        list.append(buildItem(lesson, lessons.indexOf(lesson) + 1));
      });
      group.append(list);
      return group;
    }

    catalog.append(buildGroup('Story lessons', storyLessons), buildGroup('Free practice', freeLessons));

    sidebar.append(sidebarHead, catalog);
    const sidebarFoot = makeEl(
      'p',
      'sandbox-sidebar-foot',
      'Runs execute in a Web Worker with a hard timeout. No DOM, network, storage, or parent access.'
    );
    sidebar.append(sidebarFoot);

    // Main --------------------------------------------------------------------
    const header = makeEl('header', 'sandbox-header');
    const headerCopy = makeEl('div', 'sandbox-header-copy');
    const sandboxTitle = makeEl('h2', 'sandbox-title', 'Sandbox');
    sandboxTitle.id = 'sandbox-heading';
    headerCopy.append(
      makeEl('p', 'eyebrow', 'Protocol Lab'),
      sandboxTitle,
      makeEl('p', 'sandbox-intro', 'Select a challenge to practice the concept. The reference is canonical; the practice editor runs locally.')
    );

    const currentChip = makeEl('span', 'sandbox-current-chip', 'Select a lesson');
    header.append(headerCopy, currentChip);

    const consoleHost = makeEl('div', 'sandbox-console');

    const footer = makeEl('div', 'sandbox-footer');
    footer.append(
      makeEl(
        'p',
        'sandbox-foot-note',
        'Execution is local. Your code never reaches this server, and AI assist is rate-limited.'
      ),
      makeEl('button', 'link-button', 'New blank lab')
    );

    const newLabButton = footer.querySelector('button');
    newLabButton.type = 'button';
    newLabButton.addEventListener('click', () => selectLesson('blank_lab'));

    main.append(header, consoleHost, footer);

    layout.append(sidebar, main);
    host.append(layout);

    // Rendering ----------------------------------------------------------------
    function renderConsole() {
      const lesson = byId.get(currentId) || lessons[0];
      if (!lesson) {
        consoleHost.textContent = 'No lessons are available.';
        return;
      }

      consoleHost.replaceChildren();
      consoleInstance = window.CognoscentSandboxConsole.create({
        lesson,
        assist,
        context: 'sandbox',
        onChecked: (detail) => recordCheck(detail)
      });
      consoleHost.append(consoleInstance.element);

      currentChip.textContent = lesson.kind === 'story'
        ? `Chapter ${lesson.chapterId} · ${lesson.title}`
        : `Free lab · ${lesson.title}`;
    }

    function refreshCatalog() {
      for (const item of catalog.querySelectorAll('.sandbox-catalog-item')) {
        const entry = localProgress[item.dataset.lessonId];
        const state = item.querySelector('.catalog-state');
        if (state) {
          state.textContent = entry?.passed ? '✓' : entry?.at ? '◐' : '';
          state.setAttribute(
            'aria-label',
            entry?.passed ? 'Lesson completed' : entry?.at ? 'Lesson attempted' : 'Not started'
          );
        }
      }
      refreshSelection();
    }

    function refreshSelection() {
      for (const item of catalog.querySelectorAll('.sandbox-catalog-item')) {
        if (item.dataset.lessonId === currentId) item.setAttribute('aria-current', 'true');
        else item.removeAttribute('aria-current');
      }
    }

    function recordCheck(detail) {
      localProgress = {
        ...localProgress,
        [detail.lessonId]: { passed: detail.passed, at: detail.at }
      };
      refreshCatalog();
      onProgressChange(localProgress);
    }

    function selectLesson(id) {
      if (!byId.has(id)) return;
      currentId = id;
      refreshSelection();
      renderConsole();
      onSelect(id);
      if (window.matchMedia('(max-width: 900px)').matches) {
        main.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }

    refreshCatalog();
    renderConsole();

    return {
      element: host,
      selectLesson,
      getLessonId: () => currentId,
      setProgress: (next) => {
        localProgress = { ...next };
        refreshCatalog();
      }
    };
  }

  window.CognoscentSandboxView = { render: renderSandboxView };
})();