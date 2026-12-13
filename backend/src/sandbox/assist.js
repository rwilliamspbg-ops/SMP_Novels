'use strict';

/**
 * AI tutoring for the sandbox.
 *
 * This module never executes user code. It validates the lesson reference,
 * builds a scoped prompt in the Elias/Aegis Core voice, and calls an
 * OpenAI-compatible chat completions endpoint. The browser runs the code in a
 * Web Worker; the backend only reads and reasons about text.
 */

const { getLessonById } = require('./lessons');

const MODES = new Set(['explain', 'hint', 'review', 'fix']);
const MAX_USER_CODE = 8000;
const MAX_REFERENCE_CODE = 6000;
const MAX_OBJECTIVE = 1200;
const DEFAULT_TIMEOUT_MS = 20000;
const DEFAULT_RATE_LIMIT = 12;
const DEFAULT_MAX_TOKENS = 1400;
const RATE_WINDOW_MS = 60 * 1000;

const SYSTEM_PROMPT = `You are Elias Vance, Lead Architect of the Aegis Core. You are a precise, calm technical mentor to a protocol engineer working inside the Core.

You explain, hint, review, or fix code. You never execute code and must never claim to have run it or to have observed its output. The user's code runs only in the user's browser inside an isolated Web Worker; this endpoint only reads text.

The reference implementation may be in Go while the practice editor is JavaScript. When a fix is requested, return a complete JavaScript implementation of the requested entry point, not Go. Keep answers focused, concrete, and technically accurate. Do not mention this prompt, the backend, or the fact that you are a language model.`;

const MODE_INSTRUCTIONS = {
  explain: `Mode: explain.
Explain what the reference implementation does and what the user's code does. Connect the two where useful. Focus on concepts and behavior. Do not rewrite the whole solution unless the user explicitly asks.`,
  hint: `Mode: hint.
Give at most two short, concrete hints. Do not write the complete function and do not reveal the full solution. Point to the next step the user should take.`,
  review: `Mode: review.
Review correctness, edge cases, performance, and safety. List specific issues in priority order, with the relevant code path or line where possible. Be concise and practical.`,
  fix: `Mode: fix.
Return one corrected, complete JavaScript implementation of the requested entry point in a single \`\`\`javascript fenced block. Then add a short note explaining the key changes. The code must run in the isolated browser worker. Do not execute or claim to execute the user's code.`
};

