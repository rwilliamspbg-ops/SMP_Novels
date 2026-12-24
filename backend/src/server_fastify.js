const path = require('path');
const fs = require('fs');
const Fastify = require('fastify');

const cors = require('@fastify/cors');
const rateLimit = require('@fastify/rate-limit');
const helmet = require('helmet');
const cookie = require('@fastify/cookie');
const staticPlugin = require('@fastify/static');

const {
  HttpError,
  initializeSchema,
  getReaderProgress,
  makeChoice,
  saveMetrics,
  getTally,
  recordVote,
  createUser,
  verifyPassword,
  createSession,
  getUserByToken,
  deleteSession,
  getUserByUsername,
  DUMMY_HASH,
  getClient,
  withTransaction,
  closePool,
  pool
} = require('./database');
const {
  getAllNarrativeChapters,
  getNarrativeChapter,
  getNarrativeManifest,
  loadNarrativeGraph
} = require('./narrative-loader');
const { getChapter: getManuscriptChapter, getManuscript } = require('./manuscript');
const {
  getEntry: getWalkthroughEntry,
  getManifest: getWalkthroughManifest,
  getCodeBeats: getWalkthroughBeats
} = require('./walkthrough-data');
const training = require('./training');
const { buildLessonCatalog } = require('./sandbox/lessons');
const { loadWalkthroughLessons } = require('./walkthrough-lessons');
const { assist } = require('./sandbox/assist');
const { LoginLockout } = require('./login-lockout');
const { SecurityAlerts } = require('./security-alerts');
const { createFastifyStoreAdapter, createRateLimitStore } = require('./rate-limit-store');
const { loadVnContentSafe } = require('./vn/content');
const vnRoutes = require('./vn/routes');
const novelRoutes = require('./novel/routes');
const { legacyRedirectTarget, isLegacyRedirectEnabled } = require('./legacy-redirects');

const SESSION_COOKIE = 'ce_session';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const FRONTEND_ROOT = path.join(__dirname, '../../frontend');
const VN_STATIC_ROOT = path.join(FRONTEND_ROOT, 'visual-novel');
const PDF_PATH = path.join(__dirname, '../../THE_COGNOSCENT_ECHO.pdf');

function positiveIntEnv(name, fallback) {
  const parsed = Number.parseInt(process.env[name] || '', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function cookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'strict',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: SESSION_TTL_MS
  };
}

function publicUser(user) {
  return { id: user.id, username: user.username, role: user.role };
}

/**
 * Abort the in-flight AI generation when the browser goes away.
 *
 * Fastify 5 / Node 22 semantics, verified against this Node version:
 * a normal POST marks `request.raw.destroyed = true` as soon as the body is
 * consumed (stream autoDestroy), so that flag is NOT a disconnect signal. The
 * response side is reliable: on a client disconnect `reply.raw` emits 'close'
 * while `writableEnded`/`finished` are still false and `destroyed` is true; on
 * normal completion 'close' fires after the response is flushed and
 * `writableEnded` is true. So we only abort when the response was cut short.
 */
function watchClientDisconnect(request, reply, controller) {
  const onClose = () => {
    if (reply.raw.writableEnded || reply.raw.finished) return;
    if (!reply.raw.destroyed && !request.raw.aborted) return;
    if (!controller.signal.aborted) controller.abort();
  };

  reply.raw.on('close', onClose);
  // The socket may already be gone before the handler attached its listener.
  onClose();

  return () => {
    reply.raw.removeListener('close', onClose);
  };
}

