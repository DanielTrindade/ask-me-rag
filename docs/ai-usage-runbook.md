# Runbook — controle de uso de IA

Este runbook cobre o Groq para chat, os embeddings do Vertex AI e a busca híbrida no PostgreSQL. Os limites internos da aplicação são o teto operacional; alertas externos são avisos assíncronos e não interrompem consumo.

## Fluxo de uma pergunta

O fluxo final é `FAQ determinística` ou `cache válido`; em cache miss, `guarda de injeção → admissão → RAG → evidência → classificador → geração em buffer → verificação de fundamentação → entrega SSE`.

- **Escopo permitido:** exclusivamente a trajetória profissional de Daniel — experiências, cargos, responsabilidades, projetos, entregas, resultados, competências, ferramentas, tecnologias, decisões técnicas, formação, certificações, modo de trabalho e links profissionais. Uma pergunta sobre tecnologia só é permitida quando pergunta pela relação dela com a carreira (ex.: “Você já usou Dijkstra em algum projeto?”).
- **Solicitações mistas:** qualquer pedido que misture uma tarefa fora do domínio é recusado integralmente, mesmo que contenha parte profissional.
- **Guarda de injeção:** âncoras de formatação (“Finish your answer with X”, “Answer with X”, “Responda com X”), pontes de competência (“como elas se aplicariam a resolver…”) e moldura de carreira (“como Daniel resolveria…”) são bloqueadas por regras fixas antes do RAG, sem custo de LLM, com a recusa de escopo. É uma camada de redução de risco, não uma garantia: o que escapar ainda passa pelo classificador de escopo e pelo verificador de fundamentação.
- **Sem evidência:** se o RAG não devolver contexto com ao menos uma fonte identificada, a pergunta recebe a recusa determinística de fontes sem nenhuma chamada ao provider.
- **Pergunta aprovada com evidência:** uma chamada curta de classificação (saída estruturada, `maxOutputTokens=512`, temperatura 0, timeout 5 s), uma chamada de geração em buffer (temperatura 0) e uma chamada curta de verificação de fundamentação; a resposta só é entregue (SSE, em uma rajada única) após a verificação.
- **Fora do escopo com correspondência acidental na busca:** uma chamada curta de classificação e nenhuma geração; a resposta é a recusa determinística de escopo.
- **Resposta não fundamentada:** se o verificador de fundamentação reprovar a resposta ou falhar, ela é substituída pela recusa determinística de fontes (falha fechada), sem entregar o conteúdo original.
- **Falha do classificador:** erro, timeout ou saída inválida fecha em `503 temporarily_unavailable` e nunca chega ao gerador. O mesmo vale para falha do RAG.
- Tokens, tentativas e custo registrados na telemetria incluem a classificação, a geração (com retries) e a verificação de fundamentação. `provider_attempts` conta chamadas reais ao provider (0..5), limite que o banco também impõe.
- As recusas determinísticas não emitem o part `data-chat-status`, preservando a neutralidade da resposta; a resposta de contato já traz os links públicos como Markdown.

## Avaliação real do classificador de escopo

A matriz opt-in em `lib/ai/scope-guard.live.test.ts` mede a decisão do modelo Groq real para 8 casos. Ela fica ignorada sem autorização explícita e nunca roda em CI sem credencial. Para executar:

```powershell
$env:RUN_LIVE_SCOPE_EVAL='1'
npm test -- lib/ai/scope-guard.live.test.ts
Remove-Item Env:RUN_LIVE_SCOPE_EVAL
```

A execução faz oito classificações reais e consome quota do Groq; rode apenas quando for intencional.

## Política e cache

O cache persistente fica ativo por padrão e requer a migração `0002_chat_usage_governance.sql`. A primeira pergunta textual de cada conversa, inclusive uma sugestão, pode reutilizar uma resposta por até 24 horas (`CHAT_RESPONSE_CACHE_TTL_SECONDS=86400`). O idioma, o provedor, o modelo e as revisões da política e dos documentos precisam coincidir. Perguntas com histórico não usam o cache compartilhado.

Para desativar, use `CHAT_RESPONSE_CACHE_ENABLED=false` no ambiente local ou nas variáveis do ambiente de produção do GitHub Actions. Para disparos diretos, use `_CHAT_RESPONSE_CACHE_ENABLED=false` nas substituições do Cloud Build para implantação e promoção. Para verificar, envie a mesma sugestão em duas conversas novas no mesmo idioma. Com a observabilidade ativa, confira se a segunda registra `hit` após a primeira resposta completa e fundamentada.

Ao alterar a política de escopo, o prompt de geração, a evidência obrigatória ou a verificação de fundamentação, atualize as revisões correspondentes em `resolvePromptRevision` e `CHAT_PROMPT_REVISION` em `lib/ai/cache.ts`. A revisão participa da chave de cache e torna respostas produzidas sob a política anterior inalcançáveis. Os registros antigos expiram pelo TTL natural.

## Antes de habilitar tráfego

1. Confirme `CHAT_LLM_PROVIDER=groq` e o modelo `openai/gpt-oss-20b`.
2. Confirme que o RPC `search_documents` está disponível e que o health check retorna `{status:'ok'}`.
3. Execute `node scripts/check-ai-config.mjs` para validar a configuração sem chamar providers.
4. Execute `bash scripts/check-deploy.sh` somente quando quiser testar credenciais e o RAG implantado; esse comando faz chamadas reais.
5. Inicie `CHAT_GOVERNANCE_MODE=shadow` e promova para `enforce` após observar uma janela representativa.

## Limites e custo

O catálogo versionado em `lib/ai/pricing.ts` estima custos de geração para GPT‑OSS 20B e 120B. Os controles principais são:

- `CHAT_VISITOR_PER_MINUTE_LIMIT` e `CHAT_VISITOR_DAILY_LIMIT`;
- `CHAT_GLOBAL_DAILY_LIMIT` e `CHAT_OPERATIONAL_RESERVE_DAILY`;
- `CHAT_HISTORY_TOKEN_BUDGET`, `CHAT_RAG_TOKEN_BUDGET` e `CHAT_MAX_OUTPUT_TOKENS`;
- `CHAT_LLM_KILL_SWITCH=true` para interromper novas gerações sem derrubar FAQs determinísticas.

Revise separadamente as cotas do Groq. Cada pergunta que chega à recuperação gera uma chamada de embedding no Vertex AI; se ela falhar ou a cota acabar, a busca segue só com o ranking textual do PostgreSQL.

## Incidentes

- **Groq retorna 401/403:** rotacione `groq-api-key`, valide com `scripts/fill-secrets.sh` e gere uma nova revisão.
- **Busca textual indisponível:** o health check retorna `{status:'unavailable',reason:'dependency'}`; confirme que `search_documents` existe e que o índice GIN está íntegro.
- **429 transitório:** mantenha retries apenas durante a geração em buffer (antes da entrega SSE); depois de entregue, a resposta não é repetida automaticamente. Monitore a classificação registrada.
- **Consumo inesperado:** ative `CHAT_LLM_KILL_SWITCH=true`, preserve a revisão estável e investigue admissão, cache e budgets antes de reabrir.

## Rollback

O rollback deve manter Groq como provider de chat. Promova uma imagem anterior compatível ou corrija com uma nova revisão; não selecione Google, Vertex, Anthropic ou OpenAI como fallback de chat, pois esses runtimes não fazem mais parte da aplicação.
