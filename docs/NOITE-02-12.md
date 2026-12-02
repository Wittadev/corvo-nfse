# Relatório da Noite — 02/12/2026 (`feat/rebrand-conceito-fiscal`)

Resumo de ponta a ponta do trabalho executado localmente na branch `feat/rebrand-conceito-fiscal` (sem alterações em VPS, SSH, `.env`, push ou merge).

## 1. O que mudou (commits locais)

1. **`b0ed42b` — Rebrand Conceito Fiscal**: troca de marca, copy e assets públicos de Corvo para **Conceito Fiscal** (Conceito Tecnologia).
2. **`272f58d` — Webhooks com assinatura padrão de mercado**:
   - Header `X-Conceito-Signature: t=<unix>,v1=<hex>` (HMAC-SHA256 sobre `<t>.<rawBody>` exato, sem re-serialização) + `X-Conceito-Event-Id` + `X-Conceito-Event-Type`.
   - Helper exportado `verifyWebhookSignature(rawBody, header, secret, toleranceSec = 300)` com comparação em tempo constante (`timingSafeEqual`) e janela de tolerância.
3. **`a0d37da` & `0464e08` — Idempotência persistida no cancelamento**:
   - `POST /v1/invoices/:id/cancel` aceita `Idempotency-Key` persistido em **Redis** (substituindo cache em memória; mesma chave + mesmo corpo devolve resposta original; corpo diferente retorna `409`/`422`). Loga aviso único na subida se Redis não estiver configurado.
4. **`a8c800a` & `d209aba` — Escopos granulares e múltiplos escopos por chave**:
   - Novos escopos: `nfse:ler`, `nfse:emitir`, `nfse:cancelar`, `clientes:ler`, `clientes:escrever`, `webhooks:gerenciar` (mantendo `full_access` e tradução automática dos legados `invoices_view`, `invoices_issue`, `invoices_read_write`).
   - Migration com coluna `scopes` para múltiplos escopos por chave, presets na UI ("Somente leitura", "Emissor", "Completo") e erro `403 {"error":"insufficient_scope","required":"..."}`.
5. **`27bc386`, `3842561` & `6f899ab` — Servidor MCP seguro com API keys e confirmação em 2 fases**:
   - `/mcp` passa a aceitar `X-API-Key` e `Authorization: Bearer <api_key>`, além do OAuth 2.1 + PKCE, aplicando os escopos granulares por ferramenta.
   - `nfse_issue` e `nfse_cancel` operam em 2 fases: a 1ª chamada (sem `confirmation_token`) valida dados, calcula prévia e devolve um `confirmation_token` de uso único (TTL 10 min, amarrado a empresa, ator e hash exato do payload). Suporta `dry_run: true`.
   - Store do `confirmation_token` persistido em **Redis** (`SET NX EX 600` + consumo atômico via script Lua); em produção (`NODE_ENV=production`) sem Redis a 2ª fase recusa com erro claro.
6. **`8c55215` — OpenAPI 3.1 + `llms.txt` / `llms-full.txt` + `/docs`**:
   - OpenAPI 3.1 (`Conceito Fiscal API`) com placeholder `https://api.SEU-DOMINIO/v1`, `securitySchemes` (`ApiKeyAuth` + `McpBearerAuth`), `Idempotency-Key`, erros `400/401/403/409/422/429` e `webhooks:`.
   - `llms.txt`, `llms-full.txt` e `/docs` (PT/EN) atualizados com escopos, 2 fases no MCP, HMAC `X-Conceito-Signature` e exemplos `curl`.
7. **`24987d0` — Prefixos `cf_live_` / `cf_test_` e `CONCEITO_API_KEY`**:
   - Novas chaves nascem com prefixo `cf_live_` / `cf_test_`; guard da API e `/mcp` seguem aceitando `corvo_live_` / `corvo_test_`. Variável `CONCEITO_API_KEY` adotada nos exemplos e scripts com fallback para `CORVO_API_KEY`.
8. **`5cfb7c7` — Kit de integração (`examples/`)**:
   - `examples/mcp/` (`claude-desktop.json`, `cursor.json`), `examples/tool-calling/` (`openai.ts`, `anthropic.ts`, `client.ts`), `examples/n8n/` (`webhook-handler.json`, `emitir-nfse.json`), `examples/webhook-receivers/` (Node/Express, Python/Flask, PHP) e `examples/README.md`.
