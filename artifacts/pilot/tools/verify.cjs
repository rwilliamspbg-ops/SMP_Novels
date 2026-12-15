#!/usr/bin/env node
/**
 * Static verification + screenshot capture for artifacts/pilot.
 *
 * Starts a throwaway static server for artifacts/pilot, drives headless Chromium
 * with Playwright, and checks:
 *   - no console errors / page errors / failed requests / external network calls
 *   - no horizontal overflow at 360x640, 768x1024, 1440x900
 *   - responsive geometry (3-column desktop, single-column + guide sheet below 1081px)
 *   - reading progress and paragraph-level cue changes while scrolling
 *   - line mode via keyboard (sentence rows, cue tags, active row), and back to prose
 *   - guide open/close, Escape + focus return, cue jump
 *   - skip link focus
 *   - touch targets >= 44px, serif prose + mono labels
 *   - prefers-reduced-motion: instant transitions, no trace drift
 *   - file:// smoke test (still no network runtime dependencies)
 *
 * Captures the required 1440x900 + 360x640 screenshots for chapters 1, 4 and 12,
 * plus line-mode and mobile-guide supplementary shots.
 *
 * Usage: node tools/verify.cjs
 * Exit code 0 = all checks passed, 1 = failures.
 */
'use strict';

const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const path = require('path');
const { chromium } = require('playwright');

const PILOT = path.resolve(__dirname, '..');
const SHOTS = path.join(PILOT, 'screenshots');
const REPORT_JSON = path.join(PILOT, 'verification.json');
const REPORT_TXT = path.join(PILOT, 'verification-report.txt');

const REQUIRED_SIZES = [[1440, 900], [360, 640]];
const CHAPTERS = [1, 4, 12];
const WIDTHS = [[360, 640], [768, 1024], [1440, 900]];

const checks = [];
const screenshots = [];

function check(name, ok, detail) {
  checks.push({ name, ok: Boolean(ok), detail: detail == null ? '' : String(detail) });
  if (!ok) console.log('  FAIL  ' + name + (detail ? ' — ' + detail : ''));
  return ok;
}

function startServer() {
  const types = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.png': 'image/png',
    '.svg': 'image/svg+xml'
  };
  const server = http.createServer(function (req, res) {
    const pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
    const file = path.join(PILOT, pathname === '/' ? 'index.html' : pathname);
    if (!file.startsWith(PILOT)) {
      res.writeHead(403);
      res.end('forbidden');
      return;
    }
    fs.readFile(file, function (err, data) {
      if (err) {
        res.writeHead(404);
        res.end('not found');
        return;
      }
      res.writeHead(200, {
        'Content-Type': types[path.extname(file)] || 'application/octet-stream',
        'Cache-Control': 'no-store'
      });
      res.end(data);
    });
  });
  return new Promise(function (resolve, reject) {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', function () {
      resolve({ server: server, port: server.address().port });
    });
  });
}

async function newPage(browser, width, height, options) {
  const context = await browser.newContext(Object.assign({
    viewport: { width: width, height: height },
    deviceScaleFactor: 1,
    reducedMotion: 'no-preference'
  }, options || {}));
  const page = await context.newPage();
  const problems = [];
  const requests = [];
  page.on('console', function (msg) {
    if (msg.type() === 'error') problems.push('console: ' + msg.text());
  });
  page.on('pageerror', function (err) {
    problems.push('pageerror: ' + err.message);
  });
  page.on('request', function (req) {
    requests.push(req.url());
  });
  page.on('requestfailed', function (req) {
    problems.push('requestfailed: ' + req.url() + ' ' + (req.failure() ? req.failure().errorText : ''));
  });
  return { context: context, page: page, problems: problems, requests: requests };
}

function networkProblems(requests, allowHttpOrigin) {
  const bad = [];
  const origin = allowHttpOrigin ? new URL(allowHttpOrigin).origin : null;
  requests.forEach(function (url) {
    let parsed;
    try { parsed = new URL(url); } catch (e) { return; }
    if (parsed.protocol === 'data:' || parsed.protocol === 'file:') return;
    if (origin && parsed.origin === origin) return;
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      bad.push(url);
    }
  });
  return bad;
}

