# Providers de IA

## Arquitetura desta fase

O chat usa exclusivamente Groq pelo adapter `@ai-sdk/groq` 3.x, compatível com o AI SDK 6 e seus contratos Provider V3. O modelo padrão é `openai/gpt-oss-20b`; `openai/gpt-oss-120b` pode ser selecionado por `CHAT_LLM_MODEL` quando a qualidade adicional justificar maior latência e custo.

A recuperação é híbrida ([docs/database.md](database.md)). `lib/embeddings.ts` gera vetores de 768 dimensões com `gemini-embedding-001` no Vertex AI. A autenticação usa a conta de serviço do Cloud Run, sem chave de API, e o uso é cobrado na conta de faturamento do projeto.

Se o embedding da pergunta falhar ou passar de 2,5 s, a busca segue só com o ranking lexical e registra `[rag] query_embedding_unavailable`. Na ingestão é o contrário: sem embedding, nada é gravado e a rota responde 502, para não deixar trechos invisíveis à busca vetorial.

O fluxo RAG precisa de uma única chave de IA:

- `GROQ_API_KEY` para gerar a resposta.

## Configuração local mínima

```dotenv
CHAT_LLM_PROVIDER=groq
CHAT_LLM_MODEL=openai/gpt-oss-20b
GROQ_API_KEY=gsk_...
GOOGLE_CLOUD_PROJECT=ask-me-rag
```

Execute `gcloud auth application-default login`, preencha `DATABASE_URL` e rode `npm run dev`. O health check exercita `search_documents` e valida a presença e a consistência da configuração; ele não chama o Groq nem o Vertex e não consome tokens.

## Produção

O Secret Manager usa `groq-api-key` como única credencial de IA. `scripts/fill-secrets.sh` valida a chave por status HTTP sem imprimir seu valor; `scripts/preflight-deploy.sh` exige versões habilitadas antes do deploy.

O Cloud Run recebe `CHAT_LLM_PROVIDER=groq` e vincula `GROQ_API_KEY=groq-api-key:latest`. A revisão candidata é validada sem tráfego antes de qualquer promoção, e variáveis/segredos legados (Supabase, Google AI Studio) são removidos da nova revisão por `--remove-env-vars` e `--remove-secrets`.
