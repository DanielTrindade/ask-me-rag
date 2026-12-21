import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  admin: vi.fn(),
  extract: vi.fn(),
  chunk: vi.fn(),
  fresh: vi.fn(),
  query: vi.fn(),
  embed: vi.fn(),
  increment: vi.fn(),
}));

vi.mock('@/lib/admin-session', () => ({ hasAdminSession: () => mocks.admin() }));
vi.mock('@/lib/extract', () => ({ extractText: (file: File) => mocks.extract(file) }));
vi.mock('@/lib/chunk', () => ({ chunkMarkdown: (text: string) => mocks.chunk(text) }));
vi.mock('@/lib/dedup', () => ({
  selectFresh: (hashes: Set<string>, chunks: unknown[], source: string) =>
    mocks.fresh(hashes, chunks, source),
}));
vi.mock('@/lib/ai/cache-store', () => ({
  incrementKnowledgeRevision: () => mocks.increment(),
}));
vi.mock('@/lib/db', () => ({ getPool: () => ({ query: mocks.query }) }));
vi.mock('@/lib/embeddings', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/embeddings')>()),
  embedDocuments: (texts: string[]) => mocks.embed(texts),
}));

import { EmbeddingError } from '@/lib/embeddings';
import { POST } from './route';

function request() {
  const form = new FormData();
  form.set('file', new File(['conteúdo'], 'cv.md', { type: 'text/markdown' }));
  return { formData: async () => form } as Request;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.admin.mockResolvedValue(true);
  mocks.extract.mockResolvedValue('conteúdo');
  mocks.chunk.mockReturnValue([{ content: 'conteúdo', index: 0 }]);
  mocks.fresh.mockReturnValue([{
    chunk: { content: 'conteúdo', index: 0 }, hash: 'hash-do-chunk',
  }]);
  mocks.embed.mockResolvedValue([[0.1, 0.2]]);
  mocks.query.mockImplementation(async (sql: string) =>
    sql.startsWith('insert') ? { rowCount: 1 } : { rows: [{ hash: 'antigo' }] });
  mocks.increment.mockResolvedValue(2);
});

describe('POST /api/ingest knowledge revision', () => {
  it('incrementa a revisão somente após inserir chunks', async () => {
    const response = await POST(request());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ inserted: 1, skipped: 0 });
    expect(mocks.fresh).toHaveBeenCalledWith(new Set(['antigo']), expect.anything(), 'cv.md');
    expect(mocks.embed).toHaveBeenCalledWith(['conteúdo']);
    const [, [payload]] = mocks.query.mock.calls[1];
    expect(JSON.parse(payload)).toEqual([{
      content: 'conteúdo',
      embedding: '[0.1,0.2]',
      metadata: { source: 'cv.md', chunk: 0, chunk_hash: 'hash-do-chunk' },
    }]);
    expect(mocks.increment).toHaveBeenCalledTimes(1);
  });

  it('preserva a revisão quando todos os chunks já existem', async () => {
    mocks.fresh.mockReturnValueOnce([]);
    const response = await POST(request());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ inserted: 0, skipped: 1 });
    expect(mocks.increment).not.toHaveBeenCalled();
  });

  it('não grava nada quando o embedding falha', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    mocks.embed.mockRejectedValueOnce(new EmbeddingError('http_429'));
    const response = await POST(request());
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: 'embedding_unavailable' });
    expect(mocks.query).toHaveBeenCalledTimes(1);
    expect(mocks.increment).not.toHaveBeenCalled();
    error.mockRestore();
  });
});
