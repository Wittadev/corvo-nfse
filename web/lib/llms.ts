import { POSTS, postToMarkdown } from "@/lib/blog/registry";
import { blogUrl, postUrl } from "@/lib/blog/seo";
import { DOC_GROUPS, getDocsTree } from "@/lib/docs/registry";
import { sectionToMarkdown } from "@/lib/docs/to-markdown";
import { faqMarkdown } from "@/lib/landing-faq";
import { nfeProductionEnabled } from "@/lib/nfe-availability";
import { SITE_COPY, SITE_URL, type SeoLocale, pageUrl } from "@/lib/seo";

/**
 * llms.txt and llms-full.txt for both languages, generated from the docs
 * registry so the index never lists a page that does not exist.
 */

/** Product summary and quick facts (English, unchanged from the former public/llms.txt). */
const enTypes = (live: boolean) =>
  `Conceito Fiscal covers NFS-e (services, on the national standard), NF-e (goods, model 55) and NFC-e (retail, model 65). All three use the same \`/v1/invoices\` routes, the same key and the same credit: send \`type: "nfe"\` or \`type: "nfce"\` (see the NF-e docs pages); a request without \`type\` is an NFS-e. ${
    live
      ? "NF-e and NFC-e issue in production, with tax value."
      : "NF-e and NFC-e run in test mode (homologação) for now, with no fiscal value; production is coming soon."
  } They are for Simples Nacional and MEI companies, and Conceito Fiscal calculates an estimate of their taxes (the Simples credit and the approximate value): you still send the CFOP, the NCM and the CSOSN of each item.`;

const ptTypes = (live: boolean) =>
  `O Conceito Fiscal cobre NFS-e (serviços, no padrão nacional), NF-e (mercadorias, modelo 55) e NFC-e (varejo, modelo 65). As três usam as mesmas rotas \`/v1/invoices\`, a mesma chave e o mesmo crédito: envie \`type: "nfe"\` ou \`type: "nfce"\` (veja as páginas de NF-e da documentação); uma chamada sem \`type\` é NFS-e. ${
    live
      ? "A NF-e e a NFC-e emitem em produção, com valor fiscal."
      : "A NF-e e a NFC-e estão em teste (homologação) por enquanto, sem valor fiscal; a produção chega em breve."
  } Valem para empresas do Simples Nacional e MEI, e o Conceito Fiscal calcula uma estimativa dos impostos delas (crédito do Simples e valor aproximado): você continua informando o CFOP, o NCM e o CSOSN de cada item.`;

