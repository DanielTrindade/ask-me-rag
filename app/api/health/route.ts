import { resolveChatRuntime } from '@/lib/llm';
import { callTableFunction } from '@/lib/db';

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, max-age=0',
} as const;

const HEALTH_CHECK_TIMEOUT_MS = 3_000;

type HealthFailureReason = 'configuration' | 'dependency';

function healthResponse(status: 200 | 503, reason?: HealthFailureReason) {
  return Response.json(
    reason ? { status: 'unavailable', reason } : { status: 'ok' },
    { status, headers: NO_STORE_HEADERS },
  );
}

function hasRequiredConfiguration(env: NodeJS.ProcessEnv = process.env) {
  const required = [
    env.DATABASE_URL,
    env.ADMIN_PASSWORD,
  ];
  if (!required.every((value) => Boolean(value?.trim()))) return false;

  try {
    resolveChatRuntime(env);
    return true;
  } catch {
    return false;
  }
}

async function checkDatabase(timeoutMs = HEALTH_CHECK_TIMEOUT_MS) {
  const query = callTableFunction('search_documents', {
    query_text: 'healthcheck',
    query_expansion: '',
    query_language: 'english',
    query_embedding: null,
    match_count: 1,
  });

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      query,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('health_check_timeout')), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function GET() {
  if (!hasRequiredConfiguration()) {
    return healthResponse(503, 'configuration');
  }

  try {
    await checkDatabase();
    return healthResponse(200);
  } catch (error) {
    const category = error instanceof Error ? error.message : 'unknown';
    console.error(`[/api/health] dependency check failed (${category})`);
    return healthResponse(503, 'dependency');
  }
}
