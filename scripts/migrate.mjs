import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import pg from 'pg';

const MIGRATIONS_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../db/migrations');
const LOCK_KEY = 7_265_177;
const APP_LOGIN = 'ask_me_app';

export function listMigrations(directory = MIGRATIONS_DIR) {
  return readdirSync(directory).filter((file) => /^\d{4}_[a-z0-9_]+\.sql$/.test(file)).sort();
}

async function appliedMigrations(client) {
  const { rows } = await client.query("select to_regclass('public.schema_migrations') as name");
  if (!rows[0].name) return new Set();
  const applied = await client.query('select name from schema_migrations');
  return new Set(applied.rows.map((row) => row.name));
}

async function ensureAppLogin(client, password) {
  const { rowCount } = await client.query('select 1 from pg_roles where rolname = $1', [APP_LOGIN]);
  const action = rowCount ? 'alter' : 'create';
  await client.query(`${action} role ${APP_LOGIN} login password ${client.escapeLiteral(password)}`);
  await client.query(`grant app_runtime to ${APP_LOGIN}`);
}

/** @param {{ connectionString: string, dryRun?: boolean, appPassword?: string, log?: (message: string) => void }} options */
export async function migrate({ connectionString, dryRun = false, appPassword, log = console.log }) {
  const client = new pg.Client({ connectionString, connectionTimeoutMillis: 15_000 });
  await client.connect();
  try {
    await client.query('select pg_advisory_lock($1)', [LOCK_KEY]);
    const applied = await appliedMigrations(client);
    const pending = listMigrations().filter((file) => !applied.has(file));
    if (dryRun) {
      log(pending.length ? `Pending migrations: ${pending.join(', ')}` : 'No pending migrations.');
      return pending;
    }

    await client.query(`create table if not exists schema_migrations (
      name text primary key, applied_at timestamptz not null default now()
    )`);
    for (const file of pending) {
      await client.query('begin');
      try {
        await client.query(readFileSync(join(MIGRATIONS_DIR, file), 'utf8'));
        await client.query('insert into schema_migrations (name) values ($1)', [file]);
        await client.query('commit');
      } catch (error) {
        await client.query('rollback');
        throw new Error(`Migration ${file} failed: ${error.message}`);
      }
      log(`Applied ${file}`);
    }
    if (appPassword) await ensureAppLogin(client, appPassword);
    log(`Migrations up to date (${pending.length} applied).`);
    return pending;
  } finally {
    await client.end();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const connectionString = process.env.MIGRATION_DATABASE_URL;
  const dryRun = process.env.MIGRATION_DRY_RUN ?? 'false';
  if (!connectionString || !['true', 'false'].includes(dryRun)) {
    console.error('MIGRATION_DATABASE_URL is required and MIGRATION_DRY_RUN must be true or false.');
    process.exit(2);
  }
  migrate({
    connectionString,
    dryRun: dryRun === 'true',
    appPassword: process.env.DB_APP_PASSWORD,
  }).catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
