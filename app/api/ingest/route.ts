import { hasAdminSession } from '@/lib/admin-session';
import { incrementKnowledgeRevision } from '@/lib/ai/cache-store';
import { extractText } from '@/lib/extract';
import { chunkMarkdown, chunkText } from '@/lib/chunk';
import { getPool } from '@/lib/db';
import { embedDocuments, EmbeddingError } from '@/lib/embeddings';
import { selectFresh } from '@/lib/dedup';

export const maxDuration = 60;

const ALLOWED = ['.pdf', '.md', '.txt'];
const MAX_BYTES = 10 * 1024 * 1024;

async function loadExistingHashes(source: string) {
  const { rows } = await getPool().query<{ hash: string }>(
    `select metadata->>'chunk_hash' as hash from documents
     where metadata->>'source' = $1 and metadata ? 'chunk_hash'`,
    [source],
  );
  return new Set(rows.map((row) => row.hash));
}

/** Uma subida concorrente do mesmo arquivo colide em chunk_hash e conta como já presente. */
async function insertChunks(rows: { content: string; embedding: string; metadata: object }[]) {
  const { rowCount } = await getPool().query(
    `insert into documents (content, embedding, metadata)
     select content, embedding::vector, metadata
     from jsonb_to_recordset($1::jsonb) as chunk(content text, embedding text, metadata jsonb)
     on conflict ((metadata->>'chunk_hash')) do nothing`,
    [JSON.stringify(rows)],
  );
  return rowCount ?? 0;
}

export async function POST(req: Request) {
  if (!(await hasAdminSession())) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const form = await req.formData();
  const file = form.get('file');
  if (!(file instanceof File)) {
    return Response.json({ error: 'No file provided' }, { status: 400 });
  }

  const lower = file.name.toLowerCase();
  if (!ALLOWED.some((extension) => lower.endsWith(extension))) {
    return Response.json({ error: 'Unsupported file type' }, { status: 400 });
  }
  if (file.size > MAX_BYTES) {
    return Response.json({ error: 'File too large (max 10MB)' }, { status: 400 });
  }

  const text = await extractText(file);
  const chunks = lower.endsWith('.md') ? chunkMarkdown(text) : chunkText(text);
  if (chunks.length === 0) {
    return Response.json({ error: 'No text extracted' }, { status: 422 });
  }

  const source = file.name;
  let existingHashes: Set<string>;
  try {
    existingHashes = await loadExistingHashes(source);
  } catch (error) {
    console.error('[/api/ingest] lookup failed:', error);
    return Response.json({ error: 'internal_error' }, { status: 500 });
  }
  const fresh = selectFresh(existingHashes, chunks, source);

  if (fresh.length === 0) {
    return Response.json({ inserted: 0, skipped: chunks.length });
  }

  let embeddings: number[][];
  try {
    embeddings = await embedDocuments(fresh.map((entry) => entry.chunk.content));
  } catch (error) {
    const category = error instanceof EmbeddingError ? error.category : 'unknown';
    console.error('[/api/ingest] embedding failed:', category);
    return Response.json({ error: 'embedding_unavailable' }, { status: 502 });
  }

  const rows = fresh.map((entry, index) => ({
    content: entry.chunk.content,
    embedding: JSON.stringify(embeddings[index]),
    metadata: {
      source,
      chunk: entry.chunk.index,
      chunk_hash: entry.hash,
    },
  }));

  let inserted: number;
  try {
    inserted = await insertChunks(rows);
  } catch (error) {
    console.error('[/api/ingest] insert failed:', error);
    return Response.json({ error: 'internal_error' }, { status: 500 });
  }

  if (inserted > 0) {
    try {
      await incrementKnowledgeRevision();
    } catch {
      console.error('[/api/ingest] knowledge_revision_failed');
      return Response.json({ error: 'internal_error' }, { status: 500 });
    }
  }
  return Response.json({ inserted, skipped: chunks.length - inserted });
}
