'use strict';

/**
 * Rate-limit store adapters for @fastify/rate-limit.
 *
 * The deployment is a single Postgres-backed service today, but the limiter
 * itself is deliberately an interface: @fastify/rate-limit only needs
 * `incr(key, callback, timeWindowMs, max)`, `read(...)`, `decr(...)` and
 * `child(options)`. The Postgres implementation keeps counters in a table so
 * every replica (or every process against the same database) shares them.
 *
 * `memory` is an explicit, logged fallback for local development only. It is
 * per-process and gives a false sense of protection as soon as more than one
 * instance serves traffic.
 */

const DEFAULT_TABLE = 'rate_limit_windows';

const TABLE_NAME_PATTERN = /^[a-z_][a-z0-9_]{0,62}$/;

function assertTableName(table) {
  if (typeof table !== 'string' || !TABLE_NAME_PATTERN.test(table)) {
    throw new Error(`Invalid rate-limit table name: ${String(table)}`);
  }
}

function callback(callback, error, result) {
  if (error) callback(error);
  else callback(null, result);
}

/**
 * Shared, durable rate-limit counters backed by PostgreSQL.
 *
 * The counter window is fixed: the first request in a window starts it, and
 * the window expires at `window_start + timeWindowMs`. Expired rows are
 * treated as empty without a blocking scan, and `cleanup()` can drop them.
 */
class PostgresRateLimitStore {
  constructor(pool, options = {}) {
    if (!pool || typeof pool.query !== 'function') {
      throw new Error('PostgresRateLimitStore requires a pg Pool');
    }
    this.pool = pool;
    this.table = options.table || DEFAULT_TABLE;
    assertTableName(this.table);
  }

  _sql() {
    return this.table;
  }

  incr(key, cb, timeWindow, max) {
    const now = Date.now();
    const windowMs = Math.max(1, Math.trunc(Number(timeWindow) || 60000));
    const expiresAt = now + windowMs;
    const text = `
      INSERT INTO ${this._sql()} (key, window_start, expires_at, count)
      VALUES ($1, $2, $3, 1)
      ON CONFLICT (key) DO UPDATE
      SET count = CASE
            WHEN ${this._sql()}.expires_at <= $2 THEN 1
            ELSE ${this._sql()}.count + 1
          END,
          window_start = CASE
            WHEN ${this._sql()}.expires_at <= $2 THEN $2
            ELSE ${this._sql()}.window_start
          END,
          expires_at = CASE
            WHEN ${this._sql()}.expires_at <= $2 THEN $3
            ELSE ${this._sql()}.expires_at
          END
      RETURNING count, expires_at - $2 AS ttl
    `;

    return this.pool.query(text, [key, now, expiresAt])
      .then((result) => callback(cb, null, {
        current: result.rows[0].count,
        ttl: Number(result.rows[0].ttl)
      }))
      .catch((error) => callback(cb, error));
  }

  read(key, cb, timeWindow, max) {
    const now = Date.now();
    const text = `
      SELECT count, GREATEST(expires_at - $1, 0)::int AS ttl
      FROM ${this._sql()}
      WHERE key = $1 AND expires_at > $1
    `;

    return this.pool.query(text, [now])
      .then((result) => callback(cb, null, result.rows[0]
        ? { current: result.rows[0].count, ttl: Number(result.rows[0].ttl) }
        : { current: 0, ttl: 0 }))
      .catch((error) => callback(cb, error));
  }

  decr(key, cb, timeWindow, max) {
    const now = Date.now();
    const text = `
      UPDATE ${this._sql()}
      SET count = GREATEST(count - 1, 0)
      WHERE key = $1 AND expires_at > $2
      RETURNING count, expires_at - $2 AS ttl
    `;

    return this.pool.query(text, [key, now])
      .then((result) => callback(cb, null, result.rows[0]
        ? { current: result.rows[0].count, ttl: Number(result.rows[0].ttl) }
        : { current: 0, ttl: 0 }))
      .catch((error) => callback(cb, error));
  }

  reset(key) {
    return this.pool.query(`DELETE FROM ${this._sql()} WHERE key = $1`, [key]);
  }

  cleanup(olderThanMs = 24 * 60 * 60 * 1000) {
    const cutoff = Date.now() - Math.max(0, Number(olderThanMs) || 0);
    return this.pool.query(
      `DELETE FROM ${this._sql()} WHERE expires_at < $1`,
      [cutoff]
    );
  }

