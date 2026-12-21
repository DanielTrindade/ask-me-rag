# ask-me-rag

A RAG chatbot to ask about me, with buffered generation and groundedness verification before delivery.

## Screenshots

![Chat](docs/chat.png)

<!-- Please add a real screenshot of the chat interface here after deployment. -->

## Features

- **Verified chat** — A resposta é gerada em buffer, verificada contra os documentos e só então entregue via SSE (sem streaming incremental do token bruto)
- **Groq + GPT‑OSS** — Geração pelo modelo open-weight `openai/gpt-oss-20b`
- **RAG over personal documents** — Query answers from ingested PDFs, Markdown, and text files
- **Private ingestion workspace** — Manage sources behind an HTTP-only admin session
- **Multilingual support** — PT/EN language toggle within the chat
- **Hybrid search** — Embeddings (pgvector) e full-text search bilíngue fundidos no PostgreSQL

## Architecture

```mermaid
flowchart LR
  U[User] -->|question| C[/api/chat/]
  C -->|query embedding| E[Vertex AI Embeddings]
  C -->|search_documents| DB[(PostgreSQL + pgvector)]
  C -->|generateText + groundedness check| LLM[Groq GPT-OSS]
  C -->|SSE post-verification| U
  A[Admin] -->|upload PDF/MD/TXT| I[/api/ingest/]
  I -->|chunk embeddings| E
  I -->|chunks + vectors| DB
```

**Data flow:**

1. **User query** → `/api/chat` receives question
2. **Hybrid search** → The question is embedded and `search_documents` fuses vector and full-text rankings; if embeddings are unavailable, it falls back to full-text only
3. **Buffered generation** → System prompt with context + user message is generated in full (Groq GPT‑OSS), then a groundedness verifier checks the answer against the retrieved sources
4. **Post-verification delivery** → Only a grounded answer (or a deterministic refusal) is streamed to the client in a single SSE burst
5. **Admin upload** → `/api/ingest` splits documents by section, embeds each chunk and stores both; a trigger indexes the `tsvector`

## Setup

### Prerequisites