async function readMetrics(page, chapterNumber) {
  return page.evaluate(function (chapterNumber) {
    const box = function (sel) {
      const el = document.querySelector(sel);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return {
        x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height),
        right: Math.round(r.right), bottom: Math.round(r.bottom),
        display: cs.display, visibility: cs.visibility
      };
    };
    const visibleButtons = Array.prototype.slice.call(document.querySelectorAll('button'))
      .filter(function (el) {
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none';
      })
      .map(function (el) {
        const r = el.getBoundingClientRect();
        return {
          text: (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 32),
          w: Math.round(r.width), h: Math.round(r.height),
          small: r.width < 44 || r.height < 44
        };
      });
    const overflow = Array.prototype.slice.call(document.querySelectorAll('body *'))
      .filter(function (el) {
        if (el.closest('.scene')) return false;
        const cs = getComputedStyle(el);
        if (cs.position === 'fixed') return false;
        if (cs.overflowX === 'hidden' || cs.overflowX === 'clip') return false;
        if (el.scrollWidth > el.clientWidth + 2 && el.clientWidth > 0) {
          return Array.prototype.some.call(el.childNodes, function (n) {
            return n.nodeType === Node.TEXT_NODE && n.textContent.trim().length > 0;
          });
        }
        return false;
      })
      .slice(0, 10)
      .map(function (el) {
        return { tag: el.tagName, cls: String(el.className).slice(0, 40), sw: el.scrollWidth, cw: el.clientWidth };
      });

    const data = window.WALKTHROUGH;
    const ch = data.chapters.find(function (c) { return c.number === chapterNumber; }) || data.chapters[0];

    return {
      vw: window.innerWidth,
      vh: window.innerHeight,
      docSW: document.documentElement.scrollWidth,
      bodySW: document.body.scrollWidth,
      header: box('.topbar'),
      signal: box('.signal'),
      layout: box('.layout'),
      rail: box('.rail'),
      reader: box('.reader'),
      prose: box('.prose'),
      guide: box('.guide'),
      guideVisibility: getComputedStyle(document.querySelector('.guide')).visibility,
      guideOpen: document.querySelector('.guide').classList.contains('is-open'),
      guideExpanded: document.getElementById('guide-toggle').getAttribute('aria-expanded'),
      proseFont: getComputedStyle(document.querySelector('.prose')).fontFamily,
      monoFont: getComputedStyle(document.querySelector('.signal__item dt')).fontFamily,
      smallTargets: visibleButtons.filter(function (b) { return b.small; }),
      buttonCount: visibleButtons.length,
      overflow: overflow,
      lineRows: document.querySelectorAll('#lines .line').length,
      proseParas: document.querySelectorAll('#prose p').length,
      proseHidden: document.getElementById('prose').hidden,
      linesHidden: document.getElementById('lines').hidden,
      cue: document.getElementById('sig-cue').textContent,
      pct: document.getElementById('sig-pct').textContent,
      progressNow: Number(document.getElementById('progress').getAttribute('aria-valuenow')),
      motifOn: Array.prototype.slice.call(document.querySelectorAll('.motif.is-on')).map(function (m) { return m.dataset.motif; }),
      mask: getComputedStyle(document.querySelector('.scene__motif')).maskImage,
      dataCues: ch.cues.length,
      dataParagraphs: ch.excerpt.paragraphs.length,
      dataSentences: ch.excerpt.paragraphs.reduce(function (n, p) { return n + p.sentences.length; }, 0),
      activeRail: (document.querySelector('.rail__item.is-active') || {}).dataset ? document.querySelector('.rail__item.is-active').dataset.chapter : null
    };
  }, chapterNumber);
}

async function go(page, url) {
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1700); // let the 1.4s scene crossfade settle
}

