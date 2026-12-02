export const DEFAULT_BASE_URL = 'https://api.SEU-DOMINIO/v1';

export function getApiConfig() {
  const apiKey =
    process.env.CONCEITO_API_KEY?.trim() ||
    process.env.CORVO_API_KEY?.trim() ||
    '';
  const baseUrl = (
    process.env.CONCEITO_BASE_URL?.trim() ||
    process.env.CORVO_BASE_URL?.trim() ||
    DEFAULT_BASE_URL
  ).replace(/\/+$/, '');
  return { apiKey, baseUrl };
}

export const TOOL_SCHEMAS = {
  consultar_nfse: {
    type: 'object',
    properties: {
      invoiceId: { type: 'string', description: 'UUID da NFS-e no Conceito Fiscal' },
    },
    required: ['invoiceId'],
  },
  listar_clientes: {
    type: 'object',
    properties: {
      search: { type: 'string', description: 'Filtro por nome, CPF/CNPJ ou e-mail' },
      limit: { type: 'number', description: 'Máximo de registros (padrão 50)' },
      cursor: { type: 'string', description: 'Cursor de paginação' },
    },
    required: [],
  },
  emitir_nfse: {
    type: 'object',
    properties: {
      companyTaxId: { type: 'string', description: 'CNPJ do prestador (14 dígitos)' },
      companyId: { type: 'string', description: 'UUID da empresa emissora (alternativa ao CNPJ)' },
      amount: { type: 'number', description: 'Valor bruto do serviço em BRL' },
      competenceDate: { type: 'string', description: 'Data de competência (YYYY-MM-DD)' },
      service: {
        type: 'object',
        properties: {
          code: { type: 'string', description: 'Código LC 116 / cTribNac (6 dígitos)' },
          description: { type: 'string', description: 'Discriminação do serviço' },
        },
        required: ['description'],
      },
      customer: {
        type: 'object',
        properties: {
          taxId: { type: 'string', description: 'CPF/CNPJ do tomador' },
          name: { type: 'string', description: 'Nome ou razão social do tomador' },
          email: { type: 'string', description: 'E-mail do tomador' },
        },
      },
      externalId: { type: 'string', description: 'ID externo do seu sistema' },
      idempotencyKey: { type: 'string', description: 'Chave idempotente para emissão segura' },
      confirmado: {
        type: 'boolean',
        description:
          'Fase 1: omita ou envie false para calcular prévia sem emitir. Fase 2: envie true somente após aprovação explícita do humano.',
      },
    },
    required: ['amount', 'competenceDate', 'service'],
  },
} as const;

export async function callConceitoApi(
  method: 'GET' | 'POST',
  path: string,
  body?: unknown,
  idempotencyKey?: string,
): Promise<unknown> {
  const { apiKey, baseUrl } = getApiConfig();
  if (!apiKey) {
    throw new Error('Defina CONCEITO_API_KEY (ex.: cf_test_...) no ambiente.');
  }

  const headers: Record<string, string> = {
    'X-API-Key': apiKey,
    'Content-Type': 'application/json',
  };
  if (idempotencyKey) {
    headers['Idempotency-Key'] = idempotencyKey;
  }

  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const data: unknown = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}: ${JSON.stringify(data)}`);
  }
  return data;
}

export async function executeToolCall(
  name: string,
  args: Record<string, unknown>,
): Promise<unknown> {
  if (name === 'consultar_nfse') {
    const invoiceId = encodeURIComponent(String(args.invoiceId ?? ''));
    return callConceitoApi('GET', `/invoices/${invoiceId}`);
  }

  if (name === 'listar_clientes') {
    const qs = new URLSearchParams();
    if (args.search) qs.set('search', String(args.search));
    if (args.limit) qs.set('limit', String(args.limit));
    if (args.cursor) qs.set('cursor', String(args.cursor));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return callConceitoApi('GET', `/customers${suffix}`);
  }

  if (name === 'emitir_nfse') {
    const { confirmado, idempotencyKey, ...payload } = args;
    if (confirmado !== true) {
      // Fase 1: calcula tributos sem emitir nem consumir créditos
      const preview = await callConceitoApi('POST', '/invoices/calculate', payload);
      return {
        status: 'preview',
        requiresHumanConfirmation: true,
        message:
          'Prévia calculada. Apresente os valores ao usuário e só chame emitir_nfse com confirmado=true após aprovação explícita.',
        payload,
        preview,
      };
    }

    // Fase 2: emissão real com Idempotency-Key
    const key =
      typeof idempotencyKey === 'string' && idempotencyKey.trim()
        ? idempotencyKey.trim()
        : `nfse-${Date.now()}`;
    return callConceitoApi('POST', '/invoices', payload, key);
  }

  throw new Error(`Ferramenta desconhecida: ${name}`);
}
