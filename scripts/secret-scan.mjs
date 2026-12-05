#!/usr/bin/env node
/**
 * Dependency-free secret scanner.
 *
 * Usage:
 *   node scripts/secret-scan.mjs                 # scan git-tracked files at repo root
 *   node scripts/secret-scan.mjs --path <dir>     # scan every file under <dir>
 *
 * Findings are printed as:  <file>:<line>:<rule>:<key> (value length N)
 * The matched value is never printed. Exit code 1 when at least one finding exists.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, relative, extname, resolve } from 'node:path';

const PROVIDER_RULES = [
  { id: 'stripe-live-key', re: /\bsk_live_[0-9a-zA-Z]{16,}/g, label: 'Stripe live secret key' },
  { id: 'openai-key', re: /\bsk-(?:proj-|ant-)?[A-Za-z0-9_-]{30,}/g, label: 'OpenAI-style API key' },
  { id: 'aws-access-key', re: /\bAKIA[0-9A-Z]{16}\b/g, label: 'AWS access key ID' },
  { id: 'slack-token', re: /\bxox[baprs]-[0-9A-Za-z-]{10,}/g, label: 'Slack token' },
  { id: 'github-token', re: /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{20,})\b/g, label: 'GitHub token' },
  { id: 'private-key', re: /-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY-----/g, label: 'Private key block' },
  { id: 'jwt', re: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, label: 'JWT' },
  { id: 'url-credentials', re: /\b[a-z][a-z0-9+.-]*:\/\/[^\s/@:?#]+:[^\s@/]+@/gi, label: 'URL with embedded credentials' },
];

const ASSIGNMENT = /\b([A-Za-z][A-Za-z0-9_.-]*)\s*[=:]\s*["']?([^\s"'#]+)/g;

// Docs/comments: label followed by a long token, e.g. **JWT_SECRET:** `abc...`.
const DOC_LABELED = /\b(JWT_SECRET|API_?KEY|SECRET|TOKEN|PASSWORD|DB_?PASSWORD|STRIPE_?SECRET_?KEY|OPENAI_?API_?KEY|PINECONE_?API_?KEY|SLACK_?WEBHOOK_?URL)\b[^\n]{0,40}?[`"']?([A-Za-z0-9_\-]{32,})[`"']?/gi;

const SECRET_KEY_PATTERN = /(SECRET|TOKEN|PASSWORD|PASSWD|API_?KEY|PRIVATE_?KEY|CREDENTIAL|WEBHOOK)/i;
const DOC_EXT = new Set(['.md', '.txt', '.rst', '.html', '.htm', '.json', '.yml', '.yaml', '.ini', '.cfg', '.conf']);
const SKIP_DIRS = new Set(['.git', 'node_modules', 'dist', 'build', 'coverage', '.venv', 'venv', 'vendor']);
const SKIP_FILES = new Set(['package-lock.json', 'npm-shrinkwrap.json']);

function entropy(value) {
  const counts = new Map();
  for (const ch of value) counts.set(ch, (counts.get(ch) || 0) + 1);
  let sum = 0;
  for (const n of counts.values()) {
    const p = n / value.length;
    sum -= p * Math.log2(p);
  }
  return sum;
}

function isPlaceholder(value) {
  const v = value.trim().replace(/^["']|["']$/g, '');
  if (!v) return true;
  if (/^(?:change[_-]?me|placeholder|xxx+|your[_-]|<[^>]*>|example|redacted|none|null|todo|fixme|dummy|insert|replace|set[_-]?me|generate[_-]?with)/i.test(v)) return true;
  if (/<[^>]*>/.test(v)) return true;
  if (/^\$\{.*\}$/.test(v)) return true; // shell expansion / template default, not a literal
  if (/^[.*_\-\s]+$/.test(v)) return true;
  return false;
}

function hasProviderPrefix(value) {
  return /^(?:sk_live_|sk_test_|sk-proj-|AKIA|xox[baprs]-|gh[pousr]_|github_pat_|-----BEGIN )/.test(value);
}

function looksLikeSecret(value, key = '') {
  const v = value.trim().replace(/^["']|["']$/g, '');
  if (isPlaceholder(v)) return false;
  if (hasProviderPrefix(v)) return true;
  if (/^[0-9a-f]{32,}$/i.test(v)) return true;
  if (SECRET_KEY_PATTERN.test(key) && v.length >= 16) return true;
  if (!v.includes('://') && v.length >= 40 && entropy(v) >= 3.8) return true;
  return false;
}

function isSecretKey(key) {
  // Config/env keys are uppercase; this keeps local camelCase variables out.
  if (!/^[A-Z][A-Z0-9_]*$/.test(key)) return false;
  if (!/(SECRET|API_KEY|PRIVATE_KEY|ACCESS_KEY|TOKEN|PASSWORD|PASSWD|WEBHOOK)/.test(key)) return false;
  if (/(_RE|_PATTERN|_HASH|_NAME|_LIST|_COUNT|_LEN|_ARRAY|_MAP)$/.test(key)) return false;
  return true;
}

function isSuspectValue(value) {
  if (/^(?:\$|process\.env|import\.meta\.env|config\.|this\.|require\()/.test(value)) return true;
  if (value.includes('${') || value.includes(':?')) return true;
  return false;
}

function lineFindings(line, filePath) {
  const findings = new Map();
  const add = (rule, key, length = 0) => {
    const id = `${filePath}:${rule.id}`;
    if (!findings.has(id)) findings.set(id, { rule: rule.label, key, length });
  };

  for (const rule of PROVIDER_RULES) {
    rule.lastIndex = 0;
    const match = rule.re.exec(line);
    if (!match) continue;
    if (rule.id === 'url-credentials' && /<[^>]*>|\*\*\*|changeme|example/i.test(match[0])) continue;
    if (rule.id === 'url-credentials' && /:\/\/[^:/\s]+:(?:pass|password|test|example|changeme|\*\*\*|<[^>]*>)@/i.test(match[0])) continue;
    add(rule, '-', match[0].length);
  }

  ASSIGNMENT.lastIndex = 0;
  let assignment;
  while ((assignment = ASSIGNMENT.exec(line)) !== null) {
    const key = assignment[1];
    const value = assignment[2];
    if (!isSecretKey(key) || isSuspectValue(value)) continue;
    if (looksLikeSecret(value, key)) {
      add({ id: `assigned:${key}`, label: 'secret assignment' }, key, value.length);
    }
  }

  if (DOC_EXT.has(extname(filePath).toLowerCase())) {
    DOC_LABELED.lastIndex = 0;
    let labeled;
    while ((labeled = DOC_LABELED.exec(line)) !== null) {
      const key = labeled[1];
      const value = labeled[2];
      if (looksLikeSecret(value, key)) {
        add({ id: `labeled:${key}`, label: 'documented secret' }, key, value.length);
      }
    }
  }

  return [...findings.values()];
}

function walk(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.isFile()) out.push(full);
  }
  return out;
}

function trackedFiles(root) {
  try {
    const stdout = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    return stdout.split('\0').filter(Boolean).map((p) => join(root, p));
  } catch {
    return walk(root);
  }
}

function main() {
  const args = process.argv.slice(2);
  const pathArg = args[args.indexOf('--path') + 1];
  const root = resolve(pathArg || process.cwd());
  const files = pathArg ? walk(root) : trackedFiles(root);
  const findings = [];

  for (const file of files) {
    let text;
    try {
      const buffer = readFileSync(file);
      if (buffer.includes(0)) continue; // binary
      text = buffer.toString('utf8');
    } catch {
      continue;
    }
    const display = relative(process.cwd(), file) || file;
    text.split(/\r?\n/).forEach((line, index) => {
      for (const finding of lineFindings(line, display)) {
        findings.push({ file: display, line: index + 1, rule: finding.rule, key: finding.key, length: finding.length });
      }
    });
  }

  for (const finding of findings) {
    console.log(`${finding.file}:${finding.line}:${finding.rule}:${finding.key} (value length ${finding.length})`);
  }
  if (findings.length > 0) {
    console.error(`\nSecret scan: ${findings.length} finding(s). Values are not printed.`);
    process.exitCode = 1;
  } else {
    console.log('Secret scan: clean.');
  }
}

main();