9. **Passo B10 — Polimento da suíte de testes**:
   - Atualização de asserts antigos (`corvo.tech`, `Corvo`, `corvo_test_`) em `api/` e `web/`.
   - Correção de separadores de caminho no Windows (`path.basename` / POSIX `/` em `platform-admin.invariants.spec.ts`, `schema-org.test.ts` e CRLF em `kiwify.connector.spec.ts`).
   - Guarda explícita de plataforma (`hasOpenssl`) em `gov-proxy.integration.spec.ts` (2 testes pulados no Windows por ausência do binário `openssl`).
10. **Passo B11 — Centralização de domínio e e-mails**:
   - Fonte única de verdade na API (`api/src/infra/config/domain.config.ts`: `getAppOrigin`, `getAppUrl`, `getApiOrigin`, `getSupportEmail`, `getLogoUrl`) e no Web (`web/lib/seo.ts`: `SITE_URL`, `API_URL`, `CONTACT_EMAIL`, `SECURITY_EMAIL`; `web/lib/mcp-config.ts` deriva `MCP_SERVER_URL` de `API_URL`).
   - Textos estáticos, OpenAPI, `llms.txt`, `/docs` e e-mails de contato/remetente usam placeholder `SEU-DOMINIO` / `contato@SEU-DOMINIO` / `noreply@SEU-DOMINIO`.
   - Guardas de CI (`api/src/infra/config/domain.config.spec.ts` e `web/tests/no-hardcoded-domain.test.ts`) falham se `conceitotecnologia.com` voltar ao código.

## 2. Como testar localmente

```bash
# API: typecheck + suíte completa (sem Postgres local, specs *_integration.postgres pulam)
cd api && npm run typecheck && npx jest

# Web: typecheck + Vitest + build
cd web && npm run typecheck && npx vitest run && npm run build

# Exemplos (compilação TS + validação OpenAPI/n8n/Node receiver)
./api/node_modules/.bin/tsc -p examples/tsconfig.json
cd api && npx jest --roots ../../examples --modulePaths ../node_modules
```

## 3. Decisões e riscos

- **Placeholder de domínio**: OpenAPI, `llms.txt` e `examples/` usam `https://api.SEU-DOMINIO/v1` e `/mcp` até o domínio definitivo ser escolhido.
- **Identificadores internos preservados**: pacotes SDK (`corvo-nfse*`), métricas internas (`corvo.*`) e compatibilidade de leitura para chaves antigas `corvo_live_`/`corvo_test_` e `CORVO_API_KEY` foram mantidos para não quebrar clientes existentes.
- **Receptores Python e PHP**: foram escritos seguindo a especificação exata de `<t>.<rawBody>`, mas apenas o receptor Node.js foi executado em teste automatizado (Python/PHP dependem de runtime/dependências externas).
- **Testes dependentes de infraestrutura**: 94 suítes de integração Postgres/Docker em `api/` continuam sendo puladas localmente sem `MIGRATION_TEST_DATABASE_URL`, e 1 suíte (`gov-proxy.integration.spec.ts`, 2 testes) pula no Windows sem `openssl` no `PATH`.

## 4. O que depende do Victor (ao acordar)

- **Domínio definitivo (subdomínio em `chatagentai`)**: definir as variáveis de ambiente abaixo em produção (`.env.example` de `api/`, `web/` e `deploy/` já documentam todas) e rodar `cd api && npm run openapi:generate` se quiser refletir o domínio na spec estática:
  - **API (`api/.env.example`)**: `APP_URL`, `PUBLIC_API_URL`, `EMAIL_FROM`, `SUPPORT_EMAIL` (opcional: `WEEKLY_SUMMARY_FROM`, `WEEKLY_SUMMARY_REPLY_TO`).
  - **Web (`web/.env.example`)**: `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_MCP_URL`, `NEXT_PUBLIC_CONTACT_EMAIL`, `NEXT_PUBLIC_SECURITY_EMAIL`.
- **Redis em produção**: garantir `REDIS_CLIENT` ativo em produção (obrigatório para idempotência de cancelamento e para a 2ª fase do `confirmation_token` no MCP).
- **Infraestrutura e terceiros**: configurar Resend (e-mail), S3/MinIO (XML/PDF), swap/VPS e executar deploy quando revisar a branch `feat/rebrand-conceito-fiscal`.