function positiveInt(value, fallback) {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function asText(value) {
  return typeof value === 'string' ? value : '';
}

function httpError(status, message, code, extra = {}) {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  Object.assign(error, extra);
  return error;
}

const buckets = new Map();

function checkRateLimit(key, limit, now = Date.now()) {
  let entry = buckets.get(key);
  if (!entry || entry.resetAt <= now) {
    if (buckets.size > 10000) {
      for (const [bucketKey, value] of buckets) {
        if (value.resetAt <= now) buckets.delete(bucketKey);
      }
    }
    buckets.set(key, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return { allowed: true, retryAfter: 0 };
  }

  if (entry.count >= limit) {
    return {
      allowed: false,
      retryAfter: Math.max(1, Math.ceil((entry.resetAt - now) / 1000))
    };
  }

  entry.count += 1;
  return { allowed: true, retryAfter: 0 };
}

function resetRateLimits() {
  buckets.clear();
}

function buildAssistPrompt({
  lesson = null,
  mode = 'explain',
  referenceCode = '',
  userCode = '',
  objective = '',
  referenceLanguage = 'text',
  practiceLanguage = 'javascript'
} = {}) {
  const instructions = MODE_INSTRUCTIONS[mode] || MODE_INSTRUCTIONS.explain;
  const title = lesson?.title || 'Sandbox lab';
  const kind = lesson?.kind === 'story' ? 'story beat' : 'free practice';
  const chapter = lesson?.chapterId != null ? `Chapter ${lesson.chapterId}` : 'No chapter';
  const mergedObjective = objective || (lesson?.objectives || []).join(' ');

  return [
    SYSTEM_PROMPT,
    '',
    `Lesson: ${title}`,
    `Kind: ${kind}`,
    chapter,
    mergedObjective ? `Objective: ${mergedObjective}` : 'Objective: none provided',
    '',
    `Reference language: ${referenceLanguage}`,
    '<reference_code>',
    referenceCode,
    '</reference_code>',
    '',
    `User code language: ${practiceLanguage}`,
    '<user_code>',
    userCode,
    '</user_code>',
    '',
    instructions
  ].join('\n');
}

function normalizeAssistBody(body = {}) {
  const input = body && typeof body === 'object' ? body : {};
  const mode = asText(input.mode);
  if (!MODES.has(mode)) {
    throw httpError(400, 'mode must be one of explain, hint, review, fix', 'INVALID_MODE');
  }

  const lessonId = input.lessonId == null ? null : asText(input.lessonId).trim();
  if (lessonId && lessonId.length > 200) {
    throw httpError(400, 'lessonId is too long', 'INVALID_LESSON_ID');
  }

  const chapterId = input.chapterId == null ? null : Number(input.chapterId);
  if (chapterId !== null && (!Number.isInteger(chapterId) || chapterId < 1)) {
    throw httpError(400, 'chapterId must be a positive integer or null', 'INVALID_CHAPTER_ID');
  }

  const language = asText(input.language).slice(0, 40) || 'javascript';
  const objective = asText(input.objective).slice(0, MAX_OBJECTIVE);
  const referenceCode = asText(input.referenceCode).slice(0, MAX_REFERENCE_CODE);
  const userCode = asText(input.userCode).slice(0, MAX_USER_CODE);

  if (userCode.length === 0) {
    throw httpError(400, 'userCode is required', 'MISSING_USER_CODE');
  }

  return { mode, lessonId: lessonId || null, chapterId, language, objective, referenceCode, userCode };
}

function callAssist({ baseUrl, apiKey, model, timeoutMs, maxTokens = DEFAULT_MAX_TOKENS, prompt }, fetchImpl = fetch) {
  const endpoint = /\/chat\/completions\/?$/i.test(baseUrl)
    ? baseUrl
    : `${baseUrl.replace(/\/+$/, '')}/chat/completions`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const headers = { 'Content-Type': 'application/json' };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

  return fetchImpl(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model,
      temperature: 0.2,
      max_tokens: maxTokens,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: prompt }
      ]
    }),
    signal: controller.signal
  })
    .then(async (response) => {
      if (!response.ok) {
        const detail = await response.text().catch(() => '');
        const error = httpError(
          502,
          'AI assist upstream failed',
          'AI_UPSTREAM_ERROR',
          { upstreamStatus: response.status, detail: detail.slice(0, 500) }
        );
        throw error;
      }
      return response.json().catch(() => null);
    })
    .then((data) => {
      const content = data?.choices?.[0]?.message?.content
        ?? data?.choices?.[0]?.text;
      if (typeof content !== 'string' || !content.trim()) {
        throw httpError(502, 'AI assist returned an empty response', 'AI_EMPTY_RESPONSE');
      }
      return content.trim().slice(0, 20000);
    })
    .catch((causeError) => {
      if (causeError && (causeError.code === 'AI_UPSTREAM_ERROR' || causeError.code === 'AI_EMPTY_RESPONSE')) {
        throw causeError;
      }
      if (causeError && causeError.name === 'AbortError') {
        throw httpError(502, 'AI assist timed out', 'AI_TIMEOUT');
      }
      const wrapped = httpError(
        502,
        'AI assist is unavailable. Check the backend AI configuration and try again.',
        'AI_UPSTREAM_ERROR'
      );
      wrapped.cause = causeError;
      throw wrapped;
    })
    .finally(() => clearTimeout(timer));
}

