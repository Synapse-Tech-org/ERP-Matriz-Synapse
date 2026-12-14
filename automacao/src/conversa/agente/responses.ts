import { objeto, texto } from '../json.js';

// Reaproveita o mesmo validador de destino e de dados do card nas duas APIs.
export function lerSaidaResponses(r: Record<string, unknown>) {
  if (r.status !== 'completed' || r.error || !Array.isArray(r.output))
    throw new Error('AGENTE_RESPOSTA_INCOMPLETA');
  const itens = r.output.map(objeto);
  const chamadas = itens.filter(i => i.type === 'function_call');
  if (chamadas.length > 1) throw new Error('FERRAMENTA_NAO_PERMITIDA');
  if (itens.some(i => (i.status != null && i.status !== 'completed') ||
      !['reasoning','message','function_call'].includes(String(i.type))))
    throw new Error('AGENTE_RESPOSTA_INCOMPLETA');
  const chamada = chamadas[0];
  if (chamada) {
    if (!texto(chamada.call_id) || typeof chamada.arguments !== 'string')
      throw new Error('FERRAMENTA_NAO_PERMITIDA');
    return {finish_reason:'tool_calls',message:{tool_calls:[{type:'function',
      function:{name:chamada.name,arguments:chamada.arguments}}]}};
  }
  const finais = itens.filter(i => i.type === 'message' && i.role === 'assistant' &&
    (i.phase == null || i.phase === 'final_answer'));
  const partes = finais[0]?.content;
  if (finais.length !== 1 || !Array.isArray(partes) || !partes.length ||
      partes.some(p => p?.type !== 'output_text' || typeof p.text !== 'string'))
    throw new Error('AGENTE_RESPOSTA_INCOMPLETA');
  return {finish_reason:'stop',message:{content:partes.map(p=>p.text).join('')}};
}
