'use strict';

/**
 * Static dev server for the unified Brass Protocol novel shell.
 *
 * Serves the repository root read-only so the shell can load real content
 * (/content/unified when present, otherwise /content/visual-novel) and the
 * prototype art without a backend. This is a test/dev helper; production uses
 * the normal static host.
 *
 *   node frontend/novel/tools/serve.cjs
 *   PORT=4176 node frontend/novel/tools/serve.cjs
 */

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..', '..');
const NOVEL_DIR = path.join(ROOT, 'frontend', 'novel');
const VISUAL_NOVEL_DIR = path.join(ROOT, 'frontend', 'visual-novel');
const CONTENT_DIR = path.join(ROOT, 'content');
const BODIES_DIR = path.join(ROOT, 'backend', 'src', 'content', 'manuscript', 'bodies');
const PORT = Number(process.env.PORT || 4175);
const HOST = process.env.HOST || '127.0.0.1';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8'
};

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

function health() {
  const unifiedManifest = path.join(CONTENT_DIR, 'unified', 'manifest.json');
  const vnManifest = path.join(CONTENT_DIR, 'visual-novel', 'manifest.json');
  const unified = fs.existsSync(unifiedManifest);
  const visualNovel = fs.existsSync(vnManifest);
  let source = 'visual-novel';
  let entries = null;

  if (unified) {
    const manifest = readJson(unifiedManifest);
    if (manifest) {
      source = 'unified';
      entries = Array.isArray(manifest.entries)
        ? manifest.entries.length
        : Array.isArray(manifest.scenes)
          ? manifest.scenes.length
          : null;
    }
  } else if (visualNovel) {
    const manifest = readJson(vnManifest);
    if (manifest && Array.isArray(manifest.chapters)) {
      entries = manifest.chapters.reduce((total, chapter) => total + (chapter.scenes?.length || 0), 0);
    }
  }

  return {
    ok: true,
    source,
    entries,
    novel: '/novel/',
    unified,
    visualNovel,
    time: new Date().toISOString()
  };
}

function safeResolve(requestPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(requestPath);
  } catch {
    return null;
  }
  const relative = decoded.replace(/^\/+/, '');
  const filePath = path.resolve(ROOT, relative);
  if (filePath !== ROOT && !filePath.startsWith(ROOT + path.sep)) return null;
  return filePath;
}

function send(response, status, body, contentType = 'text/plain; charset=utf-8') {
  response.writeHead(status, {
    'content-type': contentType,
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff'
  });
  response.end(body);
}

const server = http.createServer((request, response) => {
  const url = new URL(request.url, `http://${request.headers.host || HOST}`);

  if (request.method === 'GET' || request.method === 'HEAD') {
    if (url.pathname === '/api/novel/health') {
      send(response, 200, JSON.stringify(health()), 'application/json; charset=utf-8');
      return;
    }

    let filePath;
    if (url.pathname === '/novel' || url.pathname === '/novel/') {
      filePath = path.join(NOVEL_DIR, 'index.html');
    } else if (url.pathname.startsWith('/novel/')) {
      filePath = path.join(NOVEL_DIR, decodeURIComponent(url.pathname.slice('/novel/'.length)));
    } else if (url.pathname.startsWith('/visual-novel/')) {
      filePath = path.join(VISUAL_NOVEL_DIR, decodeURIComponent(url.pathname.slice('/visual-novel/'.length)));
    } else if (url.pathname.startsWith('/content/')) {
      filePath = path.join(CONTENT_DIR, decodeURIComponent(url.pathname.slice('/content/'.length)));
    } else if (url.pathname.startsWith('/backend/src/content/manuscript/bodies/')) {
      filePath = path.join(BODIES_DIR, decodeURIComponent(url.pathname.slice('/backend/src/content/manuscript/bodies/'.length)));
    } else {
      filePath = safeResolve(url.pathname);
    }

    if (!filePath) {
      send(response, 403, 'Forbidden');
      return;
    }

    fs.readFile(filePath, (error, data) => {
      if (error) {
        send(response, 404, 'Not found');
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      response.writeHead(200, {
        'content-type': MIME[ext] || 'application/octet-stream',
        'cache-control': ext === '.json' ? 'no-store' : 'no-cache',
        'x-content-type-options': 'nosniff'
      });
      response.end(request.method === 'HEAD' ? undefined : data);
    });
    return;
  }

  send(response, 405, 'Method not allowed');
});

server.listen(PORT, HOST, () => {
  console.log(`Brass Protocol novel shell: http://${HOST}:${PORT}/novel/`);
  console.log(`Content probe: http://${HOST}:${PORT}/api/novel/health`);
});