  /**
   * @fastify/rate-limit calls `child` for route-level limits. Keys are
   * already namespaced per route by the route keyGenerator, so the same
   * shared store (and therefore the same counters) is correct.
   */
  child() {
    return this;
  }
}

/**
 * In-memory fallback. Explicitly not shared: each process has its own
 * counters, so this is only safe when a single process serves all traffic.
 */
class MemoryRateLimitStore {
  constructor() {
    this.windows = new Map();
  }

  _current(key, now, timeWindow) {
    const entry = this.windows.get(key);
    if (!entry || entry.window_start + timeWindow <= now) {
      return { count: 0, window_start: now, expires_at: now + timeWindow };
    }
    return entry;
  }

  incr(key, cb, timeWindow, max) {
    const now = Date.now();
    const windowMs = Math.max(1, Math.trunc(Number(timeWindow) || 60000));
    const current = this._current(key, now, windowMs);
    const count = current.count + 1;
    this.windows.set(key, {
      count,
      window_start: current.window_start,
      expires_at: current.expires_at
    });
    callback(cb, null, { current: count, ttl: Math.max(0, current.expires_at - now) });
  }

  read(key, cb, timeWindow, max) {
    const now = Date.now();
    const windowMs = Math.max(1, Math.trunc(Number(timeWindow) || 60000));
    const current = this._current(key, now, windowMs);
    if (current.count === 0) {
      callback(cb, null, { current: 0, ttl: 0 });
      return;
    }
    callback(cb, null, { current: current.count, ttl: Math.max(0, current.expires_at - now) });
  }

  decr(key, cb, timeWindow, max) {
    const now = Date.now();
    const windowMs = Math.max(1, Math.trunc(Number(timeWindow) || 60000));
    const current = this._current(key, now, windowMs);
    const count = Math.max(0, current.count - 1);
    this.windows.set(key, {
      count,
      window_start: current.window_start,
      expires_at: current.expires_at
    });
    callback(cb, null, { current: count, ttl: Math.max(0, current.expires_at - now) });
  }

  reset(key) {
    this.windows.delete(key);
  }

  cleanup() {
    const now = Date.now();
    for (const [key, entry] of this.windows) {
      if (entry.expires_at < now) this.windows.delete(key);
    }
  }

  child() {
    return this;
  }
}

function createPostgresRateLimitStore(pool, options = {}) {
  return new PostgresRateLimitStore(pool, options);
}

function createRateLimitStore({ pool, backend, table } = {}) {
  const mode = String(backend || process.env.RATE_LIMIT_STORE || 'postgres').toLowerCase();
  if (mode === 'postgres') {
    return new PostgresRateLimitStore(pool, { table });
  }
  if (mode === 'memory') {
    return new MemoryRateLimitStore();
  }
  throw new Error(
    `Unsupported RATE_LIMIT_STORE "${mode}". Use "postgres" (shared) or "memory" (single process only).`
  );
}

function createFastifyStoreAdapter(store) {
  return class FastifyRateLimitStoreAdapter {
    constructor() {
      this.store = store;
    }

    incr(key, cb, timeWindow, max) {
      return this.store.incr(key, cb, timeWindow, max);
    }

    read(key, cb, timeWindow, max) {
      return this.store.read(key, cb, timeWindow, max);
    }

    decr(key, cb, timeWindow, max) {
      return this.store.decr(key, cb, timeWindow, max);
    }

    child() {
      return this;
    }
  };
}

async function ensureRateLimitTable(client) {
  assertTableName(DEFAULT_TABLE);
  await client.query(`
    CREATE TABLE IF NOT EXISTS ${DEFAULT_TABLE} (
      key TEXT PRIMARY KEY,
      window_start BIGINT NOT NULL,
      expires_at BIGINT NOT NULL,
      count INTEGER NOT NULL DEFAULT 0
    )
  `);
  await client.query(
    `CREATE INDEX IF NOT EXISTS rate_limit_windows_expires_at_idx
     ON ${DEFAULT_TABLE} (expires_at)`
  );
}

module.exports = {
  DEFAULT_TABLE,
  MemoryRateLimitStore,
  PostgresRateLimitStore,
  ensureRateLimitTable,
  createFastifyStoreAdapter,
  createPostgresRateLimitStore,
  createRateLimitStore
};