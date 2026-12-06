'use strict';

/**
 * Best-effort security alerting.
 *
 * Two sinks:
 *   1. A structured log line (always, when a logger is supplied).
 *   2. An optional JSON webhook, configured with SECURITY_ALERT_WEBHOOK_URL.
 *
 * Alerting must never break the request path: webhook failures are logged and
 * swallowed. The payload contains no passwords, tokens, or hashes. It is a
 * generic JSON contract, not a SIEM integration; point it at a collector or a
 * tiny bridge that understands the shape.
 */

const DEFAULT_TIMEOUT_MS = 2000;
const SECRET_KEY_PATTERN = /pass|token|secret|hash|authorization|cookie|api[_-]?key/i;

function safeLabel(value, maxLength = 128) {
  return String(value ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .slice(0, maxLength);
}

function redact(details) {
  const safe = {};
  for (const [key, value] of Object.entries(details || {})) {
    if (SECRET_KEY_PATTERN.test(key)) continue;
    if (value instanceof Date) {
      safe[key] = value.toISOString();
    } else if (value === null || typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
      safe[key] = value;
    } else {
      safe[key] = safeLabel(JSON.stringify(value));
    }
  }
  return safe;
}

class SecurityAlerts {
  constructor({ logger, webhookUrl = process.env.SECURITY_ALERT_WEBHOOK_URL || '', timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
    if (!logger || typeof logger.warn !== 'function' || typeof logger.error !== 'function') {
      throw new Error('SecurityAlerts requires a logger with warn() and error()');
    }
    this.logger = logger;
    this.webhookUrl = String(webhookUrl || '').trim();
    this.timeoutMs = Math.max(250, Number(timeoutMs) || DEFAULT_TIMEOUT_MS);
  }

  async emit(event, details = {}) {
    const safeDetails = redact(details);
    const payload = {
      event: safeLabel(event, 128),
      timestamp: new Date().toISOString(),
      ...safeDetails
    };

    this.logger.warn({ event: payload.event, ...safeDetails }, 'security event');

    if (!this.webhookUrl) return;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const response = await fetch(this.webhookUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal
      });
      if (!response.ok) {
        this.logger.error(
          { event: payload.event, status: response.status },
          'security alert webhook returned a non-2xx response'
        );
      }
    } catch (error) {
      this.logger.error(
        { event: payload.event, reason: error && error.name ? error.name : 'request_failed' },
        'security alert webhook failed'
      );
    } finally {
      clearTimeout(timer);
    }
  }
}

module.exports = { SecurityAlerts, safeLabel, redact };