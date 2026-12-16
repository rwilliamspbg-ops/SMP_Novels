/**
 * Accessibility helpers: reduced-motion preference, focus/live-region
 * announcements, and a class on <html> for CSS to consume.
 */

export class A11y {
  constructor(root = document.documentElement, announceEl = null) {
    this.root = root || document.documentElement;
    this.announceEl = announceEl;
    this.reduceMotion = this.readPrefersReducedMotion();
    this.listeners = new Set();
  }

  readPrefersReducedMotion() {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  setReduceMotion(value) {
    this.reduceMotion = value === 'on' || (value !== 'off' && this.readPrefersReducedMotion());
    this.apply();
    return this.reduceMotion;
  }

  apply() {
    if (!this.root) return;
    this.root.classList.toggle('reduce-motion', Boolean(this.reduceMotion));
    if (this.announceEl) this.announceEl.hidden = false;
  }

  onChange(listener) {
    this.listeners.add(listener);
    if (typeof window !== 'undefined' && window.matchMedia) {
      const query = window.matchMedia('(prefers-reduced-motion: reduce)');
      const handler = (event) => {
        this.reduceMotion = event.matches;
        this.apply();
        listener(this.reduceMotion);
      };
      if (query.addEventListener) query.addEventListener('change', handler);
      else if (query.addListener) query.addListener(handler);
    }
    return () => this.listeners.delete(listener);
  }

  announce(message) {
    if (!this.announceEl) return;
    this.announceEl.textContent = '';
    window.setTimeout(() => {
      this.announceEl.textContent = String(message || '');
    }, 30);
  }
}