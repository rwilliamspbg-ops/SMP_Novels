'use strict';

/**
 * Legacy URL redirects for the one-surface consolidation (Phase 0).
 *
 * `/walkthrough/` and `/visual-novel/` are static shells that are being
 * folded into `/novel/`. While the consolidation is in flight these URLs are
 * permanently moved to the matching read/play view. Everything is opt-in:
 * nothing redirects unless LEGACY_REDIRECTS=1 is set in the environment.
 *
 * The redirect targets are fixed; query strings and hashes are dropped.
 */

const LEGACY_REDIRECTS = Object.freeze([
  ['/walkthrough', '/novel/?mode=read'],
  ['/visual-novel', '/novel/?mode=visual']
]);

/**
 * Return the canonical /novel/ target for a legacy pathname, or null.
 *
 * Matches the exact legacy path and every subpath under it, so both
 * `/walkthrough` and `/walkthrough/chapter-1` redirect. Paths that merely
 * start with the same letters (`/walkthrough-archive`) do not.
 *
 * @param {string} pathname - URL pathname (or URL-ish string); query/hash ignored.
 * @returns {string|null}
 */
function legacyRedirectTarget(pathname) {
  if (typeof pathname !== 'string') return null;

  // Accept a URL-ish string too: drop the query and fragment before matching
  // so the redirect never inherits them (the target is fixed).
  const path = pathname.split('#')[0].split('?')[0];
  if (path.length === 0) return null;

  for (const [prefix, target] of LEGACY_REDIRECTS) {
    if (path === prefix || path.startsWith(`${prefix}/`)) return target;
  }
  return null;
}

/**
 * True only when the operator explicitly opted in.
 *
 * @param {NodeJS.ProcessEnv | Record<string, string | undefined>} [env]
 * @returns {boolean}
 */
function isLegacyRedirectEnabled(env = process.env) {
  return Boolean(env) && env.LEGACY_REDIRECTS === '1';
}

module.exports = { legacyRedirectTarget, isLegacyRedirectEnabled };