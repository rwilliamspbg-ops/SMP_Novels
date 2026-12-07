#!/usr/bin/env node
'use strict';

/**
 * Seed the local demo reader (`demo`) using the application's database layer.
 *
 * Demo-only. The script refuses to run when NODE_ENV=production unless
 * ALLOW_DEMO_SEED=true is set explicitly.
 *
 * Usage:
 *   node scripts/seed-demo.js [--reset-progress] [--env-file <path>]
 *
 * Environment:
 *   DEMO_PASSWORD   password for the demo account (10-128 chars)
 *   DEMO_MODE=1     allow generating a random demo-only password when
 *                   DEMO_PASSWORD is unset
 *   ALLOW_DEMO_SEED=1  required to run when NODE_ENV=production
 *
 * The database connection comes from the normal backend environment
 * (DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASSWORD), loaded from the selected
 * env file. The script is idempotent: running it again updates the password.
 */

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');

function usage() {
  return [
    'Usage: node scripts/seed-demo.js [--reset-progress] [--env-file <path>]',
    '',
    'Creates or updates the local demo reader (username: demo).',
    'Demo-only: never run against production data.',
    '',
    '  --reset-progress  also delete the demo reader progress and votes',
    `  --env-file       env file to load (default: backend/.env, else .env)`,
    ''
  ].join('\n');
}

function parseArgs(argv) {
  const options = { resetProgress: false, envFile: null };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--help' || arg === '-h') options.help = true;
    else if (arg === '--reset-progress') options.resetProgress = true;
    else if (arg === '--env-file') {
      options.envFile = argv[index + 1] || null;
      index += 1;
    } else if (arg.startsWith('--env-file=')) options.envFile = arg.slice('--env-file='.length);
    else throw new Error(`Unknown argument: ${arg}`);
  }
  return options;
}

function pickEnvFile(explicit) {
  if (explicit) return path.resolve(explicit);
  const local = path.join(ROOT, 'backend', '.env');
  if (fs.existsSync(local)) return local;
  return path.join(ROOT, '.env');
}

async function main() {
  let options;
  try {
    options = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error(`seed-demo: ${error.message}\n\n${usage()}`);
    return 2;
  }

  if (options.help) {
    console.log(usage());
    return 0;
  }

  const envFile = pickEnvFile(options.envFile);
  const { loadEnvFile, resolveDemoPassword, assertDemoSeedAllowed, seedDemo } =
    require('../backend/src/demoSeed');

  loadEnvFile(envFile);

  try {
    assertDemoSeedAllowed();
    const { password, generated } = resolveDemoPassword({
      demoMode: process.env.DEMO_MODE,
      demoPassword: process.env.DEMO_PASSWORD
    });

    const result = await seedDemo({
      password,
      resetProgress: options.resetProgress
    });

    const state = result.created ? 'created' : 'updated';
    const generatedNote = generated
      ? ' (generated password; this is the only time it is shown)'
      : '';
    console.log(
      `Demo login: username=${result.username} password=${password} ` +
        `[${state}${options.resetProgress ? '; progress reset' : ''}; demo-only, never use in production]${generatedNote}`
    );
    return 0;
  } catch (error) {
    console.error(`seed-demo: ${error.message}`);
    return 1;
  }
}

if (require.main === module) {
  main().then((code) => process.exit(code)).catch((error) => {
    console.error(`seed-demo: ${error.message}`);
    process.exit(1);
  });
}

module.exports = { main, parseArgs, pickEnvFile };