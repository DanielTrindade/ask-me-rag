import { describe, it, expect, vi, beforeEach } from 'vitest';

const hasAdminSession = vi.fn();
vi.mock('@/lib/admin-session', () => ({
  hasAdminSession: () => hasAdminSession(),
}));

const incrementKnowledgeRevision = vi.fn();
vi.mock('@/lib/ai/cache-store', () => ({
  incrementKnowledgeRevision: () => incrementKnowledgeRevision(),
}));

const callTableFunction = vi.fn();
const query = vi.fn();
vi.mock('@/lib/db', () => ({
  callTableFunction: (...args: unknown[]) => callTableFunction(...args),
  getPool: () => ({ query }),
}));

import { GET, DELETE } from '@/app/api/admin/documents/route';

function deleteRequest(query: string) {
  return new Request(`http://localhost/api/admin/documents${query}`, { method: 'DELETE' });
}

beforeEach(() => {
  vi.clearAllMocks();
  hasAdminSession.mockResolvedValue(true);
  incrementKnowledgeRevision.mockResolvedValue(2);
});

describe('GET /api/admin/documents', () => {
  it('returns 401 without an admin session', async () => {
    hasAdminSession.mockResolvedValue(false);
    const response = await GET();
    expect(response.status).toBe(401);
  });

  it('maps RPC rows to camelCase documents', async () => {
    callTableFunction.mockResolvedValue([
      { source: 'cv.md', chunk_count: 4, last_ingested_at: '2026-07-09T12:00:00Z' },
    ]);
    const response = await GET();
    expect(response.status).toBe(200);
    expect(callTableFunction).toHaveBeenCalledWith('list_document_sources');
    expect(await response.json()).toEqual({
      documents: [{ source: 'cv.md', chunkCount: 4, lastIngestedAt: '2026-07-09T12:00:00Z' }],
    });
  });

  it('returns 500 when the RPC fails', async () => {
    callTableFunction.mockRejectedValue(new Error('boom'));
    const response = await GET();
    expect(response.status).toBe(500);
  });
});

describe('DELETE /api/admin/documents', () => {
  it('returns 401 without an admin session', async () => {
    hasAdminSession.mockResolvedValue(false);
    const response = await DELETE(deleteRequest('?source=cv.pdf'));
    expect(response.status).toBe(401);
  });

  it('returns 400 when source is missing or blank', async () => {
    expect((await DELETE(deleteRequest(''))).status).toBe(400);
    expect((await DELETE(deleteRequest('?source=%20'))).status).toBe(400);
  });

  it('deletes by metadata source and reports the count', async () => {
    query.mockResolvedValue({ rowCount: 7 });
    const response = await DELETE(deleteRequest('?source=cv.pdf'));
    expect(response.status).toBe(200);
    expect(query).toHaveBeenCalledWith(
      "delete from documents where metadata->>'source' = $1",
      ['cv.pdf'],
    );
    expect(await response.json()).toEqual({ deleted: 7 });
    expect(incrementKnowledgeRevision).toHaveBeenCalledTimes(1);
  });

  it('preserva a revisão quando a exclusão não remove chunks', async () => {
    query.mockResolvedValue({ rowCount: 0 });
    const response = await DELETE(deleteRequest('?source=ausente.pdf'));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ deleted: 0 });
    expect(incrementKnowledgeRevision).not.toHaveBeenCalled();
  });

  it('returns 500 when the delete fails', async () => {
    query.mockRejectedValue(new Error('boom'));
    const response = await DELETE(deleteRequest('?source=cv.pdf'));
    expect(response.status).toBe(500);
  });
});
