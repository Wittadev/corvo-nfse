import { TOOL_SCHEMAS, executeToolCall } from './client';

export const openAiTools = [
  {
    type: 'function' as const,
    function: {
      name: 'consultar_nfse',
      description: 'Consulta o status, dados fiscais e links XML/PDF de uma NFS-e pelo UUID.',
      parameters: TOOL_SCHEMAS.consultar_nfse,
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'listar_clientes',
      description: 'Lista clientes (tomadores) salvos com paginação e busca opcional.',
      parameters: TOOL_SCHEMAS.listar_clientes,
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'emitir_nfse',
      description:
        'Emite NFS-e em 2 fases: na 1ª chamada (sem confirmado=true) retorna apenas a prévia fiscal. Só envie confirmado=true depois de mostrar a prévia e obter aprovação explícita do usuário.',
      parameters: TOOL_SCHEMAS.emitir_nfse,
    },
  },
];

export async function handleOpenAiToolCall(
  name: string,
  rawArguments: string,
): Promise<string> {
  const args = JSON.parse(rawArguments || '{}') as Record<string, unknown>;
  const result = await executeToolCall(name, args);
  return JSON.stringify(result);
}
