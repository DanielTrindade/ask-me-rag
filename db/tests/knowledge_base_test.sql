begin;

create extension if not exists pgtap;

select plan(16);

truncate table documents restart identity;

create function pg_temp.axis(dimension integer)
returns vector language sql as $$
  select array_agg(case when i = dimension then 1 else 0 end order by i)::real[]::vector
  from generate_series(1, 768) as i;
$$;

select ok(
  has_function_privilege('app_runtime', 'search_documents(text,text,text,vector,integer,double precision)', 'execute'),
  'app_runtime executa a busca híbrida'
);
select ok(
  not has_function_privilege('public', 'search_documents(text,text,text,vector,integer,double precision)', 'execute'),
  'public não executa a busca híbrida'
);
select ok(
  has_table_privilege('app_runtime', 'documents', 'select, insert, delete')
    and not has_table_privilege('app_runtime', 'documents', 'truncate'),
  'app_runtime lê, insere e exclui documentos, mas não trunca'
);

insert into documents (content, embedding, metadata) values
  ('Experiência profissional com sistemas de pagamentos distribuídos e arquitetura resiliente.',
    pg_temp.axis(1), '{"source":"pagamentos.md","chunk_hash":"1"}'),
  ('Built reliable payment platforms for international customers.',
    pg_temp.axis(2), '{"source":"payments-en.md","chunk_hash":"2"}'),
  ('Filas, exchanges, consumidores e reentrega de mensagens com RabbitMQ.',
    pg_temp.axis(3), '{"source":"mensageria.md","chunk_hash":"3"}'),
  ('Receitas culinárias que você faz em casa e jardinagem doméstica.',
    pg_temp.axis(4), '{"source":"irrelevante.md","chunk_hash":"4"}');

select throws_ok(
  $$insert into documents (content, embedding, metadata)
    values ('duplicado', pg_temp.axis(1), '{"source":"x.md","chunk_hash":"1"}')$$,
  '23505', null, 'chunk_hash é único'
);
select throws_ok(
  $$insert into documents (content, metadata) values ('sem vetor', '{"source":"x.md"}')$$,
  '23502', null, 'embedding é obrigatório'
);

select is(
  (select metadata->>'source' from search_documents('experiencia pagamentos', '', 'portuguese', null, 3) limit 1),
  'pagamentos.md',
  'sem embedding, a busca lexical ignora acentos e flexões'
);
select is(
  (select metadata->>'source' from search_documents('reliable payments platform', '', 'english', null, 3) limit 1),
  'payments-en.md',
  'sem embedding, a busca lexical funciona em inglês'
);
select is(
  (select metadata->>'source' from search_documents('xyzzy', '', 'portuguese', pg_temp.axis(3), 3, 0.5) limit 1),
  'mensageria.md',
  'a busca vetorial encontra trecho sem nenhum termo em comum'
);
select is(
  (select count(*) from search_documents('xyzzy', '', 'portuguese', pg_temp.axis(9), 3, 0.5)),
  0::bigint,
  'o corte de similaridade evita contexto irrelevante'
);
select is(
  (select metadata->>'source' from search_documents('pagamentos', '', 'portuguese', pg_temp.axis(1), 3, 0.5) limit 1),
  'pagamentos.md',
  'trecho presente nos dois rankings fica em primeiro'
);
select is(
  (select count(*) from search_documents('pagamentos', '', 'portuguese', pg_temp.axis(3), 3, 0.5)),
  2::bigint,
  'a fusão une resultados exclusivos de cada ranking'
);
select is(
  (select count(*) from search_documents('pagamentos', '', 'portuguese', pg_temp.axis(3), 1, 0.5)),
  1::bigint,
  'match_count limita o resultado'
);
select is(
  (select count(*) from search_documents('Você é o quê?', '', 'portuguese', null, 3)),
  0::bigint,
  'pergunta só com stopwords acentuadas não gera ruído lexical'
);
select is(
  (select count(*) from search_documents('  ', '', 'portuguese', pg_temp.axis(1), 3)),
  0::bigint,
  'pergunta vazia não retorna nada'
);

update documents set content = 'Modernização observável da plataforma' where metadata->>'source' = 'irrelevante.md';
select is(
  (select metadata->>'source' from search_documents('modernizacao observavel', '', 'portuguese', null, 3) limit 1),
  'irrelevante.md',
  'o trigger reindexa o texto alterado'
);
select is(
  (select sum(chunk_count) from list_document_sources()),
  4::numeric,
  'a listagem soma os trechos por fonte'
);

select * from finish();

rollback;
