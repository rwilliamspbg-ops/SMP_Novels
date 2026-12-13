'use strict';

/**
 * Deterministic stand-in for an OpenAI-compatible provider.
 *
 * The E2E assist suite points the backend at this server via
 * SANDBOX_AI_BASE_URL so a *successful* /api/sandbox/assist round trip can be
 * exercised in CI without a real model, API key, or network egress.
 *
 * Dependency-free on purpose: it only uses node:http so it can start before
 * `npm ci` finishes and cannot drift from the lockfile.
 *
 * Usage: node test/fake-openai.cjs   (or PORT=3211 node test/fake-openai.cjs)
 */

const http = require('node:http');

// The marker the E2E suite asserts on. Exported so the test can require this
// module for the constant without starting the listener.
const MARKER = 'FAKE_ASSIST_OK';

// Deterministic reply: one ```javascript fenced block plus a one-line note, so
// the UI can offer "Use suggested code" (that affordance is only extracted for
// the `fix` mode and only from a fenced javascript block).
const SUGGESTED_CODE = [
  'function solution(buffer, value) {',
  '  // ' + MARKER + ': reuse the slot before wrapping.',
  '  const index = buffer.next % buffer.slots.length;',
  '  buffer.next += 1;',
  '  buffer.slots[index] = value;',
  '  return index;',
  '}'
].join('\n');

const CONTENT = [
  'Here is a corrected implementation of the entry point.',
  '',
  '```javascript',
  SUGGESTED_CODE,
  '```',
  '',
  'Note: ' + MARKER + ' — the write index wraps with a modulo so no slot is skipped.'
].join('\n');

const REPLY = Object.freeze({
  id: 'chatcmpl-fake-assist',
  object: 'chat.completion',
  created: 1700000000,
  model: 'fake-model',
  choices: [
    {
      index: 0,
      message: { role: 'assistant', content: CONTENT },
      finish_reason: 'stop'
    }
  ],
  usage: { prompt_tokens: 32, completion_tokens: 64, total_tokens: 96 }
});

const MAX_BODY_BYTES = 512 * 1024;

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function notFound(res, method, pathname) {
  sendJson(res, 404, {
    error: {
      message: `No route for ${method} ${pathname}. Only POST /v1/chat/completions and GET /health are served.`,
      type: 'invalid_request_error',
      code: 'not_found'
    }
  });
}

function badRequest(res, message) {
  sendJson(res, 400, {
    error: { message, type: 'invalid_request_error', code: 'invalid_json' }
  });
}

function handleChatCompletions(req, res) {
  const chunks = [];
  let size = 0;
  let aborted = false;

  req.on('data', (chunk) => {
    if (aborted) return;
    size += chunk.length;
    if (size > MAX_BODY_BYTES) {
      aborted = true;
      sendJson(res, 413, {
        error: { message: 'Request body too large', type: 'invalid_request_error' }
      });
      req.destroy();
      return;
    }
    chunks.push(chunk);
  });

  req.on('end', () => {
    if (aborted) return;
    const raw = Buffer.concat(chunks).toString('utf8').trim();
    if (!raw) return badRequest(res, 'Request body must be JSON');

    let payload;
    try {
      payload = JSON.parse(raw);
    } catch {
      return badRequest(res, 'Request body is not valid JSON');
    }
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      return badRequest(res, 'Request body must be a JSON object');
    }

    // Echo the requested model when present so a misconfigured
    // SANDBOX_AI_MODEL is visible in the response, but stay deterministic.
    const model = typeof payload.model === 'string' && payload.model.trim()
      ? payload.model.trim()
      : REPLY.model;

    sendJson(res, 200, { ...REPLY, model });
  });

  req.on('error', () => {
    if (!aborted) {
      aborted = true;
      sendJson(res, 400, {
        error: { message: 'Request stream failed', type: 'invalid_request_error' }
      });
    }
  });
}

function createServer() {
  return http.createServer((req, res) => {
    const method = (req.method || 'GET').toUpperCase();
    let pathname = '/';
    try {
      pathname = new URL(req.url || '/', 'http://127.0.0.1').pathname;
    } catch {
      pathname = req.url || '/';
    }
    const path = pathname.replace(/\/+$/, '') || '/';

    if (path === '/health' && method === 'GET') {
      return sendJson(res, 200, { ok: true, provider: 'fake-openai', marker: MARKER });
    }
    if (path === '/v1/chat/completions' && method === 'POST') {
      return handleChatCompletions(req, res);
    }
    // Everything else — including GET /v1/chat/completions — is a hard 404.
    return notFound(res, method, pathname);
  });
}

function start() {
  const portArg = process.argv[2] || process.env.PORT || '3211';
  const port = Number.parseInt(portArg, 10);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    console.error(`fake-openai: invalid port "${portArg}"`);
    process.exitCode = 2;
    return;
  }

  const server = createServer();
  server.on('error', (error) => {
    console.error(`fake-openai: ${error.message}`);
    process.exitCode = 1;
  });
  server.listen(port, '127.0.0.1', () => {
    // Exactly one line on stdout: the CI step greps it to know when to proceed.
    console.log(`listening on ${port}`);
  });

  const shutdown = () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 2000).unref();
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);

  return server;
}

if (require.main === module) start();

module.exports = { MARKER, CONTENT, REPLY, createServer, start };
