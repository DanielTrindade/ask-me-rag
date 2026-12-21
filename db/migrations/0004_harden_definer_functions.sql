-- Sem pg_temp explícito, o Postgres o consulta primeiro: uma tabela temporária
-- poderia encobrir a real dentro de funções que rodam como superusuário.
do $$
declare
  definer_function regprocedure;
begin
  for definer_function in
    select oid from pg_proc
    where prosecdef and pronamespace = 'public'::regnamespace
  loop
    execute format('alter function %s set search_path = public, pg_temp', definer_function);
  end loop;
  execute format('revoke temporary on database %I from public', current_database());
end $$;
