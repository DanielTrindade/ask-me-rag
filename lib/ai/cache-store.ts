import 'server-only';

import type { SourceReference } from '@/lib/chat-types';
import { callFunction } from '@/lib/db';

export class AiCacheStoreError extends Error {
  constructor(readonly operation: string) {
    super(`AI cache store unavailable: ${operation}`);
    this.name = 'AiCacheStoreError';
  }
}

export interface ResponseCacheEntry {
  responseText: string;
  sources: SourceReference[];
  provider: string;
  model: string;
  expiresAt: string;
}

function parseSources(value: unknown): SourceReference[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const sources = value.filter((source): source is SourceReference => Boolean(
    source && typeof source === 'object' &&
    typeof (source as SourceReference).name === 'string' &&
    Number.isInteger((source as SourceReference).matchedChunks) &&
    (source as SourceReference).matchedChunks > 0,
  ));
  return sources.length === value.length ? sources : undefined;
}

export async function getResponseCache(cacheKey: string): Promise<ResponseCacheEntry | null> {
  try {
    const data = await callFunction('get_chat_response_cache', {
      p_cache_key: cacheKey,
    });
    if (data === null) return null;
    if (!data || typeof data !== 'object') throw new Error('invalid_response_cache');
    const value = data as Record<string, unknown>;
    const sources = parseSources(value.sources);
    if (
      typeof value.responseText !== 'string' || !sources ||
      typeof value.provider !== 'string' || typeof value.model !== 'string' ||
      typeof value.expiresAt !== 'string'
    ) throw new Error('invalid_response_cache');
    return {
      responseText: value.responseText,
      sources,
      provider: value.provider,
      model: value.model,
      expiresAt: value.expiresAt,
    };
  } catch {
    throw new AiCacheStoreError('get_response');
  }
}

export async function putResponseCache(input: {
  cacheKey: string;
  questionHash: string;
  locale: string;
  provider: string;
  model: string;
  promptRevision: string;
  knowledgeRevision: number;
  responseText: string;
  sources: SourceReference[];
  expiresAt: string;
}) {
  try {
    await callFunction('put_chat_response_cache', {
      p_cache_key: input.cacheKey,
      p_question_hash: input.questionHash,
      p_locale: input.locale,
      p_provider: input.provider,
      p_model: input.model,
      p_prompt_revision: input.promptRevision,
      p_knowledge_revision: input.knowledgeRevision,
      p_response_text: input.responseText,
      p_sources: input.sources,
      p_expires_at: input.expiresAt,
    });
  } catch {
    throw new AiCacheStoreError('put_response');
  }
}

function requireRevision(value: unknown, minimum: number) {
  if (!Number.isSafeInteger(value) || (value as number) < minimum) throw new Error('invalid_revision');
  return value as number;
}

export async function getKnowledgeRevision() {
  try {
    return requireRevision(await callFunction('get_chat_knowledge_revision'), 0);
  } catch {
    throw new AiCacheStoreError('get_revision');
  }
}

export async function incrementKnowledgeRevision() {
  try {
    return requireRevision(await callFunction('increment_chat_knowledge_revision'), 1);
  } catch {
    throw new AiCacheStoreError('increment_revision');
  }
}
