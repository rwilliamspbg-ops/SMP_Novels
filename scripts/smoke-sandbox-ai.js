#!/usr/bin/env node
'use strict';

/**
 * Safe smoke test for the authenticated sandbox AI-assist endpoint.
 *
 * Sends one small, read-only "explain" request to POST /api/sandbox/assist
 * with a session cookie and prints the result. It never creates or modifies
 * lesson data, never prints the backend AI API key (the script does not have
 * it; the backend holds it), and does not call the model directly.
 *
 * The four SANDBOX_AI_* variables are read by the backend, so a successful
 * run also proves that BASE_URL, API_KEY, MODEL and TIMEOUT_MS are wired in
 * the backend process that received the request.
 *
 * Authentication (provide one):
 *   --cookie <ce_session=...>     or SMOKE_TEST_SESSION_COOKIE
 *   --username <u> --password <p> or SMOKE_TEST_USERNAME / SMOKE_TEST_PASSWORD
 *
 * Exit codes:
 *   0  assist returned 200 with ok:true and a non-empty response
 *   1  the backend rejected the request, the response was unusable, or the
 *      client-side timeout fired
 *   2  missing/invalid local configuration (no request was sent)
 *   3  network error (backend unreachable)
 */

const DEFAULT_URL = 'http://127.0.0.1:3001';
const DEFAULT_LESSON = 'chapter1_framepool';
const DEFAULT_MODE = 'explain';
const DEFAULT_TIMEOUT_MS = 45000;
const MODES = new Set(['explain', 'hint', 'review', 'fix']);

const DEFAULT_USER_CODE = [
  'function solution(frameSize) {',
  '  // Minimal smoke-test implementation.',
  '  return frameSize;',
  '}'
].join('\n');

const SESSION_COOKIE = 'ce_session';

class UsageError extends Error {}

function printUsage() {
  console.log(`Usage: node scripts/smoke-sandbox-ai.js [options]

Sends one authenticated request to POST /api/sandbox/assist and prints the
model, timing, and assistant text. No credentials are hardcoded and no AI
API key is required in this process.

Options:
  --url <base-url>              Backend base URL (default: ${
    process.env.SMOKE_TEST_URL || DEFAULT_URL
  })
  --lesson <id>                 Lesson id (default: ${DEFAULT_LESSON})
  --mode <mode>                 explain | hint | review | fix (default: ${DEFAULT_MODE})
  --user-code <code>            Code to send (default: a tiny FramePool-like function)
  --cookie <value>              Session cookie value or full Cookie header
                               (or SMOKE_TEST_SESSION_COOKIE)
  --username <name>             Account for /auth/login (or SMOKE_TEST_USERNAME)
  --password <secret>           Account password (or SMOKE_TEST_PASSWORD)
  --timeout <ms>                Client-side request timeout (default: ${DEFAULT_TIMEOUT_MS})
  --json                        Print a JSON result (success summary or failure object)
                               instead of formatted output
  -h, --help                    Show this help

Auth: supply either a cookie or both a username and password. If both are
supplied, the cookie wins. Exit codes: 0 pass, 1 backend/rejection, 2 setup
error (nothing sent), 3 network error.
`);
}

