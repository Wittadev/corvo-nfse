import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Request, Response } from 'express';
import { signWebhookPayload } from '../api/src/modules/webhooks-config/domain/webhook-signature';
import { openAiTools } from './tool-calling/openai';
import { anthropicTools } from './tool-calling/anthropic';
import { executeToolCall } from './tool-calling/client';
import { createWebhookHandler } from './webhook-receivers/node/server';

const ROOT = join(__dirname, '..');

describe('examples/ integration kit', () => {
  describe('MCP and n8n JSON files', () => {
    it('mcp configs are valid JSON with cf_live_ placeholder and /mcp URL', () => {
      for (const file of ['examples/mcp/claude-desktop.json', 'examples/mcp/cursor.json']) {
        const parsed = JSON.parse(readFileSync(join(ROOT, file), 'utf8')) as {
          mcpServers: { 'conceito-fiscal': { url: string; headers: Record<string, string> } };
        };
        const cfg = parsed.mcpServers['conceito-fiscal'];
        expect(cfg.url).toBe('https://api.SEU-DOMINIO/mcp');
        expect(JSON.stringify(cfg.headers)).toContain('cf_live_');
      }
    });

    it('n8n workflows are valid JSON with expected nodes', () => {
      const handler = JSON.parse(
        readFileSync(join(ROOT, 'examples/n8n/webhook-handler.json'), 'utf8'),
      ) as { nodes: Array<{ name: string }> };
      expect(handler.nodes.map((n) => n.name)).toEqual([
        'Webhook Conceito Fiscal',
        'Verificar X-Conceito-Signature',
        'Ramificar por Tipo de Evento',
      ]);

      const emitter = JSON.parse(
        readFileSync(join(ROOT, 'examples/n8n/emitir-nfse.json'), 'utf8'),
      ) as { nodes: Array<{ name: string; parameters: Record<string, unknown> }> };
      const httpNode = emitter.nodes.find((n) => n.name.includes('Emitir NFS-e'));
      expect(httpNode?.parameters.url).toBe('https://api.SEU-DOMINIO/v1/invoices');
    });
  });

  describe('tool-calling schemas vs OpenAPI', () => {
    const openapi = JSON.parse(
      readFileSync(join(ROOT, 'docs/openapi/openapi.json'), 'utf8'),
    ) as {
      components: { schemas: Record<string, { properties: Record<string, unknown>; required?: string[] }> };
      paths: Record<string, { get?: { parameters?: Array<{ name: string }> } }>;
    };

    it('matches CreateInvoiceDto required fields and core properties in OpenAI and Anthropic tools', () => {
      const dto = openapi.components.schemas.CreateInvoice;
      const openAiEmit = openAiTools.find((t) => t.function.name === 'emitir_nfse')!;
      const anthropicEmit = anthropicTools.find((t) => t.name === 'emitir_nfse')!;

      for (const schema of [openAiEmit.function.parameters, anthropicEmit.input_schema]) {
        for (const reqField of dto.required ?? []) {
          expect(schema.required).toContain(reqField);
        }
        for (const prop of ['companyTaxId', 'companyId', 'amount', 'competenceDate', 'service', 'customer']) {
          expect(schema.properties).toHaveProperty(prop);
          expect(dto.properties).toHaveProperty(prop);
        }
      }
    });

    it('matches GET /customers query parameters', () => {
      const customerParams = (openapi.paths['/customers']?.get?.parameters ?? []).map((p) => p.name);
      const listClients = openAiTools.find((t) => t.function.name === 'listar_clientes')!;
      for (const param of Object.keys(listClients.function.parameters.properties)) {
        expect(customerParams).toContain(param);
      }
    });

    it('emitir_nfse phase 1 calls /invoices/calculate without issuing /invoices', async () => {
      const prevKey = process.env.CONCEITO_API_KEY;
      process.env.CONCEITO_API_KEY = 'cf_test_' + 'a'.repeat(40);
      const calls: Array<{ url: string; method?: string }> = [];
      const originalFetch = global.fetch;
      global.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
        calls.push({ url: String(url), method: init?.method });
        return {
          ok: true,
          status: 200,
          json: async () => ({ data: { status: 'ready', taxes: {} } }),
        } as unknown as globalThis.Response;
      }) as typeof fetch;

      try {
        const res = (await executeToolCall('emitir_nfse', {
          companyTaxId: '11222333000181',
          amount: 100,
          competenceDate: '2026-12-02',
          service: { description: 'Consultoria' },
        })) as { status: string; requiresHumanConfirmation: boolean };

        expect(res.status).toBe('preview');
        expect(res.requiresHumanConfirmation).toBe(true);
        expect(calls).toHaveLength(1);
        expect(calls[0].url).toContain('/invoices/calculate');
      } finally {
        global.fetch = originalFetch;
        process.env.CONCEITO_API_KEY = prevKey;
      }
    });
  });

  describe('Node webhook receiver', () => {
    const secret = 'whsec_test_secret';

    function runHandler(rawBody: string, headers: Record<string, string>) {
      let statusCode = 0;
      let jsonBody: unknown = null;
      const req = {
        body: Buffer.from(rawBody, 'utf8'),
        header: (name: string) => {
          const lower = name.toLowerCase();
          return Object.entries(headers).find(([k]) => k.toLowerCase() === lower)?.[1];
        },
      } as unknown as Request;
      const res = {
        status(code: number) {
          statusCode = code;
          return this;
        },
        json(payload: unknown) {
          jsonBody = payload;
          return this;
        },
      } as unknown as Response;

      createWebhookHandler(secret, 300)(req, res);
      return { statusCode, jsonBody };
    }

    it('accepts a valid X-Conceito-Signature over raw body bytes', () => {
      const rawBody = JSON.stringify({ id: 'evt_1', type: 'nfse.invoice.authorized' });
      const { header } = signWebhookPayload(rawBody, secret);
      const out = runHandler(rawBody, {
        'X-Conceito-Signature': header,
        'X-Conceito-Event-Id': 'evt_1',
        'X-Conceito-Event-Type': 'nfse.invoice.authorized',
      });
      expect(out.statusCode).toBe(200);
      expect(out.jsonBody).toEqual({
        received: true,
        eventId: 'evt_1',
        eventType: 'nfse.invoice.authorized',
        id: 'evt_1',
      });
    });

    it('rejects tampered body, wrong secret, and expired timestamp', () => {
      const rawBody = JSON.stringify({ id: 'evt_2', type: 'nfse.invoice.rejected' });
      const { header } = signWebhookPayload(rawBody, secret);

      expect(runHandler(`${rawBody} `, { 'X-Conceito-Signature': header }).statusCode).toBe(401);

      const old = signWebhookPayload(rawBody, secret, Math.floor(Date.now() / 1000) - 600);
      expect(runHandler(rawBody, { 'X-Conceito-Signature': old.header }).statusCode).toBe(401);
      expect(runHandler(rawBody, {}).statusCode).toBe(401);
    });
  });
});
