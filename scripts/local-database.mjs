#!/usr/bin/env node

import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import pg from 'pg';
import { APP_LOGIN, migrate } from './migrate.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const IMAGE = 'ask-me-rag-db-test:pg17';
const PASSWORD = 'local-only';
const DEV = { container: 'ask-me-rag-db-dev', port: 54329 };
const TEST = { container: 'ask-me-rag-db-test', port: 54330 };

const adminUrl = ({ port }) => `postgresql://postgres:${PASSWORD}@127.0.0.1:${port}/ask_me_rag`;
const appUrl = ({ port }) => `postgresql://${APP_LOGIN}:${PASSWORD}@127.0.0.1:${port}/ask_me_rag`;

function docker(args, options = {}) {
  const result = spawnSync('docker', args, { cwd: root, encoding: 'utf8', ...options });
  if (result.error) throw result.error;
  return result;
}

function requireDocker(args, options) {
  const result = docker(args, options);
  if (result.status !== 0) throw new Error(`docker ${args[0]} falhou: ${result.stderr ?? ''}`.trim());
}

async function waitUntilReady(target) {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    const client = new pg.Client({ connectionString: adminUrl(target), connectionTimeoutMillis: 1_000 });
    try {
      await client.connect();
      await client.query('select 1');
      return;
    } catch {
      await sleep(500);
    } finally {
      await client.end().catch(() => undefined);
    }
  }
  throw new Error('O Postgres local não ficou pronto em 60 segundos.');
}

async function startDatabase(target) {
  if (docker(['info', '--format', '{{.ServerVersion}}']).status !== 0) {
    throw new Error('Docker não está pronto. Inicie o engine e execute o comando novamente.');
  }
  requireDocker(['build', '--quiet', '--tag', IMAGE, '--file', 'db/test.Dockerfile', 'db']);
  const running = docker(['inspect', '--format', '{{.State.Running}}', target.container]);
  if (running.status !== 0) {
    requireDocker([
      'run', '--detach', '--name', target.container,
      '--publish', `127.0.0.1:${target.port}:5432`,
      '--env', `POSTGRES_PASSWORD=${PASSWORD}`, '--env', 'POSTGRES_DB=ask_me_rag',
      IMAGE,
    ]);
  } else if (running.stdout.trim() !== 'true') {
    requireDocker(['start', target.container]);
  }
  await waitUntilReady(target);
  await migrate({ connectionString: adminUrl(target), appPassword: PASSWORD });
}

async function runSqlTests(target) {
  const directory = resolve(root, 'db/tests');
  let failures = 0;
  for (const file of readdirSync(directory).filter((name) => name.endsWith('_test.sql')).sort()) {
    const client = new pg.Client({ connectionString: adminUrl(target) });
    await client.connect();
    try {
      const results = await client.query(readFileSync(resolve(directory, file), 'utf8'));
      const lines = results.flatMap(({ rows }) => rows.flatMap((row) => Object.values(row).map(String)));
      const passed = lines.filter((line) => /^ok \d+/.test(line)).length;
      const problems = lines.filter((line) => /^not ok|^# Looks like/.test(line));
      failures += problems.length + (passed === 0 ? 1 : 0);
      console.log(`${problems.length || !passed ? 'FALHOU' : 'ok'} ${file} (${passed} asserções)`);
      for (const problem of problems) console.error(`  ${problem}`);
    } catch (error) {
      failures += 1;
      console.error(`FALHOU ${file}: ${error.message}`);
    } finally {
      await client.end();
    }
  }
  if (failures) throw new Error(`${failures} falha(s) nos testes SQL.`);
}

function startApplication() {
  rmSync(resolve(root, '.next', 'dev'), { recursive: true, force: true });
  const child = spawn('npm run dev', {
    cwd: root,
    env: {
      ...process.env,
      NEXT_PUBLIC_SITE_URL: 'http://localhost:3000',
      DATABASE_URL: appUrl(DEV),
      ADMIN_PASSWORD: process.env.ADMIN_PASSWORD ?? 'local-observability-admin-2026',
      GROQ_API_KEY: process.env.GROQ_API_KEY ?? 'local-development-placeholder',
      CHAT_OBSERVABILITY_ENABLED: 'true',
      CHAT_TRUSTED_PROXY_HOPS: '0',
      CHAT_IP_HMAC_KEY_BASE64: randomBytes(32).toString('base64'),
      CHAT_IP_ENCRYPTION_KEYS_JSON: JSON.stringify({ v1: randomBytes(32).toString('base64') }),
      CHAT_IP_ACTIVE_KEY_VERSION: 'v1',
    },
    stdio: 'inherit',
    shell: true,
  });
  child.on('exit', (code) => { process.exitCode = code ?? 1; });
}

const command = process.argv[2] ?? 'dev';

try {
  if (command === 'dev') {
    await startDatabase(DEV);
    console.log('Monitor: http://localhost:3000/admin/observability (senha: local-observability-admin-2026)');
    startApplication();
  } else if (command === 'setup') {
    await startDatabase(DEV);
    console.log(`DATABASE_URL=${appUrl(DEV)}`);
  } else if (command === 'test') {
    docker(['rm', '--force', TEST.container]);
    try {
      await startDatabase(TEST);
      await runSqlTests(TEST);
    } finally {
      docker(['rm', '--force', TEST.container]);
    }
  } else if (command === 'stop') {
    docker(['stop', DEV.container]);
  } else {
    throw new Error('Uso: node scripts/local-database.mjs <dev|setup|test|stop>');
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
