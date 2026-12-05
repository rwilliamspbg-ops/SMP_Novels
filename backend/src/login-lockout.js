'use strict';

const crypto = require('crypto');

const { safeLabel } = require('./security-alerts');

const DEFAULT_OPTIONS = {
  windowSeconds: 900,
  maxFailures: 10,
  lockSeconds: 900,
  ipMaxFailures: 30,
  ipWindowSeconds: 900,
  ipLockSeconds: 900,
  alertAfter: 5
};

function positiveInt(value, fallback) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.trunc(parsed) : fallback;
}

function accountScopeFor(username) {
  const normalized = String(username ?? '').trim().toLowerCase();
  if (!normalized) return 'account:';
  if (normalized.length <= 128) return `account:${normalized}`;
  return `account:sha256:${crypto.createHash('sha256').update(normalized).digest('hex')}`;
}

function parseLock(row) {
  if (!row || !row.locked_until) return null;
  const until = new Date(row.locked_until).getTime();
  if (!Number.isFinite(until) || until <= Date.now()) return null;
  return { ...row, lockedUntil: new Date(row.locked_until), retryAfter: Math.max(1, Math.ceil((until - Date.now()) / 1000)) };
}

/**
 * Shared login throttling and lockout state.
 *
 * Two scopes are counted:
 *   account:<username>  - stops password guessing against one account, even
 *                         from many IPs.
 *   ip:<ip>             - stops one source from spraying many accounts.
 *
 * State is in Postgres, so it survives restarts and is shared by replicas.
 * A successful login clears only the account scope; the IP scope is kept so
 * a valid account cannot be used to reset a spraying source.
 */
class LoginLockout {
  constructor(pool, alerts, options = {}) {
    if (!pool || typeof pool.query !== 'function') {
      throw new Error('LoginLockout requires a pg Pool');
    }
    this.pool = pool;
    this.alerts = alerts;
    this.windowSeconds = positiveInt(options.windowSeconds, DEFAULT_OPTIONS.windowSeconds);
    this.maxFailures = positiveInt(options.maxFailures, DEFAULT_OPTIONS.maxFailures);
    this.lockSeconds = positiveInt(options.lockSeconds, DEFAULT_OPTIONS.lockSeconds);
    this.ipMaxFailures = positiveInt(options.ipMaxFailures, DEFAULT_OPTIONS.ipMaxFailures);
    this.ipWindowSeconds = positiveInt(options.ipWindowSeconds, DEFAULT_OPTIONS.ipWindowSeconds);
    this.ipLockSeconds = positiveInt(options.ipLockSeconds, DEFAULT_OPTIONS.ipLockSeconds);
    this.alertAfter = positiveInt(options.alertAfter, DEFAULT_OPTIONS.alertAfter);
  }

  _readScope(scope) {
    return this.pool.query(
      `SELECT scope, failures, first_failed_at, last_failed_at, locked_until
       FROM login_attempts
       WHERE scope = $1`,
      [scope]
    ).then((result) => result.rows[0] || null);
  }

  _recordScope(scope, maxFailures, windowSeconds, lockSeconds) {
    const text = `
      WITH prev AS (
        SELECT failures, first_failed_at
        FROM login_attempts
        WHERE scope = $1
      ), next AS (
        SELECT
          CASE WHEN prev.failures IS NULL
                  OR prev.first_failed_at < now() - make_interval(secs => $3::int)
                THEN 1
                ELSE prev.failures + 1
              END AS failures,
          CASE WHEN prev.failures IS NULL
                  OR prev.first_failed_at < now() - make_interval(secs => $3::int)
                THEN now()
                ELSE prev.first_failed_at
              END AS first_failed_at
        FROM (SELECT 1) AS dummy
        LEFT JOIN prev ON true
      )
      INSERT INTO login_attempts (scope, failures, first_failed_at, last_failed_at, locked_until)
      SELECT $1, n.failures, n.first_failed_at, now(),
        CASE WHEN n.failures >= $2::int
          THEN now() + make_interval(secs => $4::int)
          ELSE NULL
        END
      FROM next n
      ON CONFLICT (scope) DO UPDATE SET
        failures = EXCLUDED.failures,
        first_failed_at = EXCLUDED.first_failed_at,
        last_failed_at = now(),
        locked_until = EXCLUDED.locked_until
      RETURNING scope, failures, first_failed_at, last_failed_at, locked_until
    `;
    return this.pool.query(text, [scope, maxFailures, windowSeconds, lockSeconds])
      .then((result) => result.rows[0]);
  }

  /**
   * Check both scopes before a password is verified. Returns the active lock
   * with the longest remaining time, or a clean result.
   */
  async check(username, ip) {
    const scopes = [accountScopeFor(username), `ip:${ip}`];
    const rows = await Promise.all(scopes.map((scope) => this._readScope(scope)));

    let active = null;
    for (const row of rows) {
      if (!row) continue;
      const locked = parseLock(row);
      if (locked) {
        if (!active || locked.lockedUntil.getTime() > active.lockedUntil.getTime()) active = locked;
      } else if (row.locked_until) {
        // A lock that has expired must not poison the next attempt.
        await this.pool.query('DELETE FROM login_attempts WHERE scope = $1', [row.scope]);
      }
    }

    if (!active) return { locked: false, retryAfter: 0, scope: null, failures: 0 };
    return {
      locked: true,
      retryAfter: active.retryAfter,
      scope: active.scope,
      failures: active.failures,
      lockedUntil: active.lockedUntil
    };
  }

  async recordFailure(username, ip) {
    const [account, ipAttempt] = await Promise.all([
      this._recordScope(accountScopeFor(username), this.maxFailures, this.windowSeconds, this.lockSeconds),
      this._recordScope(`ip:${ip}`, this.ipMaxFailures, this.ipWindowSeconds, this.ipLockSeconds)
    ]);

    const accountLocked = parseLock(account);
    if (accountLocked) {
      await this.alerts.emit('login_lockout', {
        scope: 'account',
        username: safeLabel(username),
        ip: safeLabel(ip),
        failures: account.failures,
        lockedUntil: accountLocked.lockedUntil.toISOString()
      });
    } else if (account.failures === this.alertAfter) {
      await this.alerts.emit('login_failure_spike', {
        scope: 'account',
        username: safeLabel(username),
        ip: safeLabel(ip),
        failures: account.failures,
        threshold: this.alertAfter
      });
    }

    const ipLocked = parseLock(ipAttempt);
    if (ipLocked) {
      await this.alerts.emit('login_ip_lockout', {
        scope: 'ip',
        username: safeLabel(username),
        ip: safeLabel(ip),
        failures: ipAttempt.failures,
        lockedUntil: ipLocked.lockedUntil.toISOString()
      });
    }

    return { account, ip: ipAttempt };
  }

  async reset(username) {
    return this.pool.query('DELETE FROM login_attempts WHERE scope = $1', [accountScopeFor(username)]);
  }

  async cleanup(olderThanSeconds = 24 * 60 * 60) {
    return this.pool.query(
      `DELETE FROM login_attempts
       WHERE last_failed_at < now() - make_interval(secs => $1::int)`,
      [Math.max(0, Math.trunc(Number(olderThanSeconds) || 0))]
    );
  }
}

module.exports = {
  DEFAULT_OPTIONS,
  LoginLockout,
  accountScopeFor
};