import 'server-only';

import { GoogleAuth } from 'google-auth-library';

export const EMBEDDING_MODEL = 'gemini-embedding-001';
export const EMBEDDING_DIMENSION = 768;

const DOCUMENT_BATCH_SIZE = 16;
const QUERY_TIMEOUT_MS = 2_500;
const DOCUMENT_TIMEOUT_MS = 30_000;

type EmbeddingTask = 'RETRIEVAL_QUERY' | 'RETRIEVAL_DOCUMENT';

let auth: GoogleAuth | null = null;

function getAuth() {
  auth ??= new GoogleAuth({ scopes: 'https://www.googleapis.com/auth/cloud-platform' });
  return auth;
}

export class EmbeddingError extends Error {
  constructor(readonly category: string) {
    super(`embedding_failed: ${category}`);
    this.name = 'EmbeddingError';
  }
}

async function authorize() {
  const client = getAuth();
  const [projectId, token] = await Promise.all([
    process.env.GOOGLE_CLOUD_PROJECT?.trim() || client.getProjectId(),
    client.getAccessToken(),
  ]);
  if (!token) throw new EmbeddingError('missing_token');
  return { projectId, token };
}

function parseEmbeddings(body: unknown, expected: number): number[][] {
  const predictions = (body as { predictions?: { embeddings?: { values?: unknown } }[] })?.predictions;
  const vectors = predictions?.map((prediction) => prediction.embeddings?.values);
  const valid = vectors?.length === expected && vectors.every((values) =>
    Array.isArray(values) && values.length === EMBEDDING_DIMENSION && values.every(Number.isFinite));
  if (!valid) throw new EmbeddingError('invalid_response');
  return vectors as number[][];
}

async function requestEmbeddings(texts: string[], task: EmbeddingTask, signal: AbortSignal) {
  const { projectId, token } = await authorize();
  signal.throwIfAborted();
  const region = process.env.VERTEX_LOCATION?.trim() || 'us-central1';
  const response = await fetch(
    `https://${region}-aiplatform.googleapis.com/v1/projects/${projectId}/locations/${region}` +
      `/publishers/google/models/${EMBEDDING_MODEL}:predict`,
    {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        instances: texts.map((content) => ({ content, task_type: task })),
        parameters: { outputDimensionality: EMBEDDING_DIMENSION },
      }),
      signal,
    },
  );
  if (!response.ok) throw new EmbeddingError(`http_${response.status}`);
  return parseEmbeddings(await response.json(), texts.length);
}

/** O prazo cobre também a obtenção do token, que não aceita AbortSignal. */
async function embed(texts: string[], task: EmbeddingTask, timeoutMs: number) {
  const signal = AbortSignal.timeout(timeoutMs);
  const deadline = new Promise<never>((_, reject) => {
    signal.addEventListener('abort', () => reject(new EmbeddingError('timeout')), { once: true });
  });
  try {
    return await Promise.race([requestEmbeddings(texts, task, signal), deadline]);
  } catch (error) {
    if (error instanceof EmbeddingError) throw error;
    throw new EmbeddingError(signal.aborted ? 'timeout' : 'request_failed');
  }
}

export async function embedDocuments(texts: string[]): Promise<number[][]> {
  const batches = Array.from(
    { length: Math.ceil(texts.length / DOCUMENT_BATCH_SIZE) },
    (_, index) => texts.slice(index * DOCUMENT_BATCH_SIZE, (index + 1) * DOCUMENT_BATCH_SIZE),
  );
  const vectors = await Promise.all(
    batches.map((batch) => embed(batch, 'RETRIEVAL_DOCUMENT', DOCUMENT_TIMEOUT_MS)),
  );
  return vectors.flat();
}

/** Nunca lança: sem embedding, a busca híbrida degrada para busca lexical. */
export async function embedQuery(text: string): Promise<number[] | null> {
  try {
    const [vector] = await embed([text], 'RETRIEVAL_QUERY', QUERY_TIMEOUT_MS);
    return vector;
  } catch (error) {
    const category = error instanceof EmbeddingError ? error.category : 'unknown';
    console.warn('[rag] query_embedding_unavailable', { category });
    return null;
  }
}