function createApp(options = {}) {
  // Fail fast (rather than serving a broken graph) when the expansion flag is on.
  loadNarrativeGraph();

  const rawLogLevel = (process.env.LOG_LEVEL || 'info').toLowerCase();
  // pino names the level "warn"; accept the common "warning" alias so a
  // operator-supplied LOG_LEVEL=warning does not fail startup.
  const logLevel = rawLogLevel === 'warning' ? 'warn' : rawLogLevel;

  const app = Fastify({
    logger: {
      level: logLevel,
      transport: process.env.ENABLE_JSON_LOGGING === 'true'
        ? { target: 'pino-pretty', options: { colorize: true, translateTime: 'SYS:standard' } }
        : undefined
    },
    trustProxy: process.env.TRUST_PROXY === 'true',
    bodyLimit: 10 * 1024
  });

  // Visual Novel content is read-only data. Missing/invalid content must not
  // take down the existing Story/Manuscript API; the VN endpoints return 503.
  let vnContent = options.vnContent || null;
  if (!vnContent) {
    const loaded = loadVnContentSafe({ root: options.vnContentRoot });
    vnContent = loaded.content;
    if (!vnContent) {
      app.log.error({ err: loaded.error }, 'visual novel content unavailable; VN endpoints will return 503');
    }
  }

  const alerts = new SecurityAlerts({ logger: app.log });
  const loginLockout = new LoginLockout(pool, alerts, {
    windowSeconds: positiveIntEnv('LOGIN_WINDOW_SECONDS', 900),
    maxFailures: positiveIntEnv('LOGIN_MAX_FAILURES', 10),
    lockSeconds: positiveIntEnv('LOGIN_LOCKOUT_SECONDS', 900),
    ipMaxFailures: positiveIntEnv('LOGIN_IP_MAX_FAILURES', 30),
    ipWindowSeconds: positiveIntEnv('LOGIN_IP_WINDOW_SECONDS', 900),
    ipLockSeconds: positiveIntEnv('LOGIN_IP_LOCKOUT_SECONDS', 900),
    alertAfter: positiveIntEnv('LOGIN_ALERT_AFTER', 5)
  });

  const rateLimitStore = createRateLimitStore({ pool, backend: process.env.RATE_LIMIT_STORE });
  if (process.env.RATE_LIMIT_STORE === 'memory') {
    app.log.warn(
      'RATE_LIMIT_STORE=memory: rate limits are per-process and are NOT shared across replicas'
    );
  }

  app.register(helmet);
  app.register(cors, {
    origin: (origin, callback) => {
      const allowed = (process.env.CORS_ORIGINS || 'http://localhost:3001')
        .split(',')
        .map((value) => value.trim())
        .filter(Boolean);
      callback(null, !origin || allowed.includes(origin));
    },
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    credentials: true,
    maxAge: 600
  });
  // Static assets are not API quota: one page load fetches ~12 of them, and a
  // handful of refreshes exhausted RATE_LIMIT_MAX (100/min) so the *scripts and
  // stylesheets* came back 429 and the app booted blank. Exempt the document,
  // the frontend bundle, the favicon and the PDF; every /api, /auth, /choice,
  // /progress, /governance, /admin and /metrics route stays limited.
  const STATIC_ASSET = /^\/(?:src\/|assets\/|walkthrough\/|visual-novel\/|favicon\.ico$|novel\.pdf$|$)/;
  app.register(rateLimit, {
    max: parseInt(process.env.RATE_LIMIT_MAX || '100', 10),
    timeWindow: process.env.RATE_LIMIT_TIME_WINDOW || '1m',
    allowList: (request) =>
      request.ip === '127.0.0.1'
      || request.ip === '::1'
      || (request.method === 'GET' && STATIC_ASSET.test(request.url)),
    store: createFastifyStoreAdapter(rateLimitStore)
  });
  app.register(cookie);
  // The Visual Novel shell is a separate static root. Register it in its own
  // encapsulated plugin: @fastify/static decorates `reply`, and a second
  // root-level instance would conflict with the frontend static plugin.
  const vnStaticRoot = options.vnStaticRoot || VN_STATIC_ROOT;
  app.register(async function vnStaticRoutes(app) {
    if (fs.existsSync(vnStaticRoot)) {
      app.register(staticPlugin, {
        root: vnStaticRoot,
        index: ['index.html'],
        prefix: '/visual-novel/',
        serveDotFiles: false
      });
      app.get('/visual-novel', (request, reply) => reply.redirect('/visual-novel/'));
    } else {
      app.log.warn('frontend/visual-novel is not present; /visual-novel/ will return 404');
    }
  });

  // The novel app syncs only when the backend marks its page; the static
  // preview/E2E servers serve the same files without the flag, so they stay
  // offline/local-only without generating failed /api requests.
  async function serveNovelPage(request, reply) {
    const file = path.join(FRONTEND_ROOT, 'novel/index.html');
    let html = await fs.promises.readFile(file, 'utf8');
    if (!html.includes('name="novel-api"')) {
      html = html.replace('</head>', '<meta name="novel-api" content="/api/novel/run"></head>');
    }
    return reply.type('text/html; charset=utf-8').send(html);
  }

  app.get('/novel/', serveNovelPage);
  app.get('/novel/index.html', serveNovelPage);
  app.get('/novel', (request, reply) => reply.redirect('/novel/'));

  app.register(staticPlugin, {
    root: FRONTEND_ROOT,
    index: ['index.html'],
    prefix: '/',
    serveDotFiles: false
  });

  // The /novel/ content adapter reads canonical content from /content/... . Serve
  // the repo's content tree on that prefix so the single app works when the
  // backend is the static origin; the files are public game content.
  const contentRoot = path.join(__dirname, '../../content');
  app.register(async function contentStaticRoutes(app) {
    if (fs.existsSync(contentRoot)) {
      app.register(staticPlugin, {
        root: contentRoot,
        prefix: '/content/',
        serveDotFiles: false
      });
    }
  });

  // The novel app syncs only when the backend marks its page; the static
  // preview/E2E servers serve the same files without the flag, so they stay
  // offline/local-only without generating failed /api requests.

  // Phase 0: opt-in legacy URL redirects. When LEGACY_REDIRECTS=1 the retired
  // /walkthrough and /visual-novel shells permanently move to /novel/. The flag
  // defaults off, so existing behavior and the static mounts are unchanged
  // unless the operator explicitly enables it. The onRequest phase runs before
  // the static handlers that serve these paths.
  // Fastify 5 signature: reply.redirect(url, statusCode).
  app.addHook('onRequest', async (request, reply) => {
    if (!isLegacyRedirectEnabled()) return;
    const target = legacyRedirectTarget(new URL(request.url, 'http://localhost').pathname);
    if (!target) return;
    return reply.redirect(target, 301);
  });

  app.addHook('onRequest', async (request, reply) => {
    reply.header('x-request-id', request.id);
    const token = request.cookies?.[SESSION_COOKIE];
    if (token) request.user = await getUserByToken(token);
  });

  const requireUser = async (request) => {
    if (!request.user) throw new HttpError(401, 'Authentication required');
  };

  const requireAdmin = async (request) => {
    if (!request.user) throw new HttpError(401, 'Authentication required');
    if (request.user.role !== 'admin') throw new HttpError(403, 'Admin required');
  };

  const parseId = (value) => {
    if (!/^\d+$/.test(String(value))) return null;
    const parsed = Number(value);
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
  };

  app.get('/health', async (request, reply) => {
    const narrative = loadNarrativeGraph();
    const payload = {
      status: 'ok',
      database: 'ok',
      app: {
        name: 'cognoscent-echo',
        version: require('../package.json').version
      },
      narrative: {
        source: narrative.source,
        chapterCount: narrative.metrics.chapterCount,
        choiceCount: narrative.metrics.choiceCount,
        terminals: narrative.metrics.terminals,
        longestPath: narrative.metrics.longestPath
      },
      timestamp: new Date().toISOString()
    };
    const client = await getClient();
    try {
      await client.query('SELECT 1');
      return reply.send({ ...payload, requestId: request.id });
    } catch (error) {
      request.log.error({ err: error, requestId: request.id }, 'health check database query failed');
      return reply.code(503).send({ ...payload, status: 'degraded', database: 'error', requestId: request.id });
    } finally {
      client.release();
    }
  });

  app.post('/auth/register', {
      config: {
        rateLimit: {
          max: 5,
          timeWindow: '1m',
          keyGenerator: (request) => `register:${request.ip}`
        }
      }
    }, async (request, reply) => {
      const { username, password } = request.body || {};
      const user = await createUser({ username, password, role: 'reader' });
      const session = await createSession(user.id);
      reply.setCookie(SESSION_COOKIE, session.token, cookieOptions());
      return reply.code(201).send({ user: publicUser(user), expiresAt: session.expiresAt });
    });

    app.post('/auth/login', {
      config: {
        rateLimit: {
          max: positiveIntEnv('LOGIN_RATE_LIMIT_MAX', 5),
          timeWindow: '1m',
          keyGenerator: (request) => `login:${request.ip}`
        }
      }
    }, async (request, reply) => {
      const { username, password } = request.body || {};
      if (typeof username !== 'string' || typeof password !== 'string') {
        throw new HttpError(400, 'Username and password are required');
      }

      const locked = await loginLockout.check(username, request.ip);
      if (locked.locked) {
        const error = new HttpError(429, 'Too many failed login attempts. Try again later.');
        error.retryAfter = locked.retryAfter;
        throw error;
      }

      const user = await getUserByUsername(username);
      const valid = user && verifyPassword(password, user.password_hash);
      if (!user && !valid) {
        // Burn a hash comparison even for unknown users to reduce timing signals.
        verifyPassword(password, DUMMY_HASH);
      }
      if (!valid) {
        await loginLockout.recordFailure(username, request.ip);
        return reply.code(401).send({ error: 'Invalid username or password' });
      }

      await loginLockout.reset(username);
      const session = await createSession(user.id);
      reply.setCookie(SESSION_COOKIE, session.token, cookieOptions());
      return { user: publicUser(user), expiresAt: session.expiresAt };
    });

  app.post('/auth/logout', async (request, reply) => {
    await deleteSession(request.cookies?.[SESSION_COOKIE]);
    reply.clearCookie(SESSION_COOKIE, { path: '/', httpOnly: true, sameSite: 'strict' });
    return reply.code(204).send();
  });

  app.get('/auth/me', { preHandler: requireUser }, async (request) => ({ user: publicUser(request.user) }));

  app.get('/chapter/:id', async (request) => {
    const chapterId = parseId(request.params.id);
    if (chapterId === null) throw new HttpError(400, 'Chapter ID must be a positive integer');
    const chapter = getNarrativeChapter(chapterId);
    if (!chapter) throw new HttpError(404, 'Chapter not found');
    return chapter;
  });

  app.get('/progress', { preHandler: requireUser }, async (request) => {
    const progress = await getReaderProgress(request.user.id);
    return { progress };
  });

  app.post('/choice', { preHandler: requireUser }, async (request) => {
    const { chapterId, choiceIndex } = request.body || {};
    const chapter = parseId(chapterId);
    if (chapter === null || !Number.isInteger(choiceIndex) || choiceIndex < 0) {
      throw new HttpError(400, 'chapterId and choiceIndex are required');
    }

    const result = await makeChoice(request.user.id, chapter, choiceIndex);
    return {
      success: true,
      nextChapterId: result.nextChapterId,
      chapter: result.chapter,
      progress: result.progress
    };
  });

  app.post('/metrics', { preHandler: requireUser }, async (request) => {
    const { metrics } = request.body || {};
    const progress = await saveMetrics(request.user.id, metrics);
    return { success: true, progress };
  });

  app.get('/governance/tally/:proposalId', { preHandler: requireUser }, async (request) => {
    return getTally(request.params.proposalId);
  });

  app.post('/governance/vote', { preHandler: requireUser }, async (request) => {
    const { proposalId, optionId } = request.body || {};
    if (!proposalId || !Number.isInteger(optionId) || optionId < 1) {
      throw new HttpError(400, 'proposalId and a valid optionId are required');
    }
    const tally = await recordVote(proposalId, optionId, request.user.id);
    return { success: true, tally };
  });

  app.get('/api/narrative/manifest', async () => getNarrativeManifest());

  app.get('/api/manuscript', async () => getManuscript());

  app.get('/api/manuscript/:id', async (request) => {
    const chapter = getManuscriptChapter(request.params.id);
    if (!chapter) throw new HttpError(404, 'Chapter not found');
    return chapter;
  });

  app.get('/api/walkthrough', async () => getWalkthroughManifest());

  app.get('/api/walkthrough/beats', async () => getWalkthroughBeats());

  app.get('/api/walkthrough/lessons', async () => {
    const lessons = loadWalkthroughLessons();
    return { lessons, count: lessons.length };
  });

  app.get('/api/walkthrough/:id', async (request) => {
    const entry = getWalkthroughEntry(request.params.id);
    if (!entry) throw new HttpError(404, 'Chapter not found');
    return entry;
  });

  app.get('/api/training/status', async () => training.status());

  app.post('/api/training/train', async (request) => {
    const order = Number(request.body?.order ?? 3);
    if (!Number.isInteger(order) || order < 1 || order > 5) {
      throw new HttpError(400, 'order must be an integer between 1 and 5');
    }
    return training.train(order);
  });

  app.post('/api/training/generate', async (request) => {
    const body = request.body || {};
    const words = Number(body.words ?? 120);
    if (!Number.isInteger(words) || words < 1 || words > 2000) {
      throw new HttpError(400, 'words must be an integer between 1 and 2000');
    }
    if (!training.isTrained()) throw new HttpError(409, 'Train the model first');
    return training.generate(String(body.seed ?? 'The hum'), words);
  });

  app.post('/api/training/reset', async () => training.reset());

  app.get('/api/sandbox/lessons', async () => {
    const lessons = buildLessonCatalog();
    return { lessons, count: lessons.length };
  });

  app.post('/api/sandbox/assist', {
    preHandler: requireUser,
    config: { bodyLimit: 32 * 1024 }
  }, async (request, reply) => {
    // One controller per request: when the browser closes the tab the upstream
    // generation stops immediately instead of burning CPU to the full timeout.
    const abortController = new AbortController();
    const detachClientAbort = watchClientDisconnect(request, reply, abortController);

    try {
      return await assist({
        request,
        body: request.body,
        signal: abortController.signal
      });
    } catch (error) {
      if (error.code === 'AI_ABORTED') {
        // A closed tab is expected traffic, not a fault: info, never error/500.
        request.log.info(
          { requestId: request.id, userId: request.user?.id, code: error.code },
          'sandbox assist aborted by client'
        );
        if (reply.raw.writableEnded || reply.raw.destroyed) {
          // Nothing left to write to; keep Fastify from trying.
          reply.hijack();
          return reply;
        }
        return reply.code(499).send({
          error: 'Client closed the request before the assistant replied',
          code: 'AI_ABORTED',
          requestId: request.id
        });
      }
      if (error.retryAfter) reply.header('Retry-After', String(error.retryAfter));
      throw error;
    } finally {
      detachClientAbort();
    }
  });

  app.post('/api/restart', { preHandler: requireUser }, async (request) => {
    await withTransaction(async (client) => {
      await client.query('DELETE FROM governance_votes WHERE user_id = $1', [request.user.id]);
      await client.query('DELETE FROM readers_progress WHERE user_id = $1', [request.user.id]);
    });
    training.reset();
    return { success: true, training: { trained: false } };
  });

  app.get('/admin/chapters', { preHandler: [requireUser, requireAdmin] }, async () => ({
    chapters: getAllNarrativeChapters()
  }));

  app.get('/novel.pdf', async (request, reply) => {
    if (!fs.existsSync(PDF_PATH)) throw new HttpError(404, 'PDF not found');
    return reply
      .header('Content-Type', 'application/pdf')
      .header('Content-Disposition', 'inline; filename="the-cognoscent-echo.pdf"')
      .send(fs.createReadStream(PDF_PATH));
  });

  app.register(vnRoutes, { content: vnContent, requireUser });
  app.register(novelRoutes, { requireUser });

  app.setNotFoundHandler((request, reply) => {
    return reply.code(404).send({
      error: `Route ${request.method}:${request.url} not found`,
      code: 'NOT_FOUND',
      requestId: request.id
    });
  });

  const STATUS_CODES = {
    400: 'VALIDATION_ERROR',
    401: 'AUTHENTICATION_REQUIRED',
    403: 'FORBIDDEN',
    404: 'NOT_FOUND',
    409: 'CONFLICT',
    413: 'PAYLOAD_TOO_LARGE',
    415: 'UNSUPPORTED_MEDIA_TYPE',
    429: 'RATE_LIMITED',
    500: 'INTERNAL_ERROR',
    502: 'UPSTREAM_ERROR',
    503: 'SERVICE_UNAVAILABLE',
    504: 'GATEWAY_TIMEOUT'
  };

  app.setErrorHandler((error, request, reply) => {
    const rawStatus = Number.isInteger(error.status)
      ? error.status
      : (Number.isInteger(error.statusCode) ? error.statusCode : 500);
    const statusCode = rawStatus >= 400 && rawStatus < 600 ? rawStatus : 500;
    // App-level 502/503/504 are actionable (AI upstream/config/timeout), so keep
    // their messages. Internal 500s remain opaque; other 5xx stay hidden.
    const expose = statusCode < 500 || [502, 503, 504].includes(statusCode);
    const code = error.code || STATUS_CODES[statusCode] || 'ERROR';
    const requestId = request.id;

    if (statusCode >= 500) {
      request.log.error({ err: error, requestId }, 'request failed');
    } else if (statusCode >= 400) {
      request.log.info({ statusCode, code, requestId, method: request.method, url: request.url }, 'request rejected');
    }

    const payload = {
      error: expose ? error.message : 'Internal server error',
      code,
      requestId
    };
    if (error.retryAfter) reply.header('Retry-After', String(error.retryAfter));
    return reply.code(statusCode).send(payload);
  });

  return app;
}

async function start() {
  const app = createApp();
    await initializeSchema();

  const port = parseInt(process.env.PORT || '3001', 10);
  await app.listen({ port, host: process.env.HOST || '0.0.0.0' });

  const shutdown = async () => {
    await app.close();
    await closePool();
    process.exit(0);
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);

  return app;
}

if (require.main === module) {
  start().catch((error) => {
    console.error('[SERVER] Failed to start:', error.message);
    process.exit(1);
  });
}

module.exports = { createApp, start, watchClientDisconnect };
