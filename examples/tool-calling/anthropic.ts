import { TOOL_SCHEMAS, executeToolCall } from './client';

export const anthropicTools = [
  {
    name: 'consultar_nfse',
    description: 'Consulta o status, dados fiscais e links XML/PDF de uma NFS-e pelo UUID.',
    input_schema: TOOL_SCHEMAS.consultar_nfse,
  },
  {
    name: 'listar_clientes',
    description: 'Lista clientes (tomadores) salvos com paginação e busca opcional.',
    input_schema: TOOL_SCHEMAS.listar_clientes,
  },
  {
    name: 'emitir_nfse',
    description:
      'Emite NFS-e em 2 fases: na 1ª chamada (sem confirmado=true) calcula e retorna a prévia fiscal sem emitir. Só chame com confirmado=true após o humano aprovar explicitamente.',
    input_schema: TOOL_SCHEMAS.emitir_nfse,
  },
];

export async function handleAnthropicToolUse(
  name: string,
  input: Record<string, unknown>,
): Promise<{ type: 'tool_result'; content: string }> {
  const result = await executeToolCall(name, input);
  return {
    type: 'tool_result',
    content: JSON.stringify(result),
  };
}
