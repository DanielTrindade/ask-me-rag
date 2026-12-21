import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const callTableFunction = vi.fn();

vi.mock('@/lib/db', () => ({
  callTableFunction: (...args: unknown[]) => callTableFunction(...args),
}));

import { GET } from '@/app/api/health/route';

beforeEach(() => {
  vi.stubEnv('CHAT_LLM_PROVIDER', 'groq');
  vi.stubEnv('DATABASE_URL', 'postgresql://app:placeholder@localhost:5432/ask_me_rag');
  vi.stubEnv('GROQ_API_KEY', 'groq-placeholder');
  vi.stubEnv('ADMIN_PASSWORD', 'a-production-safe-placeholder');
  callTableFunction.mockResolvedValue([]);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe('GET /api/health', () => {
  it('retorna ready e exercita o RPC de busca sem expor dados', async () => {
    const response = await GET();

    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store, max-age=0');
    expect(await response.json()).toEqual({ status: 'ok' });
    expect(callTableFunction).toHaveBeenCalledWith('search_documents', {
      query_text: 'healthcheck',
      query_expansion: '',
      query_language: 'english',
      query_embedding: null,
      match_count: 1,
    });
  });

  it('retorna categoria de configuração quando falta variável obrigatória', async () => {
    vi.stubEnv('DATABASE_URL', '');

    const response = await GET();

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ status: 'unavailable', reason: 'configuration' });
    expect(callTableFunction).not.toHaveBeenCalled();
  });

  it('exige a chave do Groq sem fazer chamada externa', async () => {
    vi.stubEnv('GROQ_API_KEY', '');

    const response = await GET();

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ status: 'unavailable', reason: 'configuration' });
    expect(callTableFunction).not.toHaveBeenCalled();
  });

  it('rejeita provider de chat legado sem consultar o banco', async () => {
    vi.stubEnv('CHAT_LLM_PROVIDER', 'google');

    const response = await GET();

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ status: 'unavailable', reason: 'configuration' });
    expect(callTableFunction).not.toHaveBeenCalled();
  });

  it('retorna categoria de dependência quando o banco está indisponível', async () => {
    callTableFunction.mockRejectedValue(new Error('sensitive database detail'));

    const response = await GET();

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ status: 'unavailable', reason: 'dependency' });
  });

  it('retorna categoria de dependência quando o banco excede o timeout', async () => {
    vi.useFakeTimers();
    callTableFunction.mockReturnValue(new Promise(() => undefined));

    const responsePromise = GET();
    await vi.advanceTimersByTimeAsync(3_001);
    const response = await responsePromise;

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ status: 'unavailable', reason: 'dependency' });
  });
});
