import { hasAdminSession } from '@/lib/admin-session';
import { incrementKnowledgeRevision } from '@/lib/ai/cache-store';
import { callTableFunction, getPool } from '@/lib/db';

interface SourceRow {
  source: string;
  chunk_count: number;
  last_ingested_at: string | null;
}

export async function GET() {
  if (!(await hasAdminSession())) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let rows: SourceRow[];
  try {
    rows = await callTableFunction<SourceRow>('list_document_sources');
  } catch (error) {
    console.error('[/api/admin/documents] list failed:', error);
    return Response.json({ error: 'internal_error' }, { status: 500 });
  }

  const documents = rows.map((row) => ({
    source: row.source,
    chunkCount: row.chunk_count,
    lastIngestedAt: row.last_ingested_at,
  }));

  return Response.json({ documents });
}

export async function DELETE(req: Request) {
  if (!(await hasAdminSession())) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const source = new URL(req.url).searchParams.get('source')?.trim();
  if (!source) {
    return Response.json({ error: 'Missing source' }, { status: 400 });
  }

  let deleted: number;
  try {
    const result = await getPool().query("delete from documents where metadata->>'source' = $1", [source]);
    deleted = result.rowCount ?? 0;
  } catch (error) {
    console.error('[/api/admin/documents] delete failed:', error);
    return Response.json({ error: 'internal_error' }, { status: 500 });
  }

  if (deleted > 0) {
    try {
      await incrementKnowledgeRevision();
    } catch {
      console.error('[/api/admin/documents] knowledge_revision_failed');
      return Response.json({ error: 'internal_error' }, { status: 500 });
    }
  }
  return Response.json({ deleted });
}
