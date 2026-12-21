import 'server-only';

import { Pool, types } from 'pg';

const INT8_OID = 20;
types.setTypeParser(INT8_OID, Number);

let pool: Pool | null = null;

export function getPool(): Pool {
  if (pool) return pool;
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error('Missing DATABASE_URL');
  pool = new Pool({
    connectionString,
    max: 5,
    connectionTimeoutMillis: 5_000,
    idleTimeoutMillis: 60_000,
    query_timeout: 10_000,
    keepAlive: true,
  });
  // Sem listener, a queda de uma conexão ociosa derrubaria o processo.
  pool.on('error', () => console.warn('[db] idle_connection_lost'));
  return pool;
}

type FunctionArgs = Record<string, unknown>;

function buildCall(name: string, args: FunctionArgs) {
  const entries = Object.entries(args);
  for (const identifier of [name, ...entries.map(([key]) => key)]) {
    if (!/^[a-z_][a-z0-9_]*$/.test(identifier)) throw new Error('invalid_sql_identifier');
  }
  return {
    call: `${name}(${entries.map(([key], index) => `${key} => $${index + 1}`).join(', ')})`,
    // O driver converteria arrays em arrays do Postgres; aqui eles são jsonb ou vector.
    values: entries.map(([, value]) =>
      value !== null && typeof value === 'object' ? JSON.stringify(value) : value),
  };
}

export async function callFunction(name: string, args: FunctionArgs = {}): Promise<unknown> {
  const { call, values } = buildCall(name, args);
  const { rows } = await getPool().query(`select ${call} as value`, values);
  return rows[0]?.value ?? null;
}

// to_jsonb mantém os microssegundos das datas, que o tipo Date perderia e o cursor de paginação usa.
export async function callTableFunction<Row>(name: string, args: FunctionArgs = {}): Promise<Row[]> {
  const { call, values } = buildCall(name, args);
  const { rows } = await getPool().query(`select to_jsonb(result) as value from ${call} as result`, values);
  return rows.map((row) => row.value as Row);
}
