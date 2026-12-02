# Exemplos de Integração — Conceito Fiscal

Este diretório reúne exemplos prontos para conectar agentes de IA, automações e receptores de webhook ao **Conceito Fiscal**.

> Substitua `SEU-DOMINIO` pela URL real da sua API e use chaves com prefixo `cf_test_` (homologação) ou `cf_live_` (produção). Chaves legadas `corvo_test_` / `corvo_live_` continuam aceitas.

## 1. MCP para Claude Desktop e Cursor (`mcp/`)

- [mcp/claude-desktop.json](./mcp/claude-desktop.json): usa `X-API-Key: cf_live_SUA_CHAVE` em `https://api.SEU-DOMINIO/mcp`.
- [mcp/cursor.json](./mcp/cursor.json): usa `Authorization: Bearer cf_live_SUA_CHAVE` em `https://api.SEU-DOMINIO/mcp`.

Passos:
1. Gere uma API key no painel com os escopos mínimos necessários (ex.: `nfse:ler`, `nfse:emitir`, `clientes:ler`).
2. Copie o bloco do arquivo escolhido para a configuração do seu cliente MCP.
3. No MCP, `nfse_issue` e `nfse_cancel` funcionam em **2 fases**: a 1ª chamada retorna a prévia + `confirmation_token` (10 min); a 2ª chamada confirma com o token.

## 2. Tool calling para OpenAI e Anthropic (`tool-calling/`)

- [tool-calling/openai.ts](./tool-calling/openai.ts): definições `openAiTools` e executor `handleOpenAiToolCall`.
- [tool-calling/anthropic.ts](./tool-calling/anthropic.ts): definições `anthropicTools` e executor `handleAnthropicToolUse`.
- [tool-calling/client.ts](./tool-calling/client.ts): cliente REST compartilhado lendo `CONCEITO_API_KEY` (com fallback para `CORVO_API_KEY`) e `CONCEITO_BASE_URL`.

Fluxo seguro de `emitir_nfse` em 2 fases:
1. 1ª chamada (sem `confirmado: true`) -> chama `POST /v1/invoices/calculate` e devolve a prévia dos tributos.
2. Mostre os valores ao humano e peça confirmação explícita.
3. 2ª chamada (com `confirmado: true` e `idempotencyKey`) -> chama `POST /v1/invoices` com `Idempotency-Key`.

## 3. Workflows n8n (`n8n/`)

- [n8n/webhook-handler.json](./n8n/webhook-handler.json): recebe `POST` do webhook, valida `X-Conceito-Signature` (`t=<unix>,v1=<hex>`) em um nó **Code** (com janela de tolerância de 300s e `timingSafeEqual`) e ramifica por `nfse.invoice.authorized`, `nfse.invoice.rejected`, `nfse.invoice.cancelled` e `nfse.invoice.failed`. Defina `CONCEITO_WEBHOOK_SECRET` no n8n.
- [n8n/emitir-nfse.json](./n8n/emitir-nfse.json): emite NFS-e via **HTTP Request** enviando `X-API-Key` (`$env.CONCEITO_API_KEY`) e `Idempotency-Key`.

## 4. Receptores de Webhook (`webhook-receivers/`)

Sempre leia o **corpo bruto (raw bytes)** antes de fazer `JSON.parse` e valide `X-Conceito-Signature` (`<t>.<rawBody>`):

- **Node.js (Express)**: [webhook-receivers/node/server.ts](./webhook-receivers/node/server.ts) — usa `express.raw({ type: 'application/json' })` e o helper `verifyWebhookSignature`.
- **Python (Flask)**: [webhook-receivers/python/app.py](./webhook-receivers/python/app.py) — usa `request.get_data()` e `hmac.compare_digest`.
- **PHP**: [webhook-receivers/php/webhook.php](./webhook-receivers/php/webhook.php) — usa `file_get_contents('php://input')` e `hash_equals`.

## Verificação local

```bash
# Compilar exemplos TypeScript
./api/node_modules/.bin/tsc -p examples/tsconfig.json

# Testar receptor Node, n8n JSONs e alinhamento com OpenAPI
cd api && npx jest --roots ../../examples --modulePaths ../node_modules
```
