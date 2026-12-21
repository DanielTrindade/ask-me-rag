create extension if not exists vector;
create extension if not exists unaccent;

-- Papel de grupo do runtime. O login da aplicação é criado por scripts/migrate.mjs,
-- para que nenhuma senha entre nas migrações.
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'app_runtime') then
    create role app_runtime nologin;
  end if;
end $$;

grant usage on schema public to app_runtime;

create table documents (
  id bigint generated always as identity primary key,
  content text not null,
  metadata jsonb not null default '{}'::jsonb,
  embedding vector(768) not null,
  search_vector tsvector not null,
  created_at timestamptz not null default now()
);

create unique index documents_chunk_hash_uidx on documents ((metadata->>'chunk_hash'));
create index documents_metadata_source_idx on documents ((metadata->>'source'));
create index documents_search_vector_idx on documents using gin (search_vector);
create index documents_embedding_idx on documents using hnsw (embedding vector_cosine_ops);

create function update_document_search_vector()
returns trigger
language plpgsql
set search_path = public, pg_catalog
as $$
declare
  normalized_content text := unaccent(new.content);
begin
  new.search_vector :=
    to_tsvector('pg_catalog.portuguese', normalized_content) ||
    to_tsvector('pg_catalog.english', normalized_content);
  return new;
end;
$$;

create trigger documents_search_vector_update
before insert or update of content on documents
for each row execute function update_document_search_vector();

-- Busca híbrida: funde os rankings lexical e vetorial por Reciprocal Rank Fusion.
-- Com query_embedding nulo, degrada para busca somente lexical.
create function search_documents(
  query_text text,
  query_expansion text,
  query_language text,
  query_embedding vector(768),
  match_count integer,
  min_similarity double precision default 0
)
returns table (
  id bigint,
  content text,
  metadata jsonb,
  rank double precision,
  similarity double precision
)
language plpgsql
stable
security invoker
set search_path = public, pg_catalog
as $$
declare
  candidate_limit constant integer := 20;
  rrf_k constant double precision := 60;
  lexical_weight constant double precision := 0.5;
  search_config regconfig;
  stemmer regdictionary;
  significant_text text;
  strict_query tsquery;
  relaxed_query tsquery;
  original_terms text[];
  expansion_terms text[];
begin
  if query_text is null or btrim(query_text) = '' then
    return;
  end if;

  search_config := case lower(coalesce(query_language, 'portuguese'))
    when 'english' then 'pg_catalog.english'::regconfig
    else 'pg_catalog.portuguese'::regconfig
  end;
  stemmer := case search_config
    when 'pg_catalog.english'::regconfig then 'pg_catalog.english_stem'::regdictionary
    else 'pg_catalog.portuguese_stem'::regdictionary
  end;

  -- Stopwords como "você" só são reconhecidas com acento, então saem antes do unaccent.
  select string_agg(word, ' ')
  into significant_text
  from regexp_split_to_table(lower(query_text), '[^[:alnum:]+#.]+') as word
  where word <> '' and ts_lexize(stemmer, word) <> '{}';

  strict_query := websearch_to_tsquery(search_config, unaccent(coalesce(significant_text, '')));
  original_terms := tsvector_to_array(
    to_tsvector(search_config, unaccent(coalesce(significant_text, '')))
  );
  expansion_terms := tsvector_to_array(
    to_tsvector(search_config, unaccent(coalesce(query_expansion, '')))
  );

  select to_tsquery(search_config, string_agg(distinct quote_literal(term), ' | '))
  into relaxed_query
  from unnest(original_terms || expansion_terms) as term;

  return query
  with lexical_scores as (
    select
      d.id,
      case when numnode(strict_query) > 0 and d.search_vector @@ strict_query then 2.0 else 0.0 end
      + (
        select count(*)::double precision from unnest(original_terms) as term
        where term = any(tsvector_to_array(d.search_vector))
      ) / greatest(cardinality(original_terms), 1)
      + 0.75 * (
        select count(*)::double precision from unnest(expansion_terms) as term
        where term = any(tsvector_to_array(d.search_vector))
      ) / greatest(cardinality(expansion_terms), 1)
      + ts_rank_cd(d.search_vector, relaxed_query, 32) as score
    from documents d
    where d.search_vector @@ relaxed_query
  ), lexical as (
    select s.id, row_number() over (order by s.score desc, s.id) as position
    from lexical_scores s
    order by position
    limit candidate_limit
  ), nearest as (
    select d.id, d.embedding <=> query_embedding as distance
    from documents d
    where query_embedding is not null
    order by d.embedding <=> query_embedding
    limit candidate_limit
  ), semantic as (
    select n.id, row_number() over (order by n.distance, n.id) as position
    from nearest n
    where 1 - n.distance >= min_similarity
  ), fused as (
    select
      coalesce(lexical.id, semantic.id) as id,
      coalesce(lexical_weight / (rrf_k + lexical.position), 0)
      + coalesce(1 / (rrf_k + semantic.position), 0) as score
    from lexical
    full join semantic on semantic.id = lexical.id
  )
  select d.id, d.content, d.metadata, fused.score,
    (1 - (d.embedding <=> query_embedding))::double precision
  from fused
  join documents d on d.id = fused.id
  order by fused.score desc, d.id
  limit greatest(1, least(coalesce(match_count, 5), 8));
end;
$$;

create function list_document_sources()
returns table (source text, chunk_count bigint, last_ingested_at timestamptz)
language sql stable
set search_path = public
as $$
  select metadata->>'source', count(*), max(created_at)
  from documents
  group by 1
  order by 3 desc;
$$;

grant select, insert, delete on documents to app_runtime;
revoke all on function update_document_search_vector() from public;
revoke all on function search_documents(text, text, text, vector, integer, double precision) from public;
revoke all on function list_document_sources() from public;
grant execute on function search_documents(text, text, text, vector, integer, double precision) to app_runtime;
grant execute on function list_document_sources() to app_runtime;
