/**
 * Accessibility helper: live announcements, reduced-motion preference, and
 * focus movement after view changes. Native <dialog> supplies focus trapping.
 */

export class A11y {
  constructor(root, liveRegion) {
    this.root = root;
    this.live = liveRegion;
    this.query = window.matchMedia('(prefers-reduced-motion: reduce)');
    this.reduceMotion = this.query.matches;
    this.apply(this.reduceMotion);
    if (typeof this.query.addEventListener === 'function') {
      this.query.addEventListener('change', (event) => this.apply(event.matches));
    } else if (typeof this.query.addListener === 'function') {
      this.query.addListener((event) => this.apply(event.matches));
    }
  }

  apply(enabled) {
    this.reduceMotion = Boolean(enabled);
    document.documentElement.classList.toggle('reduce-motion', this.reduceMotion);
  }

  setReduceMotion(enabled) {
    this.apply(enabled);
  }

  announce(message) {
    if (!this.live || !message) return;
    this.live.textContent = '';
    window.setTimeout(() => {
      this.live.textContent = message;
    }, 40);
  }

  focusHeading(heading) {
    if (!heading) return;
    if (!heading.hasAttribute('tabindex')) heading.setAttribute('tabindex', '-1');
    heading.focus({ preventScroll: true });
  }
}