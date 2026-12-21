import { describe, expect, it, vi } from 'vitest';
import { readRetentionConfig, runRetention } from './chat-observability-retention.mjs';

const credentials = {
  DATABASE_URL: 'postgresql://app:x@localhost:5432/ask_me_rag',
};

function fakeClient(query: (sql: string, values: number[]) => Promise<{ rows: object[] }>) {
  return { connect: vi.fn().mockResolvedValue(undefined), query, end: vi.fn().mockResolvedValue(undefined) };
}

describe('chat observability retention', () => {
  it('uses the documented defaults', () => {
    expect(readRetentionConfig(credentials)).toMatchObject({
      ipDays: 7,
      conversationDays: 30,
      auditDays: 90,
    });
  });

  it('rejects missing credentials and invalid retention values', () => {
    expect(() => readRetentionConfig({})).toThrow('missing_database_url');
    expect(() => readRetentionConfig({ ...credentials, CHAT_IP_RETENTION_DAYS: '0' }))
      .toThrow('invalid_retention_configuration');
  });

  it('calls the idempotent purge RPC and returns sanitized counts', async () => {
    const query = vi.fn().mockResolvedValue({
      rows: [{ value: { encryptedIpsRemoved: 2, conversationsRemoved: 1, auditsRemoved: 3 } }],
    });
    const client = fakeClient(query);
    const create = vi.fn(() => client);

    await expect(runRetention({ env: credentials, create })).resolves.toEqual({
      encryptedIpsRemoved: 2,
      conversationsRemoved: 1,
      auditsRemoved: 3,
    });
    expect(query).toHaveBeenCalledWith('select purge_chat_telemetry($1, $2, $3) as value', [7, 30, 90]);
    expect(client.end).toHaveBeenCalledTimes(1);
  });

  it('returns a sanitized database failure category', async () => {
    const create = vi.fn(() => fakeClient(vi.fn().mockRejectedValue(new Error('sensitive'))));

    await expect(runRetention({ env: credentials, create }))
      .rejects.toThrow('retention_database_failed');
  });
});