function parseArgs(argv) {
  const options = {
    url: process.env.SMOKE_TEST_URL || DEFAULT_URL,
    lesson: process.env.SMOKE_TEST_LESSON_ID || DEFAULT_LESSON,
    mode: process.env.SMOKE_TEST_MODE || DEFAULT_MODE,
    cookie: process.env.SMOKE_TEST_SESSION_COOKIE || null,
    username: process.env.SMOKE_TEST_USERNAME || null,
    password: process.env.SMOKE_TEST_PASSWORD || null,
    userCode: process.env.SMOKE_TEST_USER_CODE || DEFAULT_USER_CODE,
    timeoutMs: Number.parseInt(process.env.SMOKE_TEST_TIMEOUT_MS || '', 10) || DEFAULT_TIMEOUT_MS,
    json: false,
    help: false
  };

  const value = (flag, index) => {
    const next = argv[index + 1];
    if (next === undefined || next.startsWith('--')) {
      throw new UsageError(`Missing value for ${flag}`);
    }
    return next;
  };

  for (let i = 0; i < argv.length; i += 1) {
    switch (argv[i]) {
      case '--url': options.url = value(argv[i], i); i += 1; break;
      case '--lesson': options.lesson = value(argv[i], i); i += 1; break;
      case '--mode': options.mode = value(argv[i], i); i += 1; break;
      case '--user-code': options.userCode = value(argv[i], i); i += 1; break;
      case '--cookie': options.cookie = value(argv[i], i); i += 1; break;
      case '--username': options.username = value(argv[i], i); i += 1; break;
      case '--password': options.password = value(argv[i], i); i += 1; break;
      case '--timeout': {
        const parsed = Number.parseInt(value(argv[i], i), 10);
        if (!Number.isFinite(parsed) || parsed <= 0) {
          throw new UsageError('--timeout must be a positive number of milliseconds');
        }
        options.timeoutMs = parsed;
        i += 1;
        break;
      }
      case '--json': options.json = true; break;
      case '-h':
      case '--help': options.help = true; break;
      default: throw new UsageError(`Unknown option: ${argv[i]}`);
    }
  }

  let base;
  try {
    base = new URL(options.url);
  } catch {
    throw new UsageError(`--url is not a valid URL: ${options.url}`);
  }
  if (!['http:', 'https:'].includes(base.protocol)) {
    throw new UsageError('--url must use http or https');
  }
  if (base.pathname !== '/' && base.pathname !== '') {
    throw new UsageError('--url is the backend base URL only (do not include /api)');
  }

  if (!MODES.has(options.mode)) {
    throw new UsageError(`--mode must be one of: ${[...MODES].join(', ')}`);
  }
  if (!options.lesson.trim()) {
    throw new UsageError('--lesson must not be empty');
  }

  if (!options.help) {
    const hasCookie = Boolean(options.cookie && options.cookie.trim());
    const hasUsername = Boolean(options.username && options.username.trim());
    const hasPassword = Boolean(options.password);
    if (!hasCookie && !hasUsername && !hasPassword) {
      throw new UsageError('no authenticated session provided');
    }
    if (!hasCookie && hasUsername !== hasPassword) {
      throw new UsageError('provide both --username and --password (or a --cookie)');
    }
  }

  return { ...options, base: base.toString().replace(/\/+$/, '') };
}

function cookieHeaderFor(value) {
  const trimmed = String(value).trim();
  if (trimmed.includes(';')) {
    return trimmed.replace(/^cookie:\s*/i, '');
  }
  if (/^ce_session=/i.test(trimmed)) return trimmed;
  return `${SESSION_COOKIE}=${trimmed}`;
}

function setCookies(response) {
  if (typeof response.headers.getSetCookie === 'function') {
    return response.headers.getSetCookie();
  }
  const raw = response.headers.get('set-cookie');
  return raw ? [raw] : [];
}

function extractSessionCookie(setCookieValues) {
  const header = setCookieValues.find((cookie) =>
    cookie.toLowerCase().startsWith(`${SESSION_COOKIE}=`)
  );
  return header ? header.split(';')[0] : null;
}

async function readJson(response) {
  const text = await response.text();
  try {
    return { status: response.status, data: JSON.parse(text), raw: text };
  } catch {
    return { status: response.status, data: null, raw: text };
  }
}

async function postJson(url, { headers, body, timeoutMs }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const started = Date.now();
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: controller.signal
    });
    const result = await readJson(response);
    return {
      ...result,
      setCookies: setCookies(response),
      durationMs: Date.now() - started,
      retryAfter: response.headers.get('retry-after') || undefined,
      ok: response.ok
    };
  } finally {
    clearTimeout(timer);
  }
}