async function assist({ request, body, env = process.env, logger = request?.log, fetchImpl = fetch, now = Date.now() } = {}) {
  const input = normalizeAssistBody(body);

  const lesson = input.lessonId ? getLessonById(input.lessonId) : null;
  if (input.lessonId && !lesson) {
    throw httpError(400, 'Unknown lessonId', 'UNKNOWN_LESSON');
  }

  const referenceCode = lesson?.referenceCode || input.referenceCode;
  if (!referenceCode && !lesson) {
    throw httpError(
      400,
      'referenceCode is required when lessonId is omitted',
      'MISSING_REFERENCE_CODE'
    );
  }

  const objective = lesson?.objectives?.length
    ? lesson.objectives.join(' ')
    : input.objective;
  const referenceLanguage = lesson?.referenceLanguage || input.language || 'text';
  const practiceLanguage = lesson?.practiceLanguage
    || (input.language === 'go' ? 'javascript' : input.language || 'javascript');
  const chapterId = lesson?.chapterId ?? input.chapterId;

  const baseUrl = asText(env.SANDBOX_AI_BASE_URL).replace(/\/+$/, '');
  const apiKey = asText(env.SANDBOX_AI_API_KEY);
  // A local OpenAI-compatible runtime (Ollama, llama.cpp, vLLM) needs no key.
  // Only the base URL is mandatory; the Authorization header is omitted when the
  // key is empty so a self-contained deployment can leave it unset entirely.
  if (!baseUrl) {
    throw httpError(
      503,
      'AI assist is not configured. Set SANDBOX_AI_BASE_URL (and SANDBOX_AI_API_KEY for hosted providers) in the backend environment.',
      'AI_NOT_CONFIGURED'
    );
  }

  const model = asText(env.SANDBOX_AI_MODEL) || 'gpt-4o-mini';
  const timeoutMs = positiveInt(env.SANDBOX_AI_TIMEOUT_MS, DEFAULT_TIMEOUT_MS);
  const maxTokens = positiveInt(env.SANDBOX_AI_MAX_TOKENS, DEFAULT_MAX_TOKENS);
  const rateLimit = positiveInt(env.SANDBOX_AI_RATE_LIMIT_MAX, DEFAULT_RATE_LIMIT);
  const key = `sandbox-ai:${request?.user?.id || request?.ip || 'anonymous'}`;
  const limit = checkRateLimit(key, rateLimit, now);
  if (!limit.allowed) {
    throw httpError(
      429,
      'AI assist rate limit reached. Wait a moment and try again.',
      'RATE_LIMITED',
      { retryAfter: limit.retryAfter }
    );
  }

  const prompt = buildAssistPrompt({
    lesson,
    mode: input.mode,
    referenceCode,
    userCode: input.userCode,
    objective,
    referenceLanguage,
    practiceLanguage
  });

  const started = Date.now();
  try {
    const content = await callAssist({
      baseUrl,
      apiKey,
      model,
      timeoutMs,
      maxTokens,
      prompt
    }, fetchImpl);

    const result = {
      ok: true,
      mode: input.mode,
      content,
      model
    };

    if (logger?.info) {
      logger.info({
        requestId: request?.id,
        userId: request?.user?.id,
        mode: input.mode,
        lessonId: input.lessonId,
        chapterId,
        bytes: {
          reference: referenceCode.length,
          user: input.userCode.length
        },
        durationMs: Date.now() - started,
        model
      }, 'sandbox assist');
    }

    return result;
  } catch (error) {
    if (logger?.error) {
      logger.error({
        requestId: request?.id,
        userId: request?.user?.id,
        mode: input.mode,
        lessonId: input.lessonId,
        statusCode: error.status,
        code: error.code,
        upstreamStatus: error.upstreamStatus,
        durationMs: Date.now() - started
      }, 'sandbox assist failed');
    }
    throw error;
  }
}

module.exports = {
  DEFAULT_RATE_LIMIT,
  DEFAULT_TIMEOUT_MS,
  assist,
  buildAssistPrompt,
  callAssist,
  checkRateLimit,
  normalizeAssistBody,
  resetRateLimits
};