- Node.js 22+
- Docker Desktop (para o banco local)
- Google Cloud SDK com `gcloud auth application-default login`, para gerar embeddings pelo Vertex AI
- Uma chave da Groq para o chat — crie em [console.groq.com/keys](https://console.groq.com/keys)

### Steps

1. **Clone the repository:**
   ```bash
   git clone <repo-url>
   cd llm-next-chat
   ```

2. **Install dependencies:**
   ```bash
   npm install
   ```

3. **Set up environment variables:**
   ```bash
   cp .env.example .env.local
   # Edit .env.local with your API keys and DATABASE_URL
   ```

4. **Start a local database** (migrations included) and copy the printed `DATABASE_URL` to `.env.local`:

   ~~~bash
   npm run db:setup
   ~~~

5. **Start the development server:**

   ~~~bash
   npm run dev
   ~~~

   Open [http://localhost:3000](http://localhost:3000) in your browser.

## Testar a observabilidade localmente

Com Docker Desktop ativo, um único comando sobe um Postgres local, aplica as migrações, gera chaves efêmeras e inicia a aplicação:

~~~bash
npm run db:dev
~~~

O monitor fica em [http://localhost:3000/admin/observability](http://localhost:3000/admin/observability). A senha de teste é `local-observability-admin-2026`. Em outro terminal:

~~~bash
npm run observability:smoke
~~~

O smoke valida captura, IP mascarado, dispositivo, consulta, detalhe e exclusão. Para parar os contêineres:

~~~bash
npm run db:stop
~~~

Detalhes de segurança, retenção e rollout estão em [docs/chat-observability.md](docs/chat-observability.md).

## Arquitetura RAG e controle de quota

O caminho padrão usa o Groq para gerar e a busca híbrida no PostgreSQL para recuperar:

- chat: `CHAT_LLM_PROVIDER=groq` com `openai/gpt-oss-20b`;
- recuperação: `search_documents` funde similaridade vetorial e busca textual bilíngue, com degradação para busca textual se os embeddings falharem;
- FAQs públicas determinísticas, cache, guarda de injeção e admissão acontecem antes de qualquer chamada faturável;
- geração em buffer (temperatura 0) com verificação de fundamentação pós-geração; só a resposta aprovada é entregue ao cliente;
- limites persistentes por visitante, conversa e projeto protegem o teto diário;
- budgets de histórico, RAG e saída reduzem TPM e custo antes da geração.

A governança deve avançar de `off` para `shadow` e, após uma janela representativa, para `enforce`. Os defaults são 4 requisições/minuto e 50/dia por visitante, 500/dia no projeto e reserva operacional de 50. O reset diário acompanha `America/Los_Angeles`, que deve permanecer em `CHAT_QUOTA_RESET_TIME_ZONE`.

Respostas 429 são classificadas entre limitação transitória e quota esgotada. Retries com backoff e jitter ocorrem somente durante a geração em buffer (antes da entrega SSE); depois de entregue, a resposta não é repetida automaticamente. Em risco de consumo, use `CHAT_LLM_KILL_SWITCH=true`.

Veja [banco de dados e busca](docs/database.md), [providers de IA](docs/ai-providers.md) e o [runbook de uso de IA](docs/ai-usage-runbook.md).

## Environment Variables

| Variable | Purpose | Example |
|----------|---------|---------|
| `CHAT_LLM_PROVIDER` | Provider de chat; somente `groq` nesta fase | `groq` |
| `CHAT_LLM_MODEL` | Modelo de chat Groq | `openai/gpt-oss-20b` |
| `GROQ_API_KEY` | Chave Groq obrigatória para o chat | (secret) |
| `CHAT_GOVERNANCE_MODE` | `off`, `shadow`, or `enforce` | `off` |
| `CHAT_LLM_KILL_SWITCH` | Stops new LLM calls while preserving deterministic FAQs | `false` |
| `CHAT_VISITOR_PER_MINUTE_LIMIT` / `CHAT_VISITOR_DAILY_LIMIT` | Per-visitor admission caps | `4` / `50` |
| `CHAT_GLOBAL_DAILY_LIMIT` / `CHAT_OPERATIONAL_RESERVE_DAILY` | Project cap and protected reserve | `500` / `50` |
| `CHAT_QUOTA_RESET_TIME_ZONE` | IANA timezone for the daily reset | `America/Los_Angeles` |
| `CHAT_HISTORY_TOKEN_BUDGET` / `CHAT_RAG_TOKEN_BUDGET` | Input sub-budgets | `4000` / `2000` |
| `CHAT_TOTAL_INPUT_TOKEN_BUDGET` / `CHAT_MAX_OUTPUT_TOKENS` | Total input/output budgets | `8000` / `500` |
| `CHAT_RESPONSE_CACHE_ENABLED` / `CHAT_RESPONSE_CACHE_TTL_SECONDS` | Persistent first-turn response cache and TTL in seconds | `true` / `86400` |
| `CHAT_GROUNDEDNESS_ENABLED` / `CHAT_INJECTION_GUARD_ENABLED` | Defesas contra injeção de prompt (verificação de fundamentação e guarda por regras) | `true` / `true` |
| `TYPESAFE_API_KEY` / `TYPESAFE_MODEL` | Chave e modelo fixo dos guardrails Jev; sem a chave, os estágios Jev ficam desligados | (secret) / `jev-1.13.0` |
| `CHAT_JEV_SHADOW` | Roda os estágios Jev só registrando sinais (`[chat-guard]`), sem mudar respostas | `false` |
| `CHAT_JEV_GUARD_ENABLED` / `CHAT_JEV_PASSAGE_GUARD_ENABLED` / `CHAT_JEV_GROUNDEDNESS_ENABLED` | Ativa os estágios Jev de entrada+escopo, trechos do RAG e fundamentação ([docs/jev-guardrails.md](docs/jev-guardrails.md)) | `false` |
| `DATABASE_URL` | PostgreSQL connection URL (server-side only) | (secret) |
| `GOOGLE_CLOUD_PROJECT` / `VERTEX_LOCATION` | Projeto e região dos embeddings; no Cloud Run o projeto é detectado sozinho | `ask-me-rag` / `us-central1` |
| `ADMIN_PASSWORD` | Shared secret for admin login; at least 20 chars in production | (secret) |
| `NEXT_PUBLIC_SITE_URL` | Canonical production URL | `https://portfolio.example.com` |
| `NEXT_PUBLIC_GITHUB_URL` | Public GitHub profile | `https://github.com/DanielTrindade` |
| `NEXT_PUBLIC_LINKEDIN_URL` / `NEXT_PUBLIC_RESUME_URL` | Optional public profile links | URL |

See `.env.example` for every supported flag, TTL and observability setting.

## Configuração dos providers de IA

Reinicie o serviço após alterar o runtime.

- **Chat:** use `CHAT_LLM_PROVIDER=groq`, `CHAT_LLM_MODEL=openai/gpt-oss-20b` e `GROQ_API_KEY`. O modelo `openai/gpt-oss-120b` é um override opcional de maior qualidade e custo.
- **Recuperação:** embeddings `gemini-embedding-001` no Vertex AI, autenticados pela conta de serviço (sem chave de API), e busca híbrida em `search_documents`.

## Scope Decisions

This project is intentionally scoped to keep complexity low:

- **Admin authentication** — Uses a single shared secret (`ADMIN_PASSWORD`) validated by `POST /api/admin/login`, which sets an HTTP-only `askme_admin_session` cookie (timing-safe compare, in-memory rate limiting, ≥20-char password enforced in production). Routes under `/admin` and `/api/ingest` require this session and are additionally gated by `proxy.ts` (Next 16's middleware convention) as defense in depth. Not production-grade multi-user.
- **Retrieval** — Hybrid search in a single PostgreSQL: pgvector embeddings and a bilingual `tsvector`, fused by Reciprocal Rank Fusion.
- **Shared knowledge base** — All users query the same document store. No per-visitor isolation or personalization. Suitable for a single knowledge base about the project owner.
- **Session-only chat history** — Messages are kept only in the current browser session via `sessionStorage`; no conversation history is sent to persistent storage.
- **Development preview** — `next dev` returns a deterministic streamed Markdown response for visual QA without calling retrieval or an LLM. Production keeps the real RAG flow.

## Tech Stack

- **Framework:** Next.js 16 (App Router)
- **Language:** TypeScript
- **Styling:** Tailwind CSS v4 (CSS-based, no `tailwind.config.js`)
- **UI Components:** Astryx Design System with the neutral theme
- **Animations:** CSS transitions using Astryx motion tokens
- **LLM Integration:** Vercel AI SDK v6
- **Chat model:** Groq `openai/gpt-oss-20b`
- **Database:** PostgreSQL 17 + pgvector em uma VM e2-micro ([docs/database.md](docs/database.md))
- **Document Parsing:** unpdf
- **Retrieval:** Hybrid (Vertex AI embeddings + PostgreSQL full-text search)

## Running Tests and Build

```bash
# Run unit tests
npm run test

# Build for production
npm run build

# Start production server
npm start
```

## CI/CD

Pull requests para `main` executam dois gates independentes:

- **Quality**: ESLint, testes, auditoria, build Next.js, Actionlint e build do contêiner.
- **Database migrations**: inicia um PostgreSQL descartável, aplica todas as migrações e executa os testes pgTAP.

Depois do merge, o job `Deploy production` só inicia se os dois gates passarem e a variável de **repositório** `GCP_DEPLOY_ENABLED` estiver como `true`. O fluxo usa OIDC, sem chave persistente do Google Cloud:

1. aplica as migrações de produção por túnel IAP;
2. valida APIs, recursos, identidades e versões dos segredos;
3. constrói uma imagem identificada pelo SHA completo do commit;
4. resolve o digest imutável e cria uma revisão candidata sem tráfego;
5. testa `/api/health` na candidata;
6. confirma que o SHA ainda é o HEAD de `main`, promove 100% do tráfego e testa a URL pública;
7. restaura automaticamente a revisão anterior se a verificação pós-promoção falhar;
8. na promoção, atualiza o job diário e o scheduler de retenção para usar o mesmo banco da revisão com tráfego.

### Bootstrap único

Um administrador do projeto executa uma vez:

```bash
GCP_PROJECT_ID=ask-me-rag \
GITHUB_REPOSITORY=DanielTrindade/ask-me-rag \
bash scripts/bootstrap-gcp-cicd.sh
```

O bootstrap cria identidades dedicadas, configura Workload Identity Federation restrita ao repositório e à branch `main` e aplica papéis mínimos. Veja [docs/cicd-iam.md](docs/cicd-iam.md). Depois, crie o banco com `bash scripts/provision-database.sh` ([docs/database.md](docs/database.md)).

No environment `production` do GitHub, configure:

- variáveis: `GCP_PROJECT_ID`, `GCP_REGION`, `CLOUD_RUN_SERVICE`, `ARTIFACT_REPOSITORY`, `GCP_WORKLOAD_IDENTITY_PROVIDER`, `GCP_DEPLOY_SERVICE_ACCOUNT`, `CLOUD_BUILD_SERVICE_ACCOUNT`, `CHAT_OBSERVABILITY_ENABLED=false`, `CHAT_TRUSTED_PROXY_HOPS=unset` e `DEPLOY_OBSERVABILITY_RETENTION=true`.

Nenhum segredo fica no GitHub: a senha das migrações é lida do Secret Manager.

No nível do **repositório** (Settings → Secrets and variables → Actions → Variables), configure `GCP_DEPLOY_ENABLED` (`gh variable set GCP_DEPLOY_ENABLED --body "true"`). Mantenha-a como `false` até o preflight e o primeiro ensaio serem aprovados. As credenciais da aplicação continuam no Secret Manager e não devem ser copiadas para o GitHub.

### Migrações

As migrações em `db/migrations/` são aplicadas antes do build:

```bash
bash scripts/setup-db.sh
```

Toda mudança deve seguir expand/contract para que a revisão nova e a anterior funcionem simultaneamente. Veja [docs/database.md](docs/database.md).

### Promoção manual e rollback

O workflow `Promote existing image` promove uma imagem já publicada pelo SHA completo, sem rebuild, usando os mesmos smoke tests. Esse é o procedimento de emergência para retornar a um SHA conhecido.

Ele não serve para SHAs anteriores à saída do Supabase: a revisão nova é criada sem as variáveis que aquele código exige. Para voltar a eles, devolva o tráfego a uma revisão existente, com o projeto Supabase ativo:

```bash
gcloud run services update-traffic ask-me-rag --project ask-me-rag --region us-central1 \
  --to-revisions <revisão>=100
```

Se a candidata falhar, o tráfego permanece intacto. Se a falha ocorrer depois da promoção, o script devolve 100% do tráfego à revisão estável. Migrações não são revertidas automaticamente; corrija-as com uma nova migração compatível.

### Troubleshooting

- `Deploy production` ignorado: confirme `GCP_DEPLOY_ENABLED=true` como variável de **repositório** (`gh variable list`) — no environment `production` ela não tem efeito — e que o evento é push em `main`.
- OIDC recusado: o provider aceita somente `DanielTrindade/ask-me-rag` em `refs/heads/main`.
- Preflight falhou: execute `bash scripts/preflight-deploy.sh` com as mesmas variáveis do environment.
- Migração falhou: verifique se a VM `ask-me-rag-db` está em execução, o acesso IAP e compatibilidade expand/contract.
- Smoke test falhou: consulte os logs da revisão candidata e a resposta não sensível de `/api/health`.
- Segredo rotacionado: crie uma nova versão no Secret Manager e faça uma promoção para gerar uma nova revisão.

## License

MIT
