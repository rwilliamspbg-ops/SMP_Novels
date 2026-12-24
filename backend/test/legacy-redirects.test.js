'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  legacyRedirectTarget,
  isLegacyRedirectEnabled
} = require('../src/legacy-redirects');

const READ_TARGET = '/novel/?mode=read';
const VISUAL_TARGET = '/novel/?mode=visual';

test('legacyRedirectTarget maps /walkthrough and subpaths to read mode', async (t) => {
  const cases = [
    '/walkthrough',
    '/walkthrough/',
    '/walkthrough/chapter-1',
    '/walkthrough/anything/at/all'
  ];

  for (const pathname of cases) {
    await t.test(pathname, () => {
      assert.equal(legacyRedirectTarget(pathname), READ_TARGET);
    });
  }
});

test('legacyRedirectTarget maps /visual-novel and subpaths to visual mode', async (t) => {
  const cases = [
    '/visual-novel',
    '/visual-novel/',
    '/visual-novel/chapter-1',
    '/visual-novel/anything/at/all'
  ];

  for (const pathname of cases) {
    await t.test(pathname, () => {
      assert.equal(legacyRedirectTarget(pathname), VISUAL_TARGET);
    });
  }
});

test('legacyRedirectTarget returns null for non-legacy paths', () => {
  const nonLegacy = [
    '/',
    '/novel/',
    '/novel/?mode=read',
    '/api/walkthrough',
    '/api/visual-novel',
    '/walkthrough-archive',
    '/walkthroughs',
    '/walkthroughX',
    '/visual-novel-archive',
    '/visualnovel',
    '/Walkthrough',
    '/visual-novelX'
  ];

  for (const pathname of nonLegacy) {
    assert.equal(legacyRedirectTarget(pathname), null, pathname);
  }
});

test('legacyRedirectTarget ignores query strings and fragments', () => {
  assert.equal(legacyRedirectTarget('/walkthrough?chapter=2'), READ_TARGET);
  assert.equal(legacyRedirectTarget('/walkthrough/#intro'), READ_TARGET);
  assert.equal(legacyRedirectTarget('/walkthrough/chapter-2?x=1#y'), READ_TARGET);
  assert.equal(legacyRedirectTarget('/visual-novel/?a=b#c'), VISUAL_TARGET);
});

test('legacyRedirectTarget returns null for empty or non-string input', () => {
  assert.equal(legacyRedirectTarget(''), null);
  assert.equal(legacyRedirectTarget(null), null);
  assert.equal(legacyRedirectTarget(undefined), null);
  assert.equal(legacyRedirectTarget(42), null);
});

test('isLegacyRedirectEnabled is true only for LEGACY_REDIRECTS=1', () => {
  assert.equal(isLegacyRedirectEnabled({ LEGACY_REDIRECTS: '1' }), true);
  assert.equal(isLegacyRedirectEnabled({ LEGACY_REDIRECTS: '0' }), false);
  assert.equal(isLegacyRedirectEnabled({ LEGACY_REDIRECTS: 'true' }), false);
  assert.equal(isLegacyRedirectEnabled({ LEGACY_REDIRECTS: '' }), false);
  assert.equal(isLegacyRedirectEnabled({}), false);
  assert.equal(isLegacyRedirectEnabled(Object.create(null)), false);
});

test('isLegacyRedirectEnabled defaults to process.env', () => {
  const previous = process.env.LEGACY_REDIRECTS;

  try {
    delete process.env.LEGACY_REDIRECTS;
    assert.equal(isLegacyRedirectEnabled(), false);

    process.env.LEGACY_REDIRECTS = '1';
    assert.equal(isLegacyRedirectEnabled(), true);

    process.env.LEGACY_REDIRECTS = '0';
    assert.equal(isLegacyRedirectEnabled(), false);
  } finally {
    if (previous === undefined) delete process.env.LEGACY_REDIRECTS;
    else process.env.LEGACY_REDIRECTS = previous;
  }
});