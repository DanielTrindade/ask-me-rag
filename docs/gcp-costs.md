# Custos no GCP (cota gratuita)

O projeto roda dentro da cota gratuita permanente do Google Cloud. Ela **exige faturamento ativo** (conta com forma de pagamento): sem faturamento o Cloud Run recusa todas as requisições com `The request failed because billing is disabled for this project`.

Limites gratuitos por mês, conferidos em https://docs.cloud.google.com/free/docs/free-cloud-features (2026-09-25):

| Serviço | Grátis/mês | Como o projeto fica dentro |
|---|---|---|
| Cloud Run | 2 mi de requisições, 180 mil vCPU·s, 360 mil GiB·s (cobrança por requisição) | `--min-instances=0 --max-instances=3 --cpu-throttling` no deploy (`scripts/deploy-cloud-run.sh`) |
| Cloud Build | 2.500 min **só em `e2-standard-2`** | `cloudbuild.yaml` sem `machineType` (antes `E2_HIGHCPU_8`, cobrado por minuto) |
| Artifact Registry | 0,5 GB (a imagem do Postgres soma ~0,2 GB; o excedente custa centavos) | política `scripts/artifact-cleanup-policy.json`: mantém a tag `production` e as 3 imagens mais recentes; apaga o resto após 7 dias |
| Compute Engine | 1 VM `e2-micro` e 30 GB de disco `pd-standard`, só em `us-west1`, `us-central1` e `us-east1` | VM `ask-me-rag-db` em `us-central1-a`, sem IP externo (IP externo é cobrado), com 10 GB de boot + 10 GB de dados |
| Secret Manager | 6 versões ativas, 10 mil acessos | só a versão atual de cada secret fica ativa; as antigas são destruídas. O projeto passa de 6 secrets; cada versão extra custa cerca de US$ 0,06/mês |
| Cloud Storage (staging do build) | 5 GB só em buckets regionais `us-*` | bucket `ask-me-rag_cloudbuild` é multi-região `US`: regra de ciclo de vida apaga tarballs com mais de 7 dias |
| Cloud Logging | 50 GiB | uso baixo |

Fora da cota gratuita: embeddings no Vertex AI (`gemini-embedding-001`), cobrados por token de entrada. No volume deste chat, são centavos por mês.

## Tag `production`

O deploy marca a imagem promovida com a tag `production` (`gcloud artifacts docker tags add`). A política de limpeza nunca apaga essa tag. Mover a tag de uma imagem para outra exige `artifactregistry.tags.delete`, por isso a conta do Cloud Build (`cloudbuild-deploy@`) tem `roles/artifactregistry.repoAdmin` **só neste repositório** (o `writer` não basta). Se a marcação falhar, a promoção segue e o log do build mostra `Warning: could not tag the promoted image as production.`; confira com `gcloud artifacts docker tags list … --filter="tag~production"`. Sem isso, várias candidatas não promovidas poderiam tirar a imagem em produção das 3 mais recentes, e o Cloud Run deixaria de conseguir subir instâncias novas.

## Alerta de orçamento

Orçamento "ask-me-rag free tier guard" de R$ 10/mês na conta de faturamento, com e-mail aos administradores em 50%, 90% e 100%. Ele só avisa, não desliga nada.

```bash
gcloud billing budgets list --billing-account <ID>
```

## Higiene de secrets

Cada `gcloud secrets versions add` cria uma versão ativa. Ao trocar uma chave, destrua a antiga depois de confirmar que a nova funciona:

```bash
gcloud secrets versions destroy <versão> --secret <nome> --project ask-me-rag
```

## Reaplicar as políticas

`scripts/bootstrap-gcp-cicd.sh` aplica a política de limpeza de imagens e o ciclo de vida do bucket. Para aplicar só elas:

```bash
gcloud artifacts repositories set-cleanup-policies ask-me-rag --location us-central1 \
  --policy scripts/artifact-cleanup-policy.json --no-dry-run
gcloud storage buckets update gs://ask-me-rag_cloudbuild \
  --lifecycle-file scripts/cloudbuild-staging-lifecycle.json
```