const enIntro = (live: boolean) => `# Conceito Fiscal

> Conceito Fiscal is a REST API and MCP server to issue Brazilian service invoices (NFS-e) on the national standard. It is built for developers, SaaS products, ERPs and AI agents that need to issue notes for MEI and Simples Nacional companies without learning the tax integration.

Conceito Fiscal registers issuer companies, stores their A1 certificates, calculates taxes before issuing, issues the NFS-e asynchronously, tracks every status change and delivers XML and PDF by link, webhook or email. ${enTypes(live)}

## Quick facts

- OpenAPI 3.1 spec: \`/openapi.json\` (interactive docs at \`/en/docs\`).
- API base URL: \`https://api.SEU-DOMINIO/v1\` (replace \`SEU-DOMINIO\` with your deployment domain). Authenticate with \`X-API-Key\` (use \`CONCEITO_API_KEY\`, with \`CORVO_API_KEY\` fallback in SDKs). Keys starting with \`cf_test_\` use the test environment (no fiscal validity); keys starting with \`cf_live_\` issue real invoices (legacy \`corvo_test_\` / \`corvo_live_\` remain accepted).
- Granular API key scopes (multiple scopes per key): \`nfse:ler\`, \`nfse:emitir\`, \`nfse:cancelar\`, \`clientes:ler\`, \`clientes:escrever\`, \`webhooks:gerenciar\`, plus \`full_access\` (legacy \`invoices_view\`, \`invoices_issue\`, \`invoices_read_write\` are mapped automatically). Missing scope returns \`403\` \`{"error":"insufficient_scope","required":"..."}\`.
- MCP server (AI agents): \`https://api.SEU-DOMINIO/mcp\`. Supports both OAuth 2.1 + PKCE in the browser (Claude Code, Claude Desktop, Cursor, VS Code, Codex, Windsurf) and API keys via \`X-API-Key\` or \`Authorization: Bearer <api_key>\` (enforcing the same granular scopes per tool). Tools include \`nfse_issue\`, \`nfse_cancel\`, \`nfse_review\`, \`certificate_upload\`, \`credits_purchase\`, \`payment_status\`, \`customer_list\`.
- Two-phase MCP issuance & cancellation: \`nfse_issue\` and \`nfse_cancel\` never mutate on the first call without a \`confirmation_token\`. Calling without \`confirmation_token\` validates inputs, returns a human-readable preview + calculated amounts and a single-use \`confirmation_token\` (10 min TTL, bound to tenant, key/user and exact payload hash). Present the preview to the human and only call again with \`confirmation_token\` after explicit approval (which also acts as the \`Idempotency-Key\`). Pass \`dry_run: true\` for a preview without generating a token.
- Webhooks & HMAC verification: deliveries send \`X-Conceito-Signature: t=<unix>,v1=<hex>\` (HMAC-SHA256 over \`<t>.<rawBody>\`), \`X-Conceito-Event-Id\` (for deduplication) and \`X-Conceito-Event-Type\`. Test endpoints via \`POST /v1/webhooks/:id/test\` (returns \`sent\`, \`latencyMs\`, \`statusCode?\`, \`error?\`) and redeliver failed events (same event id) via \`POST /v1/webhooks/deliveries/:id/redeliver\` (or \`/retry\`). Verify with constant-time comparison and a timestamp tolerance window (default 300s). Outbox retries up to 5 times with backoff (60s, 160s, 15m, 30m).
- Idempotency & errors: send \`Idempotency-Key\` on \`POST /v1/invoices\`, \`POST /v1/invoices/:id/cancel\`, \`POST /v1/invoices/:id/substitute\` and \`POST /v1/invoices/:id/email\`. Reusing a key with a different payload returns \`409\`/\`422\`. Standard error codes: \`400\`, \`401\`, \`403\` (\`insufficient_scope\`), \`409\`, \`422\`, \`429\` (with \`Retry-After\`). Responses include \`X-RateLimit-Limit\`, \`X-RateLimit-Remaining\` and \`X-RateLimit-Reset\` (300 req/min per API key/session; 10 req/min on \`/v1/invoices/batches\`).
- Tax regimes: MEI and Simples Nacional only (\`taxRegime\` \`MEI\` or \`Simples Nacional\`; others return \`422 ERROR_TAX_REGIME_NOT_SUPPORTED\`). \`POST /v1/invoices/calculate\` previews taxes without consuming credits.
- Saved customers: after an invoice with a customer is accepted, Conceito Fiscal keeps CPF/CNPJ, name and email. Manage via \`GET/PATCH/DELETE /v1/customers/:taxId\` or MCP \`customer_list\`, \`customer_update\`, \`customer_delete\`.
- Pricing, SDKs & Open source: the first 5 invoices are free (sandbox always free). Official SDKs in 9 languages (Java: \`tech.corvo:corvo-nfse\`), AGPL-3.0 source at https://github.com/corvo-technology/corvo-nfse, and public OpenAPI at \`/openapi.json\`. Integration examples (MCP, OpenAI/Anthropic tool calling, n8n workflows, Node/Python/PHP webhook receivers) live in \`examples/\` (see \`examples/README.md\`).`;

