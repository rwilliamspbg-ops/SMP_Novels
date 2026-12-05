const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { mkdtempSync, writeFileSync, rmSync } = require('node:fs');
const os = require('node:os');
const { join, resolve } = require('node:path');

const scanner = resolve(__dirname, '..', 'scripts', 'secret-scan.mjs');

function tempDir(label) {
  return mkdtempSync(join(os.tmpdir(), `secret-scan-${label}-`));
}

function scan(dir) {
  return spawnSync(process.execPath, [scanner, '--path', dir], { encoding: 'utf8' });
}

function withTempDir(label, fn) {
  const dir = tempDir(label);
  try {
    return fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('clean temp directory passes', () => {
  withTempDir('clean', (dir) => {
    writeFileSync(join(dir, 'README.md'), '# Project\nNo credentials here.\n');
    const result = scan(dir);
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.match(result.stdout, /clean/);
    assert.ok(!result.stderr.includes('fatal'), 'scanner leaked a git error on stderr');
  });
});

test('placeholder-only .env.example passes', () => {
  withTempDir('placeholder', (dir) => {
    writeFileSync(join(dir, '.env.example'), 'API_KEY=CHANGE_ME_...\nDB_PASSWORD=CHANGE_ME_..._32_hex_chars\n');
    const result = scan(dir);
    assert.equal(result.status, 0, result.stdout + result.stderr);
  });
});

test('fake provider key fails and is not printed', () => {
  withTempDir('positive', (dir) => {
    const fake = `sk_live_${'0123456789abcdef'.repeat(2)}`;
    writeFileSync(join(dir, 'config.js'), `const API_KEY="${fake}";\n`);
    const result = scan(dir);
    assert.equal(result.status, 1, 'expected a finding');
    assert.match(result.stdout, /config\.js/);
    assert.match(result.stdout, /API_KEY/);
    assert.ok(!`${result.stdout}${result.stderr}`.includes(fake), 'scanner printed the secret value');
  });
});

test('64-hex JWT_SECRET fails and is not printed', () => {
  withTempDir('hex', (dir) => {
    const fakeHex = 'a'.repeat(64);
    writeFileSync(join(dir, 'config.js'), `const JWT_SECRET="${fakeHex}";\n`);
    const result = scan(dir);
    assert.equal(result.status, 1, 'expected a finding');
    assert.match(result.stdout, /JWT_SECRET/);
    assert.ok(!`${result.stdout}${result.stderr}`.includes(fakeHex), 'scanner printed the secret value');
  });
});

test('labeled secret in a markdown doc fails and is not printed', () => {
  withTempDir('doc', (dir) => {
    const fakeHex = 'b'.repeat(64);
    writeFileSync(join(dir, 'RUNBOOK.md'), `**JWT_SECRET:** \`${fakeHex}\`\n`);
    const result = scan(dir);
    assert.equal(result.status, 1, 'expected a finding');
    assert.match(result.stdout, /RUNBOOK\.md/);
    assert.match(result.stdout, /JWT_SECRET/);
    assert.ok(!`${result.stdout}${result.stderr}`.includes(fakeHex), 'scanner printed the secret value');
  });
});