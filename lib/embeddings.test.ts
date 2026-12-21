import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ token: vi.fn(), fetch: vi.fn() }));

vi.mock('google-auth-library', () => ({
  GoogleAuth: class {
    getProjectId = async () => 'projeto-teste';
    getAccessToken = () => mocks.token();
  },
}));

import { EMBEDDING_DIMENSION, embedDocuments, embedQuery } from '@/lib/embeddings';

const vector = Array.from({ length: EMBEDDING_DIMENSION }, () => 0.5);

function respondWithVectors(count?: number) {
  mocks.fetch.mockImplementation(async (_url: string, init: RequestInit) => {
    const { instances } = JSON.parse(String(init.body));
    return Response.json({
      predictions: Array.from({ length: count ?? instances.length }, () => ({ embeddings: { values: vector } })),
    });
  });
}

beforeEach(() => {
  vi.stubGlobal('fetch', mocks.fetch);
  vi.stubEnv('GOOGLE_CLOUD_PROJECT', '');
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  mocks.token.mockResolvedValue('token');
  respondWithVectors();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  mocks.fetch.mockReset();
});

describe('embedQuery', () => {
  it('usa a tarefa de consulta e a dimensão da coluna', async () => {
    await expect(embedQuery('mensageria')).resolves.toEqual(vector);
    const [url, init] = mocks.fetch.mock.calls[0];
    expect(url).toContain('/projects/projeto-teste/locations/us-central1/');
    expect(JSON.parse(init.body)).toEqual({
      instances: [{ content: 'mensageria', task_type: 'RETRIEVAL_QUERY' }],
      parameters: { outputDimensionality: EMBEDDING_DIMENSION },
    });
  });

  it.each([
    ['erro HTTP', () => mocks.fetch.mockResolvedValue(new Response('segredo', { status: 429 })), 'http_429'],
    ['falha de rede', () => mocks.fetch.mockRejectedValue(new Error('segredo')), 'request_failed'],
    ['resposta inválida', () => mocks.fetch.mockResolvedValue(Response.json({})), 'invalid_response'],
  ])('retorna null e registra só a categoria em %s', async (_name, arrange, category) => {
    arrange();
    await expect(embedQuery('mensageria')).resolves.toBeNull();
    expect(console.warn).toHaveBeenCalledWith('[rag] query_embedding_unavailable', { category });
  });

  it('desiste no prazo mesmo se a obtenção do token travar', async () => {
    mocks.token.mockReturnValue(new Promise(() => undefined));
    const startedAt = performance.now();
    await expect(embedQuery('mensageria')).resolves.toBeNull();
    expect(performance.now() - startedAt).toBeLessThan(4_000);
    expect(mocks.fetch).not.toHaveBeenCalled();
  });
});

describe('embedDocuments', () => {
  it('divide em lotes e preserva a ordem mesmo se o primeiro responder por último', async () => {
    mocks.fetch.mockImplementation(async (_url: string, init: RequestInit) => {
      const { instances } = JSON.parse(String(init.body)) as { instances: { content: string }[] };
      const indexes = instances.map(({ content }) => Number(content));
      if (indexes[0] === 0) await new Promise((resolve) => setTimeout(resolve, 20));
      return Response.json({
        predictions: indexes.map((index) => ({ embeddings: { values: vector.map(() => index) } })),
      });
    });
    const vectors = await embedDocuments(Array.from({ length: 20 }, (_, index) => String(index)));
    expect(mocks.fetch).toHaveBeenCalledTimes(2);
    expect(vectors.map(([first]) => first)).toEqual(Array.from({ length: 20 }, (_, index) => index));
  });

  it('falha quando faltam vetores', async () => {
    respondWithVectors(1);
    await expect(embedDocuments(['a', 'b'])).rejects.toThrow('invalid_response');
  });
});