async function scrollSamples(page, steps) {
  const samples = [];
  const max = await page.evaluate(function () {
    return document.documentElement.scrollHeight - window.innerHeight;
  });
  for (let i = 0; i <= steps; i += 1) {
    // 'instant' bypasses the CSS smooth-scroll so samples reflect final positions.
    await page.evaluate(function (y) { window.scrollTo({ top: y, behavior: 'instant' }); }, Math.round((max * i) / steps));
    await page.waitForTimeout(70);
    samples.push(await page.evaluate(function () {
      const active = document.querySelector('.motif.is-on');
      return {
        cue: document.getElementById('sig-cue').textContent,
        now: Number(document.getElementById('progress').getAttribute('aria-valuenow')),
        cueNum: parseInt(document.getElementById('sig-cue').textContent.slice(0, 2), 10),
        motif: active ? active.dataset.motif : null
      };
    }));
  }
  return samples;
}

async function checkLayout(label, m, problems, requests, base) {
  check(label + ': no horizontal overflow', m.docSW <= m.vw + 1 && m.bodySW <= m.vw + 1,
    'doc scrollWidth=' + m.docSW + ' viewport=' + m.vw);
  check(label + ': no overflowing text containers', m.overflow.length === 0,
    m.overflow.slice(0, 3).map(function (o) { return o.tag + '.' + o.cls + ' ' + o.sw + '>' + o.cw; }).join('; '));
  check(label + ': all visible controls are at least 44px', m.smallTargets.length === 0,
    m.smallTargets.slice(0, 3).map(function (b) { return b.text + ' ' + b.w + 'x' + b.h; }).join('; '));
  check(label + ': serif prose and mono labels applied',
    m.proseFont.indexOf('Georgia') >= 0 || /serif/i.test(m.proseFont) || /Iowan|Palatino|Times/i.test(m.proseFont),
    m.proseFont.slice(0, 70));
  check(label + ': mono labels use a mono stack', /monospace/.test(m.monoFont), m.monoFont.slice(0, 70));

  if (m.vw >= 1081) {
    check(label + ': desktop keeps rail/reader/guide columns separate',
      m.rail && m.reader && m.guide && m.rail.right <= m.reader.x + 1 && m.guide.x >= m.reader.right - 1,
      'rail.right=' + (m.rail && m.rail.right) + ' reader.x=' + (m.reader && m.reader.x) +
      ' guide.x=' + (m.guide && m.guide.x) + ' reader.right=' + (m.reader && m.reader.right));
    check(label + ': guide is visible on desktop', m.guideVisibility === 'visible' && m.guideExpanded === 'true',
      m.guideVisibility + ', aria-expanded=' + m.guideExpanded);
    check(label + ': motif is masked out of the reading column',
      m.mask && m.mask.indexOf('linear-gradient') >= 0, String(m.mask).slice(0, 80));
  } else {
    check(label + ': rail is replaced by the chapter row below 1081px',
      !m.rail || m.rail.w === 0, 'rail width=' + (m.rail && m.rail.w));
    check(label + ': guide is a closed sheet below 1081px',
      m.guideVisibility === 'hidden' && m.guideExpanded === 'false',
      m.guideVisibility + ', aria-expanded=' + m.guideExpanded);
    check(label + ': reader stays within the viewport width',
      m.reader && m.reader.x >= 0 && m.reader.right <= m.vw + 1 && m.prose.w <= 721,
      'reader=' + (m.reader && m.reader.x + '+' + (m.reader && m.reader.w)) + ' prose.w=' + (m.prose && m.prose.w));
  }
  check(label + ': no console/page errors', problems.length === 0, problems.slice(0, 3).join('; '));
  const bad = networkProblems(requests, base);
  check(label + ': no external network requests', bad.length === 0, bad.slice(0, 3).join('; '));
  return m;
}

async function capture(page, filename) {
  const target = path.join(SHOTS, filename);
  await page.screenshot({ path: target });
  screenshots.push({ file: path.relative(PILOT, target), viewport: null });
  return target;
}

