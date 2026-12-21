# Banco de dados

PostgreSQL 17 com pgvector em uma VM `e2-micro` do projeto GCP, dentro da cota gratuita. Guarda a base de conhecimento (texto, `tsvector` e embeddings), as cotas de uso, o cache e a telemetria do chat.

```mermaid
flowchart LR
  CR[Cloud Run] -->|rede privada, 10.10.0.10:5432| VM[(VM ask-me-rag-db)]
  JOB[Job de retenção] -->|rede privada| VM
  GH[GitHub Actions] -->|túnel IAP| VM
  DEV[Máquina local] -->|túnel IAP| VM
  VM --- DISK[Disco ask-me-rag-db-data]
```

- A VM não tem IP externo. O Cloud Run chega por Direct VPC egress (`--vpc-egress=private-ranges-only`); pessoas e CI, por túnel IAP.
- O sistema é o Container-Optimized OS. A cada boot, `infra/database/startup.sh` monta o disco de dados e sobe o container do Postgres.
- O Docker não religa o container sozinho no boot: ele só pode subir depois que o disco de dados estiver montado.
- Todo o estado fica no disco `ask-me-rag-db-data`. A VM pode ser apagada e recriada sem perder dados.
- A imagem é fixada por digest e copiada para o Artifact Registry `ask-me-rag-db`, porque a VM não alcança o Docker Hub.

## Criar ou recriar a infraestrutura

```bash
bash scripts/provision-database.sh
PROVISION_APP_LOGIN=true bash scripts/setup-db.sh
```

Os dois scripts são idempotentes. O primeiro cria rede, disco, VM, permissões e os segredos `db-admin-password` e `database-url`. O segundo aplica as migrações e cria o login `ask_me_app`, que só tem os privilégios do papel `app_runtime`.

Para mudar a imagem (`db/test.Dockerfile`) ou o script de boot, publique a imagem nova no Artifact Registry, rode `provision-database.sh` de novo e reinicie a VM com `gcloud compute instances reset ask-me-rag-db --zone us-central1-a`. O banco volta em cerca de 40 segundos.

## Acesso manual

```bash
bash scripts/db-tunnel.sh              # mantém 127.0.0.1:15432 aberto
bash scripts/db-tunnel.sh <comando>    # executa o comando com o túnel aberto
```

## Migrações

`db/migrations/*.sql` é a única fonte de verdade do schema. `scripts/migrate.mjs` aplica os arquivos pendentes em ordem, cada um em uma transação, e registra em `schema_migrations`.

```bash
MIGRATION_DRY_RUN=true bash scripts/setup-db.sh   # lista as pendentes
bash scripts/setup-db.sh                          # aplica
npm run db:test                                   # aplica e testa (pgTAP) em um banco descartável
```

O deploy aplica as migrações antes de criar a revisão candidata. Por isso, toda mudança segue **expand/contract**: primeiro adicione, depois publique o código, e só remova o contrato antigo quando nenhuma revisão ativa depender dele. Funções `security definer` usam `set search_path = public, pg_temp`; os testes conferem. Migrações aplicadas não são editadas nem revertidas; corrija com uma nova.

## Busca híbrida

`search_documents` combina dois rankings por Reciprocal Rank Fusion:

- **vetorial:** distância de cosseno entre o embedding da pergunta e o do trecho (`vector(768)`, índice HNSW), com corte mínimo de similaridade;
- **lexical:** `tsvector` em português e inglês sem acentos, com peso 0,5.

Sem embedding da pergunta, a função usa só o ranking lexical. O corte (`MIN_SIMILARITY` em `lib/rag.ts`) foi calibrado para `gemini-embedding-001` com 768 dimensões; ao trocar de modelo, recalibre e reindexe tudo.

## Reindexar

Envie os arquivos em `/admin`. Prefira Markdown com títulos: cada seção vira um trecho, prefixado pelo caminho de títulos. Trechos idênticos são ignorados. Se o conteúdo de um arquivo mudou, exclua a fonte antes de enviar de novo, para não deixar trechos antigos.

## Backup

Não há backup automático: a base é reconstruída pelos documentos e a telemetria expira em 30 dias. Para guardar uma cópia antes de uma mudança arriscada:

```bash
gcloud compute disks snapshot ask-me-rag-db-data --zone us-central1-a --project ask-me-rag
```
