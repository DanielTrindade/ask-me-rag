import { beforeEach, describe, expect, it, vi } from 'vitest';

const query = vi.hoisted(() => vi.fn());

vi.mock('pg', () => ({
  Pool: class {
    query = query;
    on = vi.fn();
  },
  types: { setTypeParser: vi.fn() },
}));

import { callFunction, callTableFunction } from '@/lib/db';

beforeEach(() => {
  vi.stubEnv('DATABASE_URL', 'postgresql://app:x@localhost/db');
  query.mockReset().mockResolvedValue({ rows: [{ value: { ok: true } }] });
});

describe('acesso às funções SQL', () => {
  it('usa argumentos nomeados e serializa objetos e vetores', async () => {
    await expect(callFunction('minha_funcao', { p_a: null, p_b: [0.1, 2], p_c: 'x' })).resolves.toEqual({ ok: true });
    expect(query).toHaveBeenCalledWith(
      'select minha_funcao(p_a => $1, p_b => $2, p_c => $3) as value',
      [null, '[0.1,2]', 'x'],
    );
  });

  it('retorna as linhas de uma função de tabela', async () => {
    query.mockResolvedValue({ rows: [{ value: { id: 1 } }, { value: { id: 2 } }] });
    await expect(callTableFunction('lista')).resolves.toEqual([{ id: 1 }, { id: 2 }]);
  });

  it('rejeita identificadores inválidos sem consultar o banco', async () => {
    await expect(callFunction('f; drop table documents')).rejects.toThrow('invalid_sql_identifier');
    await expect(callFunction('f', { 'a) --': 1 })).rejects.toThrow('invalid_sql_identifier');
    expect(query).not.toHaveBeenCalled();
  });
});