const ptIntro = (live: boolean) => `# Conceito Fiscal

> ${SITE_COPY.pt.tagline}

O Conceito Fiscal cadastra empresas emissoras, guarda os certificados A1, calcula os tributos antes de emitir, emite a NFS-e de forma assíncrona, acompanha cada mudança de status e entrega XML e PDF por link, webhook ou e-mail. ${ptTypes(live)}

## Fatos rápidos

- Especificação OpenAPI 3.1: \`/openapi.json\` (documentação interativa em \`/pt/docs\`).
- URL base da API: \`https://api.SEU-DOMINIO/v1\` (substitua \`SEU-DOMINIO\` pelo domínio da sua instância). Autentique com \`X-API-Key\` (variável \`CONCEITO_API_KEY\`, com fallback \`CORVO_API_KEY\`). Chaves \`cf_test_\` usam o ambiente de teste (sem valor fiscal); chaves \`cf_live_\` emitem notas reais (chaves legadas \`corvo_test_\` / \`corvo_live_\` seguem aceitas).
- Escopos granulares de API key (múltiplos escopos por chave): \`nfse:ler\`, \`nfse:emitir\`, \`nfse:cancelar\`, \`clientes:ler\`, \`clientes:escrever\`, \`webhooks:gerenciar\`, além de \`full_access\` (escopos legados \`invoices_view\`, \`invoices_issue\`, \`invoices_read_write\` são traduzidos automaticamente). Escopo ausente responde \`403\` \`{"error":"insufficient_scope","required":"..."}\`.
- Servidor MCP (agentes de IA): \`https://api.SEU-DOMINIO/mcp\`. Aceita OAuth 2.1 + PKCE no navegador (Claude Code, Claude Desktop, Cursor, VS Code, Codex, Windsurf) ou API key via \`X-API-Key\` / \`Authorization: Bearer <api_key>\` (respeitando os escopos por ferramenta). Ferramentas incluem \`nfse_issue\`, \`nfse_cancel\`, \`nfse_review\`, \`certificate_upload\`, \`credits_purchase\`, \`payment_status\`, \`customer_list\`.
- Emissão e cancelamento em 2 fases no MCP: \`nfse_issue\` e \`nfse_cancel\` nunca emitem ou cancelam na 1ª chamada sem \`confirmation_token\`. Sem o token, validam os dados, devolvem uma prévia legível + valores calculados e um \`confirmation_token\` de uso único (validade de 10 min, amarrado à empresa, à chave/usuário e ao hash exato do payload). Mostre a prévia ao humano e só chame novamente com \`confirmation_token\` após aprovação explícita (o token também atua como \`Idempotency-Key\`). Use \`dry_run: true\` para obter apenas a prévia sem gerar token.
- Webhooks e verificação HMAC: as entregas enviam \`X-Conceito-Signature: t=<unix>,v1=<hex>\` (HMAC-SHA256 de \`<t>.<rawBody>\`), \`X-Conceito-Event-Id\` (para deduplicação) e \`X-Conceito-Event-Type\`. Teste endpoints com \`POST /v1/webhooks/:id/test\` (retorna \`sent\`, \`latencyMs\`, \`statusCode?\`, \`error?\`) e reenvie entregas com falha (mesmo event id) via \`POST /v1/webhooks/deliveries/:id/redeliver\` (ou \`/retry\`). Valide em tempo constante respeitando janela de tolerância de timestamp (padrão 300s). Retentativas com backoff (60s, 160s, 15m, 30m).
- Idempotência, erros e limites: envie \`Idempotency-Key\` em \`POST /v1/invoices\`, \`POST /v1/invoices/:id/cancel\`, \`POST /v1/invoices/:id/substitute\` e \`POST /v1/invoices/:id/email\`. Mesma chave com corpo diferente retorna \`409\`/\`422\`. Erros padronizados: \`400\`, \`401\`, \`403\` (\`insufficient_scope\`), \`409\`, \`422\`, \`429\` (com \`Retry-After\`). As respostas incluem \`X-RateLimit-Limit\`, \`X-RateLimit-Remaining\` e \`X-RateLimit-Reset\` (300 req/min por chave/sessão; 10 req/min em \`/v1/invoices/batches\`).
- Regimes: só MEI e Simples Nacional (\`422 ERROR_TAX_REGIME_NOT_SUPPORTED\` para outros). \`POST /v1/invoices/calculate\` simula tributos sem gastar crédito.
- Preço, SDKs e código aberto: as 5 primeiras notas são grátis (homologação sempre grátis). SDKs oficiais em 9 linguagens (Java: \`tech.corvo:corvo-nfse\`), código AGPL-3.0 em https://github.com/corvo-technology/corvo-nfse e OpenAPI em \`/openapi.json\`.
- Exemplos prontos de integração (MCP Claude Desktop/Cursor, tool calling OpenAI/Anthropic, workflows n8n e receptores de webhook Node/Python/PHP): veja \`examples/README.md\` no repositório.`;

interface Labels {
  docs: string;
  faq: string;
  optional: string;
  intro: string;
  full: string;
  fullDesc: string;
  other: string;
  otherDesc: string;
  legal: string;
  title: string;
}

