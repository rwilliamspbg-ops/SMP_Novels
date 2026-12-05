'use strict';

const { spawn } = require('node:child_process');
const crypto = require('node:crypto');

const PORT = 3117;
const BASE = `http://127.0.0.1:${PORT}`;
const suffix = crypto.randomBytes(4).toString('hex');

function waitForServer(timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  return new Promise((resolve, reject) => {
    const timer = setInterval(async () => {
      try {
        const res = await fetch(`${BASE}/health`);
        if (res.ok) { clearInterval(timer); resolve(); }
      } catch { /* not ready */ }
      if (Date.now() > deadline) { clearInterval(timer); reject(new Error('server did not start')); }
    }, 100);
  });
}

async function login(username, password) {
  const res = await fetch(`${BASE}/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username, password })
  });
  const body = await res.json().catch(() => ({}));
  return { status: res.status, body, retryAfter: res.headers.get('retry-after') };
}

async function main() {
  const child = spawn(process.execPath, ['src/server_fastify.js'], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      DB_PORT: '55434',
      DB_NAME: 'interactive_novel_test',
      DB_USER: 'postgres',
      DB_PASSWORD: 'wave2_test_pw',
      NODE_ENV: 'test',
      LOG_LEVEL: 'info',
      PORT: String(PORT),
      LOGIN_MAX_FAILURES: '3',
      LOGIN_ALERT_AFTER: '2',
      LOGIN_LOCKOUT_SECONDS: '2',
      LOGIN_IP_MAX_FAILURES: '1000'
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let logs = '';
  child.stdout.on('data', (c) => { logs += c; });
  child.stderr.on('data', (c) => { logs += c; });

  try {
    await waitForServer();

    const username = `smoke_${suffix}`;
    const reg = await fetch(`${BASE}/auth/register`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username, password: 'password123' })
    });
    console.log('register', reg.status);

    console.log('wrong1', await login(username, 'wrongpass1'));
    console.log('wrong2', await login(username, 'wrongpass2'));
    console.log('wrong3', await login(username, 'wrongpass3'));
    const locked = await login(username, 'password123');
    console.log('correct-while-locked', locked);
    console.log('retry-after', locked.retryAfter);

    await new Promise((r) => setTimeout(r, 2500));
    console.log('correct-after-lock', await login(username, 'password123'));
  } finally {
    child.kill('SIGTERM');
    await new Promise((r) => child.once('exit', r));
    if (logs.trim()) console.log('--- server log tail ---\n', logs.slice(-3000));
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});