function logout(base, cookie) {
  return fetch(`${base}/auth/logout`, {
    method: 'POST',
    headers: { cookie }
  }).catch(() => {});
}

function firstLine(value) {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  return text.length > 220 ? `${text.slice(0, 220)}...` : text;
}

function printFailure({ exitCode, title, detail, retryAfter }) {
  console.log(`Sandbox AI smoke test: FAIL (${title})`);
  if (retryAfter) console.log(`  retry-after: ${retryAfter}s`);
  if (detail) console.log(`  detail: ${firstLine(detail)}`);
  console.log(`  exit code: ${exitCode}`);
}

function printSetupError(message) {
  console.error('Smoke test setup error. No request was sent.');
  console.error(`  ${message}`);
  console.error('');
  console.error('Provide one of:');
  console.error('  --cookie <ce_session=...>  or SMOKE_TEST_SESSION_COOKIE');
  console.error('  --username <u> --password <p>  or SMOKE_TEST_USERNAME / SMOKE_TEST_PASSWORD');
  console.error('Get the cookie from browser DevTools (Application -> Cookies -> ce_session).');
  process.exitCode = 2;
}

function configureProcessExitCode(error) {
  if (error instanceof UsageError) {
    console.error(`Smoke test setup error: ${error.message}`);
    console.error('Run with --help for usage. No request was sent.');
    process.exitCode = 2;
    return;
  }
  console.error(`Smoke test setup error: ${error.message}`);
  console.error('No request was sent.');
  process.exitCode = 2;
}

