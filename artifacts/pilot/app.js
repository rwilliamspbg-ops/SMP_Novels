/* The Hum — immersive reader visual pilot
   Standalone static prototype. All prose and scene data come from data.js,
   which is generated from the verified manuscript bodies by tools/build-data.py.
   No network requests, no build step, no external assets.
*/
(function () {
  'use strict';

  const DATA = window.WALKTHROUGH;
  const root = document.documentElement;
  const sceneEl = document.getElementById('scene');
  const watermark = document.getElementById('scene-watermark');
  const prose = document.getElementById('prose');
  const lines = document.getElementById('lines');
  const guide = document.getElementById('guide');
  const guideBody = document.getElementById('guide-body');
  const guideToggle = document.getElementById('guide-toggle');
  const guideClose = document.getElementById('guide-close');
  const lineToggle = document.getElementById('line-toggle');
  const lineLabel = lineToggle.querySelector('.btn__label');
  const layout = document.getElementById('layout');
  const sigScene = document.getElementById('sig-scene');
  const sigCue = document.getElementById('sig-cue');
  const sigPct = document.getElementById('sig-pct');
  const progress = document.getElementById('progress');
  const progressFill = document.getElementById('progress-fill');
  const traceLine = document.getElementById('trace-line');
  const status = document.getElementById('status');
  const railMeta = document.getElementById('rail-meta');
  const footNote = document.getElementById('foot-note');
  const chNum = document.getElementById('ch-num');
  const chScene = document.getElementById('ch-scene');
  const chSceneName = document.getElementById('ch-scene-name');
  const chTitle = document.getElementById('chapter-title');
  const chDek = document.getElementById('ch-dek');
  const excerptNote = document.getElementById('excerpt-note');
  const prevBtn = document.getElementById('prev-chapter');
  const nextBtn = document.getElementById('next-chapter');
  const washes = {
    a: document.getElementById('wash-a'),
    b: document.getElementById('wash-b')
  };
  const motifs = Array.from(document.querySelectorAll('.motif'));
  const cueButtons = []; // rebuilt per chapter

  const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  const desktopQuery = window.matchMedia('(min-width: 1081px)');

  const MOTIF_GLYPHS = {
    osc: '≋',
    wave: '∿',
    shimmer: '▤',
    split: '▨',
    shards: '◧',
    grid: '▦'
  };

  const state = {
    chapterId: 1,
    cueIndex: 0,
    lineMode: false,
    guideOpen: false,
    reducing: motionQuery.matches,
    progress: 0,
    tracePhase: 0,
    washSide: 'a',
    lastTraceKey: ''
  };

  function currentChapter() {
    return DATA.chapters.find(function (ch) { return ch.number === state.chapterId; }) || DATA.chapters[0];
  }

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function scrollBehavior() {
    return state.reducing ? 'auto' : 'smooth';
  }

  function announce(message) {
    status.textContent = message;
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  /* ---------------------------------------------------------------------
     Scene / theme
     --------------------------------------------------------------------- */

  function applyScene(sceneId) {
    const scene = DATA.scenes[sceneId];
    if (!scene) return;
    const style = root.style;
    style.setProperty('--scene-bg', scene.bg);
    style.setProperty('--scene-ink', scene.ink);
    style.setProperty('--scene-accent', scene.accent);
    style.setProperty('--scene-secondary', scene.secondary);
    style.setProperty('--scene-muted', scene.muted);
    style.setProperty('--scene-glow', scene.glow);
    style.setProperty('--cue-tint', scene.accent);
    sceneEl.dataset.scene = scene.id;
    watermark.textContent = scene.id + ' · ' + scene.name.toUpperCase();
  }

  function setCue(index, force) {
    const ch = currentChapter();
    if (!ch || index < 0 || index >= ch.cues.length) return;
    if (!force && index === state.cueIndex) return;
    state.cueIndex = index;

    const cue = ch.cues[index];
    motifs.forEach(function (motif) {
      motif.classList.toggle('is-on', motif.dataset.motif === cue.motif);
    });

    // Crossfade between two wash layers so the cue tint does not hard-cut.
    const next = state.washSide === 'a' ? 'b' : 'a';
    washes[next].style.background = cue.tint;
    washes[next].classList.add('is-on');
    washes[state.washSide].classList.remove('is-on');
    state.washSide = next;

    sigCue.textContent = pad2(index + 1) + ' · ' + cue.label;
    cueButtons.forEach(function (btn, i) {
      btn.classList.toggle('is-current', i === index);
    });
    drawTrace();
  }

  /* ---------------------------------------------------------------------
     Rendering
     --------------------------------------------------------------------- */

  function renderProse(ch) {
    prose.textContent = '';
    const frag = document.createDocumentFragment();
    ch.excerpt.paragraphs.forEach(function (p, i) {
      const pEl = el('p', null, p.text);
      pEl.dataset.cue = String(p.cue);
      pEl.dataset.para = String(i);
      // Focusable programmatically so cue jumps and the skip link can move
      // focus to the exact reading position without adding tab stops.
      pEl.tabIndex = -1;
      frag.appendChild(pEl);
    });
    prose.appendChild(frag);
  }

  function renderLines(ch) {
    lines.textContent = '';
    const frag = document.createDocumentFragment();
    let sentenceNo = 0;
    let previousCue = -1;

    ch.excerpt.paragraphs.forEach(function (p) {
      p.sentences.forEach(function (text) {
        sentenceNo += 1;
        const cue = ch.cues[p.cue];
        const li = el('li', 'line');
        li.dataset.cue = String(p.cue);
        li.dataset.sentence = String(sentenceNo);
        li.tabIndex = -1;

        const idx = el('span', 'line__idx', pad2(sentenceNo));
        idx.setAttribute('aria-hidden', 'true');
        const glyph = el('span', 'line__motif', MOTIF_GLYPHS[cue.motif] || '·');
        glyph.setAttribute('aria-hidden', 'true');

        const body = el('span', 'line__body');
        body.appendChild(el('span', 'line__text', text));

        if (p.cue !== previousCue) {
          const tag = el('span', 'line__cue', 'Cue ' + pad2(p.cue + 1) + ' · ' + cue.label);
          body.appendChild(tag);
          previousCue = p.cue;
        }

        li.appendChild(idx);
        li.appendChild(glyph);
        li.appendChild(body);
        frag.appendChild(li);
      });
    });

    lines.appendChild(frag);
  }

  function addGuideBlock(titleText, bodyNode) {
    const block = el('section', 'guide__block');
    if (titleText) block.appendChild(el('h3', null, titleText));
    if (bodyNode) block.appendChild(bodyNode);
    guideBody.appendChild(block);
  }

  function renderGuide(ch) {
    guideBody.textContent = '';
    const guide = ch.guide;

    addGuideBlock('This chapter', el('p', null, guide.summary));
    addGuideBlock('Why it matters', el('p', null, guide.why));

    const list = el('ul', 'terms');
    guide.terms.forEach(function (term) {
      list.appendChild(el('li', null, term));
    });
    addGuideBlock('Terms', list);

    const cueList = el('ol', 'cue-list');
    ch.cues.forEach(function (cue, i) {
      const li = el('li');
      const btn = el('button', 'cue');
      btn.type = 'button';
      btn.dataset.cueIndex = String(i);
      btn.appendChild(el('span', 'cue__idx', pad2(i + 1)));
      btn.appendChild(el('span', 'cue__label', cue.label));
      btn.appendChild(el('span', 'cue__para', 'p.' + (cue.para + 1)));
      btn.addEventListener('click', function () { goToCue(i); });
      li.appendChild(btn);
      cueList.appendChild(li);
    });
    cueButtons.length = 0;
    Array.prototype.push.apply(cueButtons, cueList.querySelectorAll('.cue'));

    const cuesWrap = document.createElement('div');
    cuesWrap.appendChild(el('p', 'muted', ch.cues.length + ' cues · click a cue to jump to it.'));
    cuesWrap.appendChild(cueList);
    addGuideBlock('Cue map', cuesWrap);

    addGuideBlock('Code beat', el('p', 'muted', guide.code_beat));

    const source = el('div');
    source.appendChild(el('p', 'muted',
      ch.source + ' · sha256 ' + ch.sourceSha.slice(0, 16) + '… · ' +
      ch.fullWords + ' words in the full chapter, ' + ch.excerpt.words + ' in this excerpt.'));
    source.appendChild(el('p', 'muted',
      'Excerpt covers source paragraphs ' + (ch.excerpt.startPara + 1) + '–' + (ch.excerpt.endPara + 1) +
      ' of ' + ch.sourceParas + '. Continuation blocks were rejoined where the manuscript broke a sentence; ' +
      ch.cueMerges + ' merge(s), ' + ch.whitespaceCollapses + ' whitespace collapse(s). No wording changes.'));
    source.appendChild(el('p', 'muted',
      'Guide text is prototype-authored editorial copy, not manuscript prose. ' +
      'This static artifact is not integrated into the app.'));
    addGuideBlock('Source and provenance', source);

    // Keep the cue map in sync with the current cue after re-render.
    cueButtons.forEach(function (btn, i) {
      btn.classList.toggle('is-current', i === state.cueIndex);
    });
  }

  function updateExcerptNote(ch) {
    excerptNote.textContent = '';
    excerptNote.appendChild(document.createTextNode(
      'Excerpt 1 of 1 · source paragraphs ' + (ch.excerpt.startPara + 1) + '–' + (ch.excerpt.endPara + 1) +
      ' of ' + ch.sourceParas + ' · ' + ch.excerpt.words + ' of ' + ch.fullWords + ' words. Source: '
    ));
    const code = el('code', null, ch.source.split('/').pop());
    excerptNote.appendChild(code);
    excerptNote.appendChild(document.createTextNode('.'));
  }

  function updateChapterNav(ch) {
    document.querySelectorAll('[data-chapter]').forEach(function (btn) {
      const active = Number(btn.dataset.chapter) === ch.number;
      btn.setAttribute('aria-current', active ? 'true' : 'false');
      btn.classList.toggle('is-active', active);
    });
    const idx = DATA.chapters.findIndex(function (c) { return c.number === ch.number; });
    prevBtn.disabled = idx === 0;
    nextBtn.disabled = idx === DATA.chapters.length - 1;
  }

  function updateRailMeta(ch) {
    railMeta.textContent = 'Excerpt 1 of 1 · ' + ch.excerpt.words + ' / ' + ch.fullWords + ' words';
  }

  function renderReaderHead(ch) {
    chNum.textContent = pad2(ch.number);
    chScene.textContent = ch.scene;
    chSceneName.textContent = DATA.scenes[ch.scene].name;
    chTitle.textContent = ch.title;
    chDek.textContent = ch.dek;
    updateExcerptNote(ch);
  }

  /* ---------------------------------------------------------------------
     Trace / progress / cue following
     --------------------------------------------------------------------- */

  function drawTrace() {
    const width = 1200;
    const height = 48;
    const mid = height / 2;
    const pct = state.progress / 100;
    const amp = 2.5 + pct * 4.5 + (state.lineMode ? 1 : 0);
    const phase = state.reducing ? 0 : state.tracePhase;
    const points = [];

    for (let x = 0; x <= width; x += 12) {
      const t = x / width;
      const y = mid +
        Math.sin(t * Math.PI * 3 + phase) * amp * 0.5 +
        Math.sin(t * Math.PI * 9 - phase * 1.6) * amp * 0.2 +
        Math.sin(t * Math.PI * 23 + phase * 0.7) * amp * 0.07;
      points.push(x.toFixed(1) + ',' + y.toFixed(1));
    }
    traceLine.setAttribute('points', points.join(' '));
  }

  function updateProgress() {
    const doc = document.documentElement;
    const max = doc.scrollHeight - window.innerHeight;
    const pct = max > 0 ? Math.min(100, Math.max(0, Math.round((window.scrollY / max) * 100))) : 0;
    state.progress = pct;
    progress.setAttribute('aria-valuenow', String(pct));
    progressFill.style.width = pct + '%';
    sigPct.textContent = pct + '%';

    const activeRail = document.querySelector('.rail__item.is-active .rail__bar span');
    if (activeRail) activeRail.style.width = pct + '%';

    const key = state.cueIndex + ':' + pct;
    if (key !== state.lastTraceKey) {
      state.lastTraceKey = key;
      drawTrace();
    }
  }

  function markCurrentProse(paragraphEl) {
    Array.prototype.forEach.call(prose.querySelectorAll('p'), function (p) {
      p.classList.toggle('is-current', p === paragraphEl);
    });
  }

  function markCurrentLine(rowEl) {
    Array.prototype.forEach.call(lines.querySelectorAll('.line'), function (row) {
      row.classList.toggle('is-current', row === rowEl);
    });
  }

  function currentNode() {
    const threshold = state.lineMode ? 210 : 190;
    const nodes = state.lineMode
      ? Array.prototype.slice.call(lines.querySelectorAll('.line'))
      : Array.prototype.slice.call(prose.querySelectorAll('p'));
    if (!nodes.length) return null;

    // At the very bottom or top, pin the first/last node so the closing cue
    // (or opening cue) is reported even when the node is below the threshold.
    if (window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2) {
      return nodes[nodes.length - 1];
    }
    if (window.scrollY <= 1) return nodes[0];

    let current = nodes[0];
    for (let i = 0; i < nodes.length; i += 1) {
      if (nodes[i].getBoundingClientRect().top <= threshold) current = nodes[i];
      else break;
    }
    return current;
  }

  function updateFromScroll() {
    const node = currentNode();
    if (!node) return;
    const cue = Number(node.dataset.cue);
    if (cue !== state.cueIndex) setCue(cue);

    if (state.lineMode) markCurrentLine(node);
    else markCurrentProse(node);
    updateProgress();
  }

  let scrollScheduled = false;
  function onScroll() {
    if (scrollScheduled) return;
    scrollScheduled = true;
    window.requestAnimationFrame(function () {
      scrollScheduled = false;
      updateFromScroll();
    });
  }

  /* ---------------------------------------------------------------------
     Interactions
     --------------------------------------------------------------------- */

  function loadChapter(number, options) {
    const opts = options || {};
    const ch = DATA.chapters.find(function (c) { return c.number === number; });
    if (!ch) return;

    state.chapterId = ch.number;
    applyScene(ch.scene);

    renderReaderHead(ch);
    updateChapterNav(ch);

    if (state.lineMode) {
      renderLines(ch);
      prose.hidden = true;
      lines.hidden = false;
    } else {
      renderProse(ch);
      lines.hidden = true;
      prose.hidden = false;
    }

    renderGuide(ch);
    updateRailMeta(ch);
    footNote.textContent = 'Excerpt ends here. The full chapter remains in the manuscript body.';

    state.cueIndex = 0;
    state.washSide = 'a';
    Object.values(washes).forEach(function (w) { w.classList.remove('is-on'); });
    motifs.forEach(function (m) { m.classList.remove('is-on'); });
    setCue(0, true);

    updateProgress();
    window.requestAnimationFrame(updateFromScroll);

    if (opts.scrollToTop) {
      window.scrollTo({ top: 0, behavior: scrollBehavior() });
    }

    try {
      history.replaceState(null, '', '?ch=' + ch.number);
    } catch (err) {
      /* file:// or restricted contexts may reject replaceState; not fatal */
    }

    announce(
      'Chapter ' + pad2(ch.number) + ', ' + ch.title + '. Excerpt ' + ch.excerpt.words +
      ' words. ' + (state.lineMode ? 'Line mode on.' : 'Prose view.')
    );
  }

  function setLineMode(on) {
    if (state.lineMode === on) return;
    state.lineMode = on;
    lineToggle.setAttribute('aria-pressed', String(on));
    lineLabel.textContent = on ? 'Prose view' : 'Line mode';

    const ch = currentChapter();
    if (on) {
      renderLines(ch);
      prose.hidden = true;
      lines.hidden = false;
    } else {
      renderProse(ch);
      lines.hidden = true;
      prose.hidden = false;
    }

    state.cueIndex = 0;
    state.washSide = 'a';
    Object.values(washes).forEach(function (w) { w.classList.remove('is-on'); });
    motifs.forEach(function (m) { m.classList.remove('is-on'); });
    setCue(0, true);

    window.requestAnimationFrame(function () {
      updateFromScroll();
      updateProgress();
      if (state.lineMode) {
        lines.scrollIntoView({ block: 'start', behavior: scrollBehavior(), inline: 'nearest' });
      } else {
        prose.scrollIntoView({ block: 'start', behavior: scrollBehavior(), inline: 'nearest' });
      }
    });

    announce('Line mode ' + (on ? 'on' : 'off') + '. ' + ch.excerpt.words + ' words in ' +
      ch.excerpt.paragraphs.reduce(function (sum, p) { return sum + p.sentences.length; }, 0) + ' sentences.');
  }

  function setGuideOpen(open, options) {
    const opts = options || {};
    state.guideOpen = open;
    const desktop = desktopQuery.matches;

    guide.classList.toggle('is-open', open);
    layout.classList.toggle('is-guide-collapsed', !open && desktop);
    guideToggle.setAttribute('aria-expanded', String(open));
    guideToggle.setAttribute('aria-label', open ? 'Hide guide' : 'Show guide');

    if (open && !desktop) {
      window.setTimeout(function () { guideClose.focus(); }, 0);
    } else if (!open && !desktop && !opts.keepFocus) {
      guideToggle.focus();
    }
  }

  function goToCue(index) {
    const ch = currentChapter();
    if (!ch || index < 0 || index >= ch.cues.length) return;
    setCue(index);

    let target = null;
    if (state.lineMode) {
      target = Array.prototype.slice.call(lines.querySelectorAll('.line'))
        .filter(function (r) { return Number(r.dataset.cue) === index; })[0] || null;
    } else {
      target = Array.prototype.slice.call(prose.querySelectorAll('p'))
        .filter(function (p) { return Number(p.dataset.cue) === index; })[0] || null;
    }

    // Close the mobile sheet before moving focus, so focus never lands on a
    // hidden element.
    if (!desktopQuery.matches) setGuideOpen(false, { keepFocus: true });

    if (target) {
      // Align the target with the reading threshold so the cue readout and the
      // focused element agree (block: center would leave it below the threshold).
      target.scrollIntoView({ block: 'start', behavior: scrollBehavior() });
      target.focus({ preventScroll: true });
      if (state.lineMode) markCurrentLine(target);
      else markCurrentProse(target);
    }
    announce('Cue ' + pad2(index + 1) + ': ' + ch.cues[index].label);
  }

  function onKeyDown(event) {
    if (event.key === 'Escape' && state.guideOpen && !desktopQuery.matches) {
      event.preventDefault();
      setGuideOpen(false);
    }
  }

  /* ---------------------------------------------------------------------
     Init
     --------------------------------------------------------------------- */

  function init() {
    if (!DATA || !Array.isArray(DATA.chapters) || DATA.chapters.length === 0) {
      status.textContent = 'Prototype data failed to load. Check that data.js sits next to index.html.';
      return;
    }

    const params = new URLSearchParams(window.location.search);
    const requested = Number(params.get('ch'));
    const start = DATA.chapters.some(function (c) { return c.number === requested; })
      ? requested
      : DATA.chapters[0].number;

    const ch = DATA.chapters.find(function (c) { return c.number === start; });

    document.querySelectorAll('[data-chapter]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        loadChapter(Number(btn.dataset.chapter), { scrollToTop: true });
      });
    });

    lineToggle.addEventListener('click', function () { setLineMode(!state.lineMode); });
    guideToggle.addEventListener('click', function () { setGuideOpen(!state.guideOpen); });
    guideClose.addEventListener('click', function () { setGuideOpen(false); });
    prevBtn.addEventListener('click', function () {
      const idx = DATA.chapters.findIndex(function (c) { return c.number === state.chapterId; });
      if (idx > 0) loadChapter(DATA.chapters[idx - 1].number, { scrollToTop: true });
    });
    nextBtn.addEventListener('click', function () {
      const idx = DATA.chapters.findIndex(function (c) { return c.number === state.chapterId; });
      if (idx > 0) loadChapter(DATA.chapters[idx + 1].number, { scrollToTop: true });
    });

    document.querySelector('.skip-link').addEventListener('click', function () {
      window.requestAnimationFrame(function () {
        document.getElementById('reader').focus({ preventScroll: true });
      });
    });

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    document.addEventListener('keydown', onKeyDown);

    motionQuery.addEventListener('change', function (event) {
      state.reducing = event.matches;
      if (state.reducing) state.tracePhase = 0;
      drawTrace();
    });

    // Guide defaults: open as part of the desktop layout, closed as a sheet on small screens.
    state.guideOpen = desktopQuery.matches;
    setGuideOpen(state.guideOpen, { keepFocus: true });

    loadChapter(ch.number, { scrollToTop: false });

    // Persistent hum trace: slow ambient drift, paused for reduced motion / hidden tabs.
    window.setInterval(function () {
      if (state.reducing || document.hidden) return;
      state.tracePhase += 0.42;
      drawTrace();
    }, 420);

    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) drawTrace();
    });

    // Paint the first trace after layout settles.
    window.requestAnimationFrame(drawTrace);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();