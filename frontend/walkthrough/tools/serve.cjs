'use strict';

/**
 * Dev server for the walkthrough vertical slice.
 *
 * Serves frontend/ statically and exposes the same walkthrough API shape as
 * the Fastify routes, reading content/walkthrough and the manuscript bodies.
 * This is a test/dev helper; production uses backend/src/walkthrough-data.js
 * and the Fastify routes.
 */

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const root = path.resolve(__dirname, '../../../');
const walkthroughRoot = path.resolve(root, 'content/walkthrough');
const bodiesRoot = path.resolve(root, 'backend/src/content/manuscript/bodies');
const port = Number(process.env.PORT || 4174);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
};

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function sha256(text) {
  return crypto.createHash('sha256').update(text).digest('hex');
}

const manifest = readJson(path.join(walkthroughRoot, 'manifest.json'));
const beats = readJson(path.join(walkthroughRoot, 'code-beats.json'));
const lessonsDir = path.join(walkthroughRoot, 'lessons');

function loadWalkthroughLessons() {
  const files = fs.readdirSync(lessonsDir).filter((file) => /^ch-\d{2}\.json$/.test(file)).sort();
  return files
    .map((file) => readJson(path.join(lessonsDir, file)).lesson)
    .sort((left, right) => {
      const leftRank = Number.isInteger(left.chapterId) ? left.chapterId : Number.MAX_SAFE_INTEGER;
      const rightRank = Number.isInteger(right.chapterId) ? right.chapterId : Number.MAX_SAFE_INTEGER;
      return leftRank - rightRank || left.id.localeCompare(right.id);
    });
}

function walkthroughEntry(id) {
  const entry = manifest.entries.find((candidate) => candidate.id === id);
  if (!entry) return null;
  const body = readJson(path.join(bodiesRoot, path.basename(entry.body)));
  if (body.sha256 !== entry.sha256 || sha256(body.text) !== entry.sha256) {
    throw new Error(`Hash mismatch for walkthrough entry ${entry.id}`);
  }
  return { ...entry, text: body.text };
}

const server = http.createServer((request, response) => {
  const url = new URL(request.url, `http://${request.headers.host}`);
  let filePath;

  if (url.pathname === '/api/walkthrough') {
    response.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
    response.end(JSON.stringify(manifest));
    return;
  }

  if (url.pathname === '/api/walkthrough/beats') {
    response.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
    response.end(JSON.stringify(beats));
    return;
  }

  if (url.pathname === '/api/walkthrough/lessons') {
    const lessons = loadWalkthroughLessons();
    response.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
    response.end(JSON.stringify({ lessons, count: lessons.length }));
    return;
  }

  if (url.pathname.startsWith('/api/walkthrough/')) {
    const entry = walkthroughEntry(decodeURIComponent(url.pathname.slice('/api/walkthrough/'.length)));
    if (!entry) {
      response.writeHead(404, { 'content-type': 'application/json; charset=utf-8' });
      response.end(JSON.stringify({ error: 'Chapter not found' }));
      return;
    }
    response.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
    response.end(JSON.stringify(entry));
    return;
  }

  if (url.pathname === '/walkthrough' || url.pathname === '/walkthrough/') {
    filePath = path.join(root, 'frontend/walkthrough/index.html');
  } else {
    filePath = path.join(root, 'frontend', decodeURIComponent(url.pathname));
  }

  if (!filePath.startsWith(root)) {
    response.writeHead(403);
    response.end('Forbidden');
    return;
  }

  fs.readFile(filePath, (error, data) => {
    if (error) {
      response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      response.end('Not found');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    response.writeHead(200, {
      'content-type': MIME[ext] || 'application/octet-stream',
      'cache-control': 'no-cache'
    });
    response.end(data);
  });
});

server.listen(port, '127.0.0.1', () => {
  console.log(`walkthrough dev server: http://127.0.0.1:${port}/walkthrough/`);
});