async function main() {
  let options;
  try {
    options = parseArgs(process.argv.slice(2));
  } catch (error) {
    if (error instanceof UsageError && error.message === 'no authenticated session provided') {
      printSetupError(
        'No session cookie or username/password was provided. The assist endpoint requires an authenticated session.'
      );
      return;
    }
    configureProcessExitCode(error);
    return;
  }

  if (options.help) {
    printUsage();
    return;
  }

  const { base, lesson, mode, timeoutMs } = options;
  const cookie = options.cookie ? cookieHeaderFor(options.cookie) : null;
  let sessionCookie = cookie;
  let loggedIn = false;
  let outcome;

  try {
    if (!sessionCookie) {
      const login = await postJson(`${base}/auth/login`, {
        headers: { 'content-type': 'application/json' },
        body: { username: options.username, password: options.password },
        timeoutMs
      });

      if (login.status === 401 || login.status === 429) {
        outcome = {
          exitCode: 1,
          title: `login HTTP ${login.status}`,
          detail: login.data?.error || 'login failed; check the username/password',
          retryAfter: login.status === 429 ? login.retryAfter : undefined
        };
      } else if (login.status !== 200 && login.status !== 201) {
        outcome = {
          exitCode: 1,
          title: `login HTTP ${login.status}`,
          detail: login.data?.error || 'login failed'
        };
      } else {
        const extracted = extractSessionCookie(login.setCookies);
        if (!extracted) {
          outcome = {
            exitCode: 1,
            title: 'login did not return a session cookie',
            detail: 'The backend logged in but did not set a usable ce_session cookie.'
          };
        } else {
          sessionCookie = extracted;
          loggedIn = true;
        }
      }
    }

    if (outcome === undefined) {
      const assist = await postJson(`${base}/api/sandbox/assist`, {
        headers: {
          'content-type': 'application/json',
          cookie: sessionCookie
        },
        body: {
          lessonId: lesson,
          mode,
          userCode: options.userCode,
          language: 'javascript'
        },
        timeoutMs
      });

      if (assist.ok && assist.data?.ok === true && typeof assist.data.content === 'string' && assist.data.content.trim()) {
        outcome = {
          exitCode: 0,
          ok: true,
          status: assist.status,
          model: assist.data.model,
          durationMs: assist.durationMs,
          content: assist.data.content
        };
      } else if (assist.status === 503) {
        outcome = {
          exitCode: 1,
          title: '503 AI_NOT_CONFIGURED',
          detail: assist.data?.error || 'The backend does not have AI assist configured.',
          hint:
            'The backend process did not receive SANDBOX_AI_BASE_URL and SANDBOX_AI_API_KEY.\n' +
            '  Local: set them in backend/.env and restart `npm start` from backend/.\n' +
            '  Docker: set them in the project-root .env (Compose reads it) or export them before\n' +
            '          `docker compose up`, then restart the backend service.\n' +
            '  AI is optional; Run/Check still work with it disabled.'
        };
      } else if (assist.status === 401) {
        outcome = {
          exitCode: 1,
          title: '401 unauthenticated',
          detail: 'The session was rejected (expired or invalid). Log in again and pass --cookie or credentials.'
        };
      } else if (assist.status === 429) {
        outcome = {
          exitCode: 1,
          title: '429 RATE_LIMITED',
          detail: assist.data?.error || 'Per-user AI rate limit reached.',
          retryAfter: assist.retryAfter || assist.data?.retryAfter
        };
      } else if (assist.status === 200) {
        outcome = {
          exitCode: 1,
          title: '200 unusable response',
          detail: assist.data?.error || 'The backend returned 200 without ok:true and non-empty content.'
        };
      } else if (assist.status >= 500) {
        outcome = {
          exitCode: 1,
          title: `HTTP ${assist.status} ${assist.data?.code || 'ASSIST_ERROR'}`,
          detail: assist.data?.error || 'The backend failed to complete the AI request.',
          hint: assist.data?.detail ? `Upstream detail: ${firstLine(assist.data.detail)}` : undefined
        };
      } else {
        outcome = {
          exitCode: 1,
          title: `HTTP ${assist.status}`,
          detail: assist.data?.error || 'The request was rejected.'
        };
      }
    }
  } catch (error) {
    if (error && error.name === 'AbortError') {
      outcome = {
        exitCode: 1,
        title: 'client-side timeout',
        detail: `No response within ${timeoutMs} ms. Raise --timeout above the backend's SANDBOX_AI_TIMEOUT_MS, or check the backend logs.`
      };
    } else {
      outcome = {
        exitCode: 3,
        title: 'network error',
        detail: `Could not reach ${base}. Is the backend running, and is --url correct?`
      };
    }
  } finally {
    if (loggedIn && sessionCookie) {
      await logout(base, sessionCookie).catch(() => {});
    }
  }

  if (outcome.ok) {
    if (options.json) {
      console.log(JSON.stringify({
        ok: true,
        backend: base,
        lesson,
        mode,
        model: outcome.model,
        durationMs: outcome.durationMs,
        content: outcome.content
      }, null, 2));
    } else {
      console.log('Sandbox AI smoke test: PASS');
      console.log(`  backend:  ${base}`);
      console.log(`  lesson:   ${lesson}`);
      console.log(`  mode:     ${mode}`);
      console.log(`  model:    ${outcome.model || '(not reported)'}`);
      console.log(`  duration: ${outcome.durationMs} ms`);
      console.log('');
      console.log('Assistant response:');
      console.log(outcome.content);
    }
    return;
  }

  if (options.json) {
    console.log(JSON.stringify({
      ok: false,
      backend: base,
      lesson,
      mode,
      error: outcome.title,
      detail: outcome.detail,
      retryAfter: outcome.retryAfter,
      hint: outcome.hint
    }, null, 2));
  } else {
    printFailure(outcome);
    if (outcome.hint) {
      console.log('');
      console.log(outcome.hint);
    }
  }

  process.exitCode = outcome.exitCode || 0;
}

main().catch((error) => {
  console.error(`Smoke test crashed: ${error && error.message ? error.message : error}`);
  process.exitCode = 1;
});