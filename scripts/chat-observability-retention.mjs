import { pathToFileURL } from 'node:url';
import pg from 'pg';

const DEFAULTS = { ipDays: 7, conversationDays: 30, auditDays: 90 };

function positiveInteger(value, fallback, max) {
  if (!value) return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > max) {
    throw new Error('invalid_retention_configuration');
  }
  return parsed;
}

/** @param {Record<string, string | undefined>} [env] */
export function readRetentionConfig(env = process.env) {
  if (!env.DATABASE_URL) throw new Error('missing_database_url');
  return {
    connectionString: env.DATABASE_URL,
    ipDays: positiveInteger(env.CHAT_IP_RETENTION_DAYS, DEFAULTS.ipDays, 30),
    conversationDays: positiveInteger(
      env.CHAT_CONVERSATION_RETENTION_DAYS,
      DEFAULTS.conversationDays,
      365,
    ),
    auditDays: positiveInteger(env.CHAT_AUDIT_RETENTION_DAYS, DEFAULTS.auditDays, 730),
  };
}

const createPgClient = (options) => new pg.Client(options);

/** @param {{ env?: Record<string, string | undefined>, create?: (options: { connectionString: string, connectionTimeoutMillis: number }) => { connect: () => Promise<unknown>, query: (sql: string, values: number[]) => Promise<{ rows: any[] }>, end: () => Promise<unknown> } }} [options] */
export async function runRetention({ env = process.env, create = createPgClient } = {}) {
  const config = readRetentionConfig(env);
  const startedAt = performance.now();
  const client = create({
    connectionString: config.connectionString,
    connectionTimeoutMillis: 15_000,
  });
  let data;
  try {
    await client.connect();
    const { rows } = await client.query(
      'select purge_chat_telemetry($1, $2, $3) as value',
      [config.ipDays, config.conversationDays, config.auditDays],
    );
    data = rows[0]?.value;
  } catch {
    throw new Error('retention_database_failed');
  } finally {
    await client.end().catch(() => undefined);
  }
  const counts = {
    encryptedIpsRemoved: Number(data?.encryptedIpsRemoved ?? 0),
    conversationsRemoved: Number(data?.conversationsRemoved ?? 0),
    auditsRemoved: Number(data?.auditsRemoved ?? 0),
  };
  console.log(JSON.stringify({
    event: 'chat_observability_retention_completed',
    durationMs: Math.max(0, Math.round(performance.now() - startedAt)),
    ...counts,
  }));
  return counts;
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  runRetention().catch((error) => {
    console.error(JSON.stringify({
      event: 'chat_observability_retention_failed',
      category: error instanceof Error ? error.message : 'unknown_error',
    }));
    process.exitCode = 1;
  });
}