const LABELS: Record<SeoLocale, Labels> = {
  en: {
    docs: "Documentation",
    faq: "Frequently asked questions",
    optional: "Optional",
    intro: "API introduction and quickstart",
    full: "Full documentation as one text file",
    fullDesc: "Every documentation page in English, for AI tools.",
    other: "Documentação em português (llms.txt)",
    otherDesc: "The same index in Brazilian Portuguese.",
    legal: `[Privacy notice](${SITE_URL}/en/privacy), [Terms of service](${SITE_URL}/en/terms) and [Data processing addendum](${SITE_URL}/en/dpa).`,
    title: "Conceito Fiscal API documentation",
  },
  pt: {
    docs: "Documentação",
    faq: "Perguntas frequentes",
    optional: "Opcional",
    intro: "Introdução à API e início rápido",
    full: "Documentação completa em um arquivo",
    fullDesc: "Todas as páginas da documentação em português, para ferramentas de IA.",
    other: "English documentation (llms.txt)",
    otherDesc: "O mesmo índice em inglês.",
    legal: `[Aviso de privacidade](${SITE_URL}/pt/privacy), [Termos de uso](${SITE_URL}/pt/terms) e [Adendo de tratamento de dados](${SITE_URL}/pt/dpa).`,
    title: "Documentação da API Conceito Fiscal",
  },
};

export const LLMS_PATHS: Record<SeoLocale, { index: string; full: string }> = {
  en: { index: `${SITE_URL}/llms.txt`, full: `${SITE_URL}/llms-full.txt` },
  pt: { index: `${SITE_URL}/pt/llms.txt`, full: `${SITE_URL}/pt/llms-full.txt` },
};

const allSlugs = () => DOC_GROUPS.flatMap((group) => group.slugs);
const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();

/** One line per blog post, plus the index. The blog is written in Portuguese for both llms.txt files. */
function blogGuides(locale: SeoLocale): string[] {
  return [
    `- [Blog](${blogUrl()}): ${
      locale === "en" ? "plain-language guides on issuing NFS-e, in Portuguese." : "guias em linguagem simples sobre como emitir NFS-e."
    }`,
    ...POSTS.map((post) => `- [${post.title}](${postUrl(post.slug)}): ${oneLine(post.description)}`),
  ];
}

export function buildLlmsTxt(locale: SeoLocale): string {
  const tree = getDocsTree(locale)!;
  const labels = LABELS[locale];
  const other: SeoLocale = locale === "en" ? "pt" : "en";
  const docs = [
    `- [${labels.intro}](${pageUrl(locale, "/docs")})`,
    ...allSlugs().map((slug) => {
      const page = tree.pages[slug];
      const description = page.description ? `: ${oneLine(page.description)}` : "";
      return `- [${page.title}](${pageUrl(locale, `/docs/${slug}`)})${description}`;
    }),
  ];
  const optional = [
    `- [${labels.full}](${LLMS_PATHS[locale].full}): ${labels.fullDesc}`,
    `- [${labels.other}](${LLMS_PATHS[other].index}): ${labels.otherDesc}`,
    `- [Conceito Fiscal](${pageUrl(locale)})`,
    `- ${labels.legal}`,
  ];
  return [
    (locale === "en" ? enIntro : ptIntro)(nfeProductionEnabled()),
    `## ${labels.docs}\n\n${docs.join("\n")}`,
    `## ${locale === "en" ? "Guides (blog, in Portuguese)" : "Guias (blog)"}\n\n${blogGuides(locale).join("\n")}`,
    `## ${labels.faq}\n\n${faqMarkdown(locale)}`,
    `## ${labels.optional}\n\n${optional.join("\n")}`,
  ].join("\n\n") + "\n";
}

export function buildLlmsFull(locale: SeoLocale): string {
  const tree = getDocsTree(locale)!;
  const body = [
    `# ${LABELS[locale].title}\n\n> ${SITE_COPY[locale].tagline}\n\nBase URL: https://api.SEU-DOMINIO/v1 · MCP: https://api.SEU-DOMINIO/mcp · OpenAPI: ${SITE_URL}/openapi.json · Site: ${pageUrl(locale)}`,
    sectionToMarkdown(tree.home, 2),
    `## ${LABELS[locale].faq}\n\n${faqMarkdown(locale)}`,
    ...allSlugs().map((slug) => `${sectionToMarkdown(tree.pages[slug], 2)}\n\nSource: ${pageUrl(locale, `/docs/${slug}`)}`),
    ...POSTS.map((post) => postToMarkdown(post, postUrl(post.slug))),
  ].join("\n\n---\n\n");
  return `${body}\n`;
}

export function markdownResponse(body: string): Response {
  return new Response(body, {
    headers: { "Content-Type": "text/markdown; charset=utf-8", "Cache-Control": "public, max-age=3600, s-maxage=3600" },
  });
}