// Independent provenance check: re-parse the manuscript bodies in Node and
// confirm data.js holds a contiguous, verbatim (whitespace-normalized) excerpt
// under the documented continuation-merge rule.
function normalizeSource(text) {
  const blocks = text.split(/\n\n/).map(function (b) { return b.trim(); }).filter(Boolean);
  const hasTerminal = function (value) {
    const trimmed = value.trim();
    return /[.!?";]$/.test(trimmed) || trimmed.endsWith(')') || trimmed.endsWith(']');
  };
  const out = [];
  for (const block of blocks) {
    if (out.length && !hasTerminal(out[out.length - 1]) && /^[a-z]/.test(block)) {
      out[out.length - 1] = out[out.length - 1] + ' ' + block;
    } else {
      out.push(block);
    }
  }
  return out;
}

const DATA = (function () {
  global.window = {};
  require(path.join(PILOT, 'data.js'));
  return global.window.WALKTHROUGH;
})();

function checkProvenance() {
  for (const ch of DATA.chapters) {
    const srcPath = path.resolve(PILOT, '..', '..', ch.source);
    const src = JSON.parse(fs.readFileSync(srcPath, 'utf8'));
    const sha = crypto.createHash('sha256').update(src.text).digest('hex');
    check('content: ch' + ch.number + ' source sha256 verified', sha === src.sha256, sha.slice(0, 16) + '…');

    const normalized = normalizeSource(src.text);
    const expected = normalized.slice(ch.excerpt.startPara, ch.excerpt.endPara + 1)
      .map(function (p) { return p.replace(/\s+/g, ' ').trim(); })
      .join('\n\n');
    const actual = ch.excerpt.paragraphs
      .map(function (p) { return p.text.replace(/\s+/g, ' ').trim(); })
      .join('\n\n');
    check('content: ch' + ch.number + ' excerpt is verbatim contiguous source text',
      actual === expected, ch.excerpt.words + ' words');

    check('content: ch' + ch.number + ' excerpt is short (< 75% of chapter)',
      ch.excerpt.words < ch.fullWords * 0.75, ch.excerpt.words + '/' + ch.fullWords + ' words');

    check('content: ch' + ch.number + ' cue paragraphs fall inside the excerpt',
      ch.cues.every(function (c) {
        return c.para >= ch.excerpt.startPara && c.para <= ch.excerpt.endPara;
      }), ch.cues.length + ' cues');

    const sentenceCount = ch.excerpt.paragraphs.reduce(function (n, p) { return n + p.sentences.length; }, 0);
    check('content: ch' + ch.number + ' sentence split is lossless',
      ch.excerpt.paragraphs.every(function (p) {
        return p.sentences.join(' ') === p.text.replace(/\s+/g, ' ').trim();
      }), sentenceCount + ' sentences');
  }
}

async function main() {
  fs.mkdirSync(SHOTS, { recursive: true });
  checkProvenance();
  const hosted = await startServer();
  const base = 'http://127.0.0.1:' + hosted.port + '/';
  const browser = await chromium.launch();

  try {
    // ---------------------------------------------------------------- screenshots
    console.log('\nScreenshots (required sizes + supplementary views)');
    for (const ch of CHAPTERS) {
      for (const [w, h] of REQUIRED_SIZES) {
        const ctx = await newPage(browser, w, h);
        await go(ctx.page, base + 'index.html?ch=' + ch);
        const m = await readMetrics(ctx.page, ch);
        const problems = ctx.problems.concat(networkProblems(ctx.requests, base));
        check('ch' + ch + ' ' + w + 'x' + h + ': loads clean for screenshot',
          problems.length === 0 && m.docSW <= w + 1, problems.slice(0, 2).join('; '));
        const file = 'ch' + String(ch).padStart(2, '0') + '-' + w + 'x' + h + '.png';
        await capture(ctx.page, file);
        screenshots[screenshots.length - 1].viewport = w + 'x' + h;
        await ctx.context.close();
      }
    }

    // Supplementary: line mode at desktop for each chapter.
    for (const ch of CHAPTERS) {
      const ctx = await newPage(browser, 1440, 900);
      await go(ctx.page, base + 'index.html?ch=' + ch);
      await ctx.page.click('#line-toggle');
      await ctx.page.waitForTimeout(400);
      await capture(ctx.page, 'ch' + String(ch).padStart(2, '0') + '-line-1440x900.png');
      await ctx.context.close();
    }

    // Supplementary: mobile guide sheet open.
    {
      const ctx = await newPage(browser, 360, 640);
      await go(ctx.page, base + 'index.html?ch=1');
      await ctx.page.click('#guide-toggle');
      await ctx.page.waitForTimeout(400);
      await capture(ctx.page, 'ch01-guide-360x640.png');
      await ctx.context.close();
    }

    // ---------------------------------------------------------------- layout/behaviour
    console.log('\nLayout + behaviour (3 chapters x 3 widths)');
    for (const ch of CHAPTERS) {
      for (const [w, h] of WIDTHS) {
        const label = 'ch' + ch + ' ' + w + 'x' + h;
        const ctx = await newPage(browser, w, h);
        await go(ctx.page, base + 'index.html?ch=' + ch);
        const problems = ctx.problems.slice();
        const m = await readMetrics(ctx.page, ch);
        await checkLayout(label, m, problems, ctx.requests, base);

        const dom = await ctx.page.evaluate(function (number) {
          const ch = window.WALKTHROUGH.chapters.find(function (c) { return c.number === number; });
          const ids = {};
          let duplicateIds = 0;
          document.querySelectorAll('[id]').forEach(function (node) {
            if (ids[node.id]) duplicateIds += 1;
            ids[node.id] = true;
          });
          return {
            paragraphs: Array.prototype.map.call(document.querySelectorAll('#prose p'), function (p) { return p.textContent; }),
            expected: ch.excerpt.paragraphs.map(function (p) { return p.text; }),
            duplicateIds: duplicateIds,
            unnamedButtons: Array.prototype.filter.call(document.querySelectorAll('button'), function (b) {
              return !(b.textContent.trim() || b.getAttribute('aria-label'));
            }).length,
            hasH1: !!document.querySelector('h1'),
            lang: document.documentElement.lang
          };
        }, ch);
        check(label + ': rendered prose exactly matches the excerpt data',
          dom.paragraphs.length === dom.expected.length && dom.paragraphs.every(function (t, i) { return t === dom.expected[i]; }),
          dom.paragraphs.length + '/' + dom.expected.length + ' paragraphs');
        check(label + ': no duplicate element IDs', dom.duplicateIds === 0, String(dom.duplicateIds));
        check(label + ': all buttons have accessible names', dom.unnamedButtons === 0, String(dom.unnamedButtons));
        check(label + ': article has an h1 and lang="en"', dom.hasH1 && dom.lang === 'en', dom.lang + '/' + dom.hasH1);

        check(label + ': prose renders the excerpt paragraphs', m.proseParas === m.dataParagraphs,
          m.proseParas + '/' + m.dataParagraphs);
        check(label + ': starts at cue 1 with the matching motif',
          /^01 ·/.test(m.cue) && m.motifOn.length === 1, m.cue + ' / ' + m.motifOn.join(','));

        const samples = await scrollSamples(ctx.page, 24);
        const distinctCues = new Set(samples.map(function (s) { return s.cue; }));
        check(label + ': scrolling produces paragraph-level cue changes', distinctCues.size >= 3,
          distinctCues.size + ' distinct cues: ' + Array.from(distinctCues).slice(0, 4).join(' | '));
        const chapterData = DATA.chapters.find(function (c) { return c.number === ch; });
        const motifMismatch = samples.filter(function (s) {
          const cue = chapterData.cues[s.cueNum - 1];
          return !cue || s.motif !== cue.motif;
        });
        check(label + ': active motif matches the active cue throughout scrolling',
          motifMismatch.length === 0,
          motifMismatch.length + ' mismatch(es); first: ' + JSON.stringify(motifMismatch[0] || null));

        const palette = await ctx.page.evaluate(function (number) {
          const target = window.WALKTHROUGH.chapters.find(function (c) { return c.number === number; });
          const cs = getComputedStyle(document.documentElement);
          return {
            bg: cs.getPropertyValue('--scene-bg').trim(),
            ink: cs.getPropertyValue('--scene-ink').trim(),
            expectedBg: window.WALKTHROUGH.scenes[target.scene].bg,
            expectedInk: window.WALKTHROUGH.scenes[target.scene].ink
          };
        }, ch);
        check(label + ': scene palette is applied from data',
          palette.bg === palette.expectedBg && palette.ink === palette.expectedInk,
          palette.bg + ' / ' + palette.ink);

        const last = samples[samples.length - 1];
        check(label + ': ends on the final cue and 100% progress',
          last.cue.indexOf('0' + m.dataCues) === 0 && last.now === 100,
          last.cue + ' / progress ' + last.now);
        check(label + ': progress starts at 0%', samples[0].now === 0, 'progress ' + samples[0].now);

        // Line mode via keyboard.
        await ctx.page.focus('#line-toggle');
        await ctx.page.keyboard.press('Enter');
        await ctx.page.waitForTimeout(250);
        const lm = await ctx.page.evaluate(function (expected) {
          return {
            pressed: document.getElementById('line-toggle').getAttribute('aria-pressed'),
            proseHidden: document.getElementById('prose').hidden,
            linesHidden: document.getElementById('lines').hidden,
            rows: document.querySelectorAll('#lines .line').length,
            total: expected.sentences,
            tagged: document.querySelectorAll('#lines .line__cue:not([hidden])').length,
            current: document.querySelectorAll('#lines .line.is-current').length,
            cues: window.WALKTHROUGH.chapters.find(function (c) { return c.number === expected.number; }).cues.length
          };
        }, { number: ch, sentences: m.dataSentences });
        check(label + ': line mode toggles on with Enter', lm.pressed === 'true' && lm.proseHidden && !lm.linesHidden,
          'pressed=' + lm.pressed + ' proseHidden=' + lm.proseHidden + ' linesHidden=' + lm.linesHidden);
        check(label + ': line mode renders one row per sentence', lm.rows === lm.total, lm.rows + '/' + lm.total);
        check(label + ': line mode marks cue starts', lm.tagged >= lm.cues, lm.tagged + ' tagged rows / ' + lm.cues + ' cues');
        check(label + ': line mode has a single active row', lm.current === 1, 'active=' + lm.current);

        const lineText = await ctx.page.evaluate(function () {
          return Array.prototype.map.call(document.querySelectorAll('#lines .line__text'), function (el) {
            return el.textContent;
          }).join(' ');
        });
        const expectedLines = await ctx.page.evaluate(function (number) {
          const ch = window.WALKTHROUGH.chapters.find(function (c) { return c.number === number; });
          return ch.excerpt.paragraphs.map(function (p) { return p.sentences.join(' '); }).join(' ');
        }, ch);
        check(label + ': line mode preserves every sentence exactly',
          lineText === expectedLines, lineText.length + '/' + expectedLines.length + ' characters');

        await ctx.page.focus('#line-toggle');
        await ctx.page.keyboard.press('Enter');
        await ctx.page.waitForTimeout(250);
        const back = await ctx.page.evaluate(function () {
          return {
            pressed: document.getElementById('line-toggle').getAttribute('aria-pressed'),
            proseHidden: document.getElementById('prose').hidden,
            linesHidden: document.getElementById('lines').hidden,
            paras: document.querySelectorAll('#prose p').length
          };
        });
        check(label + ': line mode toggles back to prose with Enter',
          back.pressed === 'false' && !back.proseHidden && back.linesHidden && back.paras === m.dataParagraphs,
          'pressed=' + back.pressed + ' paras=' + back.paras);

        // Guide sheet on mobile, Escape + focus return.
        if (w < 1081) {
          await ctx.page.focus('#guide-toggle');
          await ctx.page.keyboard.press('Enter');
          await ctx.page.waitForTimeout(350);
          const opened = await ctx.page.evaluate(function () {
            const g = document.getElementById('guide');
            const r = g.getBoundingClientRect();
            return {
              expanded: document.getElementById('guide-toggle').getAttribute('aria-expanded'),
              open: g.classList.contains('is-open'),
              visibility: getComputedStyle(g).visibility,
              active: document.activeElement.id,
              bottom: Math.round(r.bottom),
              top: Math.round(r.top)
            };
          });
          check(label + ': guide opens with Enter and moves focus to Close',
            opened.expanded === 'true' && opened.open && opened.visibility === 'visible' && opened.active === 'guide-close',
            JSON.stringify(opened));
          check(label + ': open guide sheet stays inside the viewport',
            opened.top >= 0 && opened.bottom <= h + 1, 'top=' + opened.top + ' bottom=' + opened.bottom + ' viewport=' + h);

          await ctx.page.keyboard.press('Escape');
          await ctx.page.waitForTimeout(350);
          const closed = await ctx.page.evaluate(function () {
            return {
              expanded: document.getElementById('guide-toggle').getAttribute('aria-expanded'),
              open: document.getElementById('guide').classList.contains('is-open'),
              visibility: getComputedStyle(document.getElementById('guide')).visibility,
              active: document.activeElement.id
            };
          });
          check(label + ': Escape closes the guide and returns focus to the toggle',
            closed.expanded === 'false' && !closed.open && closed.visibility === 'hidden' && closed.active === 'guide-toggle',
            JSON.stringify(closed));
        } else {
          await ctx.page.focus('#guide-toggle');
          await ctx.page.keyboard.press('Enter');
          await ctx.page.waitForTimeout(250);
          const collapsed = await ctx.page.evaluate(function () {
            return {
              expanded: document.getElementById('guide-toggle').getAttribute('aria-expanded'),
              display: getComputedStyle(document.getElementById('guide')).display
            };
          });
          check(label + ': Guide toggle collapses the desktop panel',
            collapsed.expanded === 'false' && collapsed.display === 'none', JSON.stringify(collapsed));
          await ctx.page.focus('#guide-toggle');
          await ctx.page.keyboard.press('Enter');
          await ctx.page.waitForTimeout(250);
          const restored = await ctx.page.evaluate(function () {
            return {
              expanded: document.getElementById('guide-toggle').getAttribute('aria-expanded'),
              visibility: getComputedStyle(document.getElementById('guide')).visibility
            };
          });
          check(label + ': Guide toggle restores the desktop panel',
            restored.expanded === 'true' && restored.visibility === 'visible', JSON.stringify(restored));
        }

        // Skip link.
        await ctx.page.focus('.skip-link');
        await ctx.page.keyboard.press('Enter');
        await ctx.page.waitForTimeout(150);
        const skip = await ctx.page.evaluate(function () { return document.activeElement.id; });
        check(label + ': skip link moves focus to the reader', skip === 'reader', 'activeElement=' + skip);

        // Cue jump from the guide (desktop).
        if (w >= 1081) {
          await ctx.page.evaluate(function () {
            const btn = document.querySelector('.cue[data-cue-index="3"]');
            if (btn) btn.click();
          });
          await ctx.page.waitForTimeout(1800);
          const jumped = await ctx.page.evaluate(function () {
            return {
              cue: document.getElementById('sig-cue').textContent,
              focused: document.activeElement && document.activeElement.tagName,
              current: document.querySelectorAll('.prose p.is-current').length
            };
          });
          check(label + ': cue map jumps to cue 4 and marks the paragraph',
            jumped.cue.indexOf('04 ·') === 0 && jumped.current === 1,
            jumped.cue + ' / current=' + jumped.current + ' / focused=' + jumped.focused);
        }

        check(label + ': still no console/page errors after interactions', problems.length === 0,
          problems.slice(0, 3).join('; '));
        check(label + ': still no external requests', networkProblems(ctx.requests, base).length === 0,
          networkProblems(ctx.requests, base).slice(0, 3).join('; '));

        await ctx.context.close();
      }
    }

    // ---------------------------------------------------------------- reduced motion
    console.log('\nReduced motion');
    {
      const ctx = await newPage(browser, 1440, 900, { reducedMotion: 'reduce' });
      await go(ctx.page, base + 'index.html?ch=1');
      const before = await ctx.page.evaluate(function () {
        return {
          motifDuration: getComputedStyle(document.querySelector('.motif')).transitionDuration,
          washDuration: getComputedStyle(document.querySelector('.scene__wash')).transitionDuration,
          scrollBehavior: getComputedStyle(document.documentElement).scrollBehavior,
          points: document.getElementById('trace-line').getAttribute('points')
        };
      });
      await ctx.page.waitForTimeout(1200);
      const after = await ctx.page.evaluate(function () {
        return {
          points: document.getElementById('trace-line').getAttribute('points'),
          cue: document.getElementById('sig-cue').textContent
        };
      });
      check('reduced motion: scene/wash transitions are instant',
        parseFloat(before.motifDuration) < 1 && parseFloat(before.washDuration) < 1,
        before.motifDuration + ' / ' + before.washDuration);
      check('reduced motion: no smooth scrolling', before.scrollBehavior === 'auto', before.scrollBehavior);
      check('reduced motion: hum trace does not drift', before.points === after.points,
        before.points === after.points ? 'stable' : 'drifted');
      check('reduced motion: page still renders cues and prose',
        /^01 ·/.test(after.cue) && (await ctx.page.evaluate(function () { return document.querySelectorAll('#prose p').length; })) > 0,
        after.cue);
      check('reduced motion: no console/page errors', ctx.problems.length === 0, ctx.problems.slice(0, 2).join('; '));
      await ctx.context.close();
    }

    // ---------------------------------------------------------------- file:// smoke
    console.log('\nfile:// smoke test');
    {
      const fileUrl = 'file://' + path.join(PILOT, 'index.html') + '?ch=12';
      const ctx = await newPage(browser, 1280, 900);
      await ctx.page.goto(fileUrl, { waitUntil: 'load' });
      await ctx.page.waitForTimeout(1200);
      const file = await ctx.page.evaluate(function () {
        return {
          paras: document.querySelectorAll('#prose p').length,
          cue: document.getElementById('sig-cue').textContent,
          title: document.title
        };
      });
      const external = networkProblems(ctx.requests, null).filter(function (u) {
        return /^https?:/i.test(u);
      });
      check('file:// renders chapter 12 excerpt', file.paras === 7 && /^01 ·/.test(file.cue), JSON.stringify(file));
      check('file:// has no page errors', ctx.problems.length === 0, ctx.problems.slice(0, 2).join('; '));
      check('file:// makes no http(s) requests', external.length === 0, external.slice(0, 3).join('; '));
      await ctx.context.close();
    }
  } finally {
    await browser.close();
    hosted.server.close();
  }

  const failed = checks.filter(function (c) { return !c.ok; });
  const report = {
    generatedAt: new Date().toISOString(),
    artifact: 'artifacts/pilot',
    summary: { total: checks.length, passed: checks.length - failed.length, failed: failed.length },
    failures: failed,
    screenshots: screenshots,
    checks: checks
  };
  fs.writeFileSync(REPORT_JSON, JSON.stringify(report, null, 2));

  const lines = [];
  lines.push('The Hum — pilot verification report');
  lines.push('Generated: ' + report.generatedAt);
  lines.push('Checks: ' + report.summary.total + ' total, ' + report.summary.passed + ' passed, ' + report.summary.failed + ' failed');
  lines.push('');
  checks.forEach(function (c) {
    lines.push((c.ok ? 'PASS' : 'FAIL') + '  ' + c.name + (c.detail ? '  —  ' + c.detail : ''));
  });
  lines.push('');
  lines.push('Screenshots:');
  screenshots.forEach(function (s) { lines.push('  ' + s.file + (s.viewport ? '  (' + s.viewport + ')' : '')); });
  fs.writeFileSync(REPORT_TXT, lines.join('\n') + '\n');

  console.log('\n' + (failed.length === 0 ? 'ALL CHECKS PASSED' : failed.length + ' CHECK(S) FAILED') +
    ' — ' + (checks.length - failed.length) + '/' + checks.length);
  if (failed.length) {
    failed.forEach(function (c) { console.log('  - ' + c.name + (c.detail ? ' — ' + c.detail : '')); });
  }
  console.log('Report: ' + path.relative(process.cwd(), REPORT_JSON));
  process.exit(failed.length === 0 ? 0 : 1);
}

main().catch(function (err) {
  console.error(err);
  process.exit(1);
});