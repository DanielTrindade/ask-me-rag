begin;

create extension if not exists pgtap;

select plan(3);

select is_empty(
  $$select oid::regprocedure from pg_proc
    where prosecdef and pronamespace = 'public'::regnamespace
      and not coalesce(proconfig, '{}') @> array['search_path=public, pg_temp']$$,
  'toda função security definer consulta pg_temp por último'
);
select is_empty(
  $$select oid::regprocedure from pg_proc
    where prosecdef and pronamespace = 'public'::regnamespace
      and has_function_privilege('public', oid, 'execute')$$,
  'nenhuma função security definer é executável por public'
);
select ok(
  not has_database_privilege('app_runtime', current_database(), 'temporary'),
  'app_runtime não cria tabelas temporárias'
);

select * from finish();

rollback;
