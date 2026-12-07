/*
 * Cognoscent Echo — onboarding (about dialog + skippable guided tour)
 *
 * Loaded before app.js. Exposes a small global so the reader can start the
 * story tour from the rail without circular dependencies.
 */
(function () {
  'use strict';

  const WELCOME_KEY = 'cognoscent.tour.welcome.v1';

  const TOUR_STEPS = {
    landing: [
      {
        target: '#landing-title',
        title: 'Welcome to Cognoscent Echo',
        body: 'This is an interactive narrative prototype: a branching story in the Aegis Core, a local training toy, and a sandboxed browser lab.'
      },
      {
        target: '#start-demo',
        title: 'Start Demo',
        body: 'Start Demo enters the reader at your current chapter. On a first run it asks you to create a reader account so progress can be saved.'
      },
      {
        target: '#landing-manuscript',
        title: 'Read the manuscript',
        body: 'The manuscript is the full 40-entry novel. The reader is the interactive index; THE_COGNOSCENT_ECHO.pdf is the complete text in one file.'
      },
      {
        target: '#about-button',
        title: 'What is this?',
        body: 'Use What is this? any time for a plain-language summary of the story, the sandbox, the manuscript, and how progress is stored.'
      }
    ],
    story: [
      {
        target: '#story-text',
        title: 'Read the story',
        body: 'The reader shows the current chapter. Your choices are recorded server-side, so progress survives a reload.'
      },
      {
        target: '#choices-container',
        title: 'Choose your path',
        body: 'Each choice advances the graph. Some chapters are terminals: this path ends there, and Restart starts another branch.'
      },
      {
        target: '#progress-panel',
        title: 'Your chapter map',
        body: 'The map shows where you are, what is next, and which chapters are still locked. It adapts to the graph the server serves.'
      },
      {
        target: '#view-manuscript',
        title: 'Read the manuscript',
        body: 'The Manuscript view opens the full 40-entry reader. The PDF link in the top bar opens the complete novel in a new tab.'
      }
    ]
  };

  const $ = (id) => document.getElementById(id);

  let callbacks = {};
  let steps = [];
  let index = 0;
  let open = false;
  let lastFocused = null;
  let positionToken = 0;

  const tour = () => $('tour');
  const card = () => $('tour-card');
  const spotlight = () => $('tour-spotlight');

  function prefersReducedMotion() {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  function readWelcomeDismissed() {
    try {
      return window.localStorage.getItem(WELCOME_KEY) === '1';
    } catch {
      return false;
    }
  }

  function markWelcomeDismissed() {
    try {
      window.localStorage.setItem(WELCOME_KEY, '1');
    } catch {
      // Private browsing can block storage; the prompt still works for this visit.
    }
    const prompt = $('tour-prompt');
    if (prompt) prompt.hidden = true;
  }

  function focusablesInside(container) {
    return Array.from(container.querySelectorAll(
      'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
    )).filter((element) => element.getClientRects().length > 0);
  }

  function trapTab(event) {
    const items = focusablesInside(card());
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;

    if (event.shiftKey && (active === first || !card().contains(active))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (active === last || !card().contains(active))) {
      event.preventDefault();
      first.focus();
    }
  }

  function onKeydown(event) {
    if (!open) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closeTour('escape');
      return;
    }
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      nextStep();
      return;
    }
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      backStep();
      return;
    }
    if (event.key === 'Tab') trapTab(event);
  }

  function onScrollOrResize() {
    if (!open) return;
    positionSpotlight({ scroll: false });
  }

  function positionSpotlight(options = {}) {
    const token = ++positionToken;
    const step = steps[index];
    const target = step ? document.querySelector(step.target) : null;
    const reduce = prefersReducedMotion();

    if (!target || !target.getClientRects().length) {
      spotlight().hidden = true;
      return;
    }

    if (options.scroll !== false) {
      target.scrollIntoView({
        block: 'center',
        inline: 'center',
        behavior: reduce ? 'auto' : 'smooth'
      });
    }

    window.setTimeout(() => {
      if (token !== positionToken || !open) return;
      const rect = target.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2) {
        spotlight().hidden = true;
        return;
      }
      const node = spotlight();
      node.hidden = false;
      node.style.left = `${Math.max(0, rect.left - 6)}px`;
      node.style.top = `${Math.max(0, rect.top - 6)}px`;
      node.style.width = `${Math.min(window.innerWidth, rect.width + 12)}px`;
      node.style.height = `${Math.min(window.innerHeight, rect.height + 12)}px`;
      positionCard(rect);
    }, reduce ? 0 : 380);
  }

  function positionCard(targetRect) {
    const node = card();
    if (!node) return;
    const cardRect = node.getBoundingClientRect();
    const viewportHeight = window.innerHeight;
    if (viewportHeight < 560) {
      node.style.top = 'auto';
      node.style.bottom = '12px';
      return;
    }
    const spaceBelow = viewportHeight - targetRect.bottom - 24;
    if (spaceBelow < cardRect.height + 24 && targetRect.top > cardRect.height + 24) {
      node.style.top = `${Math.max(12, targetRect.top - cardRect.height - 24)}px`;
      node.style.bottom = 'auto';
    } else {
      node.style.top = 'auto';
      node.style.bottom = '16px';
    }
  }

  function focusPrimary() {
    const finish = $('tour-finish');
    const next = $('tour-next');
    const target = index === steps.length - 1 ? finish : next;
    if (target && !target.hidden) {
      target.focus({ preventScroll: true });
    } else {
      const node = card();
      if (node) node.focus({ preventScroll: true });
    }
  }

  function renderStep() {
    const step = steps[index];
    if (!step) return;

    $('tour-title').textContent = step.title;
    $('tour-body').textContent = step.body;
    $('tour-step').textContent = `Step ${index + 1} of ${steps.length}`;

    const back = $('tour-back');
    const next = $('tour-next');
    const finish = $('tour-finish');
    back.hidden = index === 0;
    next.hidden = index === steps.length - 1;
    finish.hidden = index !== steps.length - 1;

    const dots = $('tour-dots');
    dots.replaceChildren();
    steps.forEach((_, dotIndex) => {
      const dot = document.createElement('span');
      dot.className = `tour-dot${dotIndex === index ? ' is-current' : ''}`;
      dots.append(dot);
    });

    positionSpotlight();
    focusPrimary();
  }

  function nextStep() {
    if (index < steps.length - 1) {
      index += 1;
      renderStep();
    }
  }

  function backStep() {
    if (index > 0) {
      index -= 1;
      renderStep();
    }
  }

  function closeTour(reason) {
    if (!open) return;
    open = false;
    positionToken += 1;
    const node = tour();
    if (node) node.hidden = true;
    document.body.classList.remove('tour-open');
    document.removeEventListener('keydown', onKeydown, true);
    window.removeEventListener('scroll', onScrollOrResize, true);
    window.removeEventListener('resize', onScrollOrResize, true);
    spotlight().hidden = true;
    const nodeCard = card();
    if (nodeCard) {
      nodeCard.style.top = '';
      nodeCard.style.bottom = '';
    }

    if (lastFocused && typeof lastFocused.focus === 'function') {
      lastFocused.focus({ preventScroll: true });
    }

    if (reason) {
      markWelcomeDismissed();
      if (typeof callbacks.onTourDismissed === 'function') callbacks.onTourDismissed(reason);
    }
  }

  function openTour(context) {
    const available = TOUR_STEPS[context] || TOUR_STEPS.landing;
    steps = available.filter((step) => {
      const target = document.querySelector(step.target);
      return Boolean(target && target.getClientRects().length > 0);
    });
    if (!steps.length) return false;

    open = true;
    index = 0;
    lastFocused = document.activeElement;
    const node = tour();
    if (node) node.hidden = false;
    document.body.classList.add('tour-open');
    document.addEventListener('keydown', onKeydown, true);
    window.addEventListener('scroll', onScrollOrResize, true);
    window.addEventListener('resize', onScrollOrResize, true);
    renderStep();
    return true;
  }

  function openAbout() {
    const dialog = $('about-dialog');
    if (!dialog) return;
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
      dialog.setAttribute('role', 'dialog');
      dialog.setAttribute('aria-modal', 'true');
    }
    const close = $('about-close');
    if (close) close.focus();
  }

  function closeAbout() {
    const dialog = $('about-dialog');
    if (!dialog) return;
    if (typeof dialog.close === 'function' && dialog.open) dialog.close();
    else dialog.removeAttribute('open');
  }

  function init(options) {
    callbacks = options || {};

    if (readWelcomeDismissed()) {
      const prompt = $('tour-prompt');
      if (prompt) prompt.hidden = true;
    }

    document.querySelectorAll('[data-tour]').forEach((button) => {
      button.addEventListener('click', () => {
        openTour(button.dataset.tour || 'landing');
      });
    });

    const dismiss = $('tour-dismiss');
    if (dismiss) dismiss.addEventListener('click', markWelcomeDismissed);

    const requestView = callbacks.onRequestView;
    if (requestView) {
      const manuscript = $('landing-manuscript');
      if (manuscript) manuscript.addEventListener('click', () => requestView('manuscript'));
      const sandbox = $('landing-sandbox');
      if (sandbox) sandbox.addEventListener('click', () => requestView('sandbox'));
      const strip = $('strip-manuscript');
      if (strip) strip.addEventListener('click', () => requestView('manuscript'));
    }
    const startDemo = callbacks.onStartDemo;
    if (startDemo) {
      const start = $('start-demo');
      if (start) start.addEventListener('click', startDemo);
    }

    const next = $('tour-next');
    const back = $('tour-back');
    const finish = $('tour-finish');
    const skip = document.querySelector('[data-tour-skip]');
    const backdrop = document.querySelector('[data-tour-backdrop]');

    if (next) next.addEventListener('click', nextStep);
    if (back) back.addEventListener('click', backStep);
    if (finish) finish.addEventListener('click', () => closeTour('finish'));
    if (skip) skip.addEventListener('click', () => closeTour('skip'));
    if (backdrop) backdrop.addEventListener('click', () => closeTour('backdrop'));

    const aboutButton = $('about-button');
    if (aboutButton) aboutButton.addEventListener('click', openAbout);
    const aboutClose = $('about-close');
    if (aboutClose) aboutClose.addEventListener('click', closeAbout);
    const aboutDone = $('about-done');
    if (aboutDone) aboutDone.addEventListener('click', closeAbout);

    const dialog = $('about-dialog');
    if (dialog) {
      dialog.addEventListener('click', (event) => {
        if (event.target === dialog) closeAbout();
      });
      dialog.addEventListener('close', () => {
        const about = $('about-button');
        if (about) about.focus();
      });
    }
  }

  window.CognoscentOnboarding = {
    init,
    openTour,
    isOpen: () => open
  };
})();