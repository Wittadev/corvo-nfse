# Progresso — Conceito Fiscal (fork de corvo-nfse)

## Última atualização
- **Data:** 2026-12-01
- **Branch:** `feat/rebrand-conceito-fiscal`

## O que foi feito
- Fork criado em `Wittadev/corvo-nfse` e clonado localmente em `C:\Users\Witanameycom\corvo-nfse`.
- Identidade visual extraída de `https://www.conceitotecnologia.com/` (logo orbital, favicon e paleta azul `#3498db` / `#2383c4` + verde `#18d26e`).
- Assets gerados em `web/public/`: `logos/conceito-logo.png`, `logos/conceito-mark.png`, `favicon.ico`, `favicon-32.png`, `favicon-64.png`, `icon-192.png`, `icon-512.png`.
- Suporte completo a **tema claro e escuro** em `web/app/globals.css`, `web/components/theme-script.tsx` e `web/components/theme-toggle.tsx` (presente na navbar, docs e topbar do painel).
- Rebrand de componentes (`corvo-logo.tsx`, `facet.tsx`, `crow-head.tsx`, `hero.tsx`, `agents-section.tsx`, `nav.tsx`, `docs-header.tsx`), páginas (`login`, `brand`, `status`, `docs`, `api-docs`, `blog`), metadados (`seo.ts`, `root-metadata.ts`, `[locale]/layout.tsx`) e traduções (`messages/pt.json`, `messages/en.json`) para **Conceito Fiscal** / **Conceito Tecnologia**.
- Verificado com `typecheck`, `lint`, `build` e inspeção visual em modo claro/escuro via Playwright.

## O que falta (próximos passos)
- Atualizar `SITE_URL` (`https://www.corvo.tech`) e `og-corvo-1200x630.png` quando o domínio oficial do Conceito Fiscal for definido.
- Configurar `deploy/.env` / `deploy/.env.local` com `DEPLOYMENT_MODE=self_hosted` e credenciais próprias para rodar API + painel + banco.
- Revisar e commitar as alterações na branch `feat/rebrand-conceito-fiscal`.

## Decisões tomadas e por quê
- Mantidos os nomes de exports legados (`CorvoLogo`, `CorvoWordmark`, `CrowHead`) como aliases de `ConceitoLogo`/`ConceitoWordmark` para evitar quebras em imports existentes.
- Mantidos identificadores técnicos de API/env (`corvo_test_`, `CORVO_API_KEY`) para preservar compatibilidade com o backend e SDKs.

## Comandos úteis
```powershell
Set-Location C:\Users\Witanameycom\corvo-nfse\web
npm run typecheck
npm run lint
npm run build
```
