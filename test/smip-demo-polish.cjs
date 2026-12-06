const http = require('http');
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..', 'frontend', 'smip-demo');
const mime = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript' };

function startServer() {
  const server = http.createServer((req, res) => {
    const urlPath = req.url === '/' ? '/index.html' : req.url.split('?')[0];
    const file = path.join(root, '.' + urlPath);
    fs.readFile(file, (err, data) => {
      if (err) {
        res.writeHead(404);
        res.end('not found');
        return;
      }
      res.writeHead(200, { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream' });
      res.end(data);
    });
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

function parseRgb(value) {
  const match = value.match(/rgba?\(([^)]+)\)/);
  if (!match) return null;
  const parts = match[1].split(/[,\s/]+/).filter(Boolean).map(Number);
  return { r: parts[0], g: parts[1], b: parts[2], a: parts.length > 3 ? parts[3] : 1 };
}

function luminance({ r, g, b }) {
  const channel = (v) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function contrast(a, b) {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

async function main() {
  const server = await startServer();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });

  try {
    for (const viewport of [
      { width: 360, height: 640 },
      { width: 667, height: 375 }
    ]) {
      const context = await browser.newContext({
        viewport,
        hasTouch: true,
        isMobile: true
      });
      const page = await context.newPage();
      const pageErrors = [];
      page.on('pageerror', (err) => pageErrors.push(err.message));

      await page.goto(base + '/', { waitUntil: 'load', timeout: 30000 });
      await page.waitForFunction(() => !document.getElementById('start-btn').disabled, null, { timeout: 20000 });

      const layout = await page.evaluate(() => {
        const box = (id) => {
          const el = document.getElementById(id);
          const r = el.getBoundingClientRect();
          const cs = getComputedStyle(el);
          return { width: r.width, height: r.height, minHeight: cs.minHeight, minWidth: cs.minWidth, fontSize: parseFloat(cs.fontSize) };
        };
        const secondary = (selector) => {
          const el = document.querySelector(selector);
          const cs = getComputedStyle(el);
          return { color: cs.color, background: cs.backgroundColor, fontSize: parseFloat(cs.fontSize), text: el.textContent.trim() };
        };
        return {
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth,
          bodyScrollWidth: document.body.scrollWidth,
          start: box('start-btn'),
          retry: box('retry-btn'),
          keyHints: getComputedStyle(document.getElementById('key-hints')).display,
          audioNote: secondary('.smip-audio-note'),
          hints: secondary('.smip-hints'),
          voice: secondary('.smip-voice'),
          coarse: matchMedia('(pointer: coarse)').matches,
          reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches
        };
      });

      assert.ok(layout.scrollWidth <= layout.innerWidth + 1, `horizontal overflow at ${viewport.width}x${viewport.height}: ${layout.scrollWidth} > ${layout.innerWidth}`);
      assert.ok(layout.bodyScrollWidth <= layout.innerWidth + 1, `body horizontal overflow at ${viewport.width}x${viewport.height}`);
      assert.ok(layout.start.height >= 44 && layout.start.width >= 44, `start target too small: ${JSON.stringify(layout.start)}`);
      const retryStyle = await page.evaluate(() => {
        const el = document.getElementById('retry-btn');
        const cs = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        return { minHeight: parseFloat(cs.minHeight), minWidth: parseFloat(cs.minWidth), visible: el.getClientRects().length > 0, width: r.width, height: r.height };
      });
      assert.ok(retryStyle.minHeight >= 44 && retryStyle.minWidth >= 44, `retry target too small: ${JSON.stringify(retryStyle)}`);
      if (retryStyle.visible) {
        assert.ok(retryStyle.height >= 44 && retryStyle.width >= 44, `visible retry target too small: ${JSON.stringify(retryStyle)}`);
      }

      for (const [name, item] of Object.entries({ audioNote: layout.audioNote, hints: layout.hints, voice: layout.voice })) {
        assert.ok(item.fontSize >= 12, `${name} secondary text is too small: ${item.fontSize}px`);
        const fg = parseRgb(item.color);
        const bg = parseRgb(item.background);
        assert.ok(fg && bg, `${name} could not parse color`);
        const ratio = contrast(fg, bg);
        assert.ok(ratio >= 4.5, `${name} contrast too low: ${ratio.toFixed(2)} (${item.color} on ${item.background})`);
      }

      if (layout.coarse) {
        assert.strictEqual(layout.keyHints, 'none', 'keyboard hints should be hidden on coarse pointers');
      }

      await page.emulateMedia({ reducedMotion: 'reduce' });
      const motion = await page.evaluate(() => ({
        glitch: parseFloat(getComputedStyle(document.querySelector('.glitch-text')).animationDuration),
        transition: parseFloat(getComputedStyle(document.querySelector('.smip-start')).transitionDuration),
        scanlines: getComputedStyle(document.querySelector('.scanlines')).display
      }));
      assert.ok(motion.glitch <= 0.02, `glitch animation not reduced: ${motion.glitch}s`);
      assert.ok(motion.transition <= 0.02, `start transition not reduced: ${motion.transition}s`);
      assert.strictEqual(motion.scanlines, 'none', 'scanlines should be hidden under reduced motion');

      await page.locator('#start-btn').focus();
      const focus = await page.evaluate(() => {
        const el = document.activeElement;
        const cs = getComputedStyle(el);
        return { id: el.id, outlineWidth: cs.outlineWidth, outlineStyle: cs.outlineStyle };
      });
      assert.strictEqual(focus.id, 'start-btn', `focus was #${focus.id}`);
      assert.ok(focus.outlineStyle !== 'none' && parseFloat(focus.outlineWidth) > 0, `focus-visible outline missing: ${focus.outlineWidth} ${focus.outlineStyle}`);

      await page.keyboard.press('Enter');
      await page.waitForFunction(() => getComputedStyle(document.getElementById('play-overlay')).display === 'none', null, { timeout: 5000 });

      const controls = await page.evaluate(() => {
        const box = (id) => {
          const r = document.getElementById(id).getBoundingClientRect();
          return { width: r.width, height: r.height };
        };
        return { skip: box('skip-btn'), replay: box('replay-btn') };
      });
      assert.ok(controls.skip.height >= 44 && controls.skip.width >= 44, `skip target too small: ${JSON.stringify(controls.skip)}`);
      assert.ok(controls.replay.height >= 44 && controls.replay.width >= 44, `replay target too small: ${JSON.stringify(controls.replay)}`);

      await page.keyboard.press('ArrowRight');
      await page.waitForTimeout(300);
      const caption = await page.locator('#captions-text').textContent();
      assert.ok(caption && caption.length > 0, 'skip did not advance captions');

      assert.deepStrictEqual(pageErrors, [], `page errors at ${viewport.width}x${viewport.height}: ${pageErrors.join('; ')}`);
      await context.close();
    }

    const context = await browser.newContext({ viewport: { width: 360, height: 640 } });
    const page = await context.newPage();
    await page.route('**/cdn.tailwindcss.com**', (route) => route.abort());
    await page.goto(base + '/', { waitUntil: 'load', timeout: 30000 });
    await page.waitForSelector('#app-error:not([hidden])', { timeout: 15000 });

    const failure = await page.evaluate(() => ({
      startDisabled: document.getElementById('start-btn').disabled,
      status: document.getElementById('app-status').dataset.state,
      statusText: document.getElementById('app-status-text').textContent,
      errorHidden: document.getElementById('app-error').hidden
    }));
    assert.strictEqual(failure.startDisabled, true, 'start should stay disabled when assets fail');
    assert.strictEqual(failure.status, 'error');
    assert.ok(failure.statusText.length > 0);
    assert.strictEqual(failure.errorHidden, false, 'error panel should be visible');

    await page.unroute('**/cdn.tailwindcss.com**');
    await page.click('#retry-btn');
    await page.waitForFunction(() => !document.getElementById('start-btn').disabled, null, { timeout: 20000 });

    const ready = await page.evaluate(() => ({
      status: document.getElementById('app-status').dataset.state,
      statusText: document.getElementById('app-status-text').textContent,
      errorHidden: document.getElementById('app-error').hidden
    }));
    assert.strictEqual(ready.status, 'ready');
    assert.ok(ready.statusText.length > 0);
    assert.strictEqual(ready.errorHidden, true, 'error panel should hide after successful retry');

    await context.close();
  } finally {
    await browser.close();
    server.close();
  }

  console.log('SMIP_DEMO_POLISH_OK');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});