import type { Pool } from 'pg';
import { objeto, texto } from '../json.js';

export type Fala = { role: 'user' | 'assistant'; content: string };
export const LIMITE_LEITURA_MEMORIA = 100;

export function sessaoDoLead(leadId: string) {
  if (!leadId) throw new Error('SESSAO_AUSENTE');
  return 'lead:' + leadId;
}

export function lerFalasMemoria(historico: readonly unknown[]): Fala[] {
  const falas: Fala[] = [];
  for (const bruto of historico) {
    const m = objeto(bruto);
    const content = texto(m.content ?? objeto(m.data).content);
    if (content && (m.type === 'human' || m.type === 'ai'))
      falas.push({ role: m.type === 'ai' ? 'assistant' : 'user', content });
  }
  return falas;
}

export class MemoriaAgente {
  constructor(private readonly banco: Pick<Pool,'query'>) {}

  async historico(leadId: string, limite: number, atendimentoLegado?: string) {
    const sessao = sessaoDoLead(leadId);
    if (!Number.isSafeInteger(limite) || limite < 1 || limite > LIMITE_LEITURA_MEMORIA)
      throw new Error('JANELA_MEMORIA_INVALIDA');
    // O chamador so passa o atendimento legado apos o CRM confirmar seu lead.
    if (atendimentoLegado)
      await this.banco.query('UPDATE public.n8n_chat_histories SET session_id=$1 WHERE session_id=$2',
        [sessao, atendimentoLegado]);
    const r = await this.banco.query<{ message: unknown }>(
      'SELECT message FROM (SELECT id,message FROM public.n8n_chat_histories WHERE session_id=$1 ORDER BY id DESC LIMIT $2) recentes ORDER BY id',
      [sessao, limite]);
    return r.rows.map(x => x.message);
  }

  async registrarTurno(leadId: string, pergunta: string, resposta?: string) {
    const sessao = sessaoDoLead(leadId);
    const entrada = JSON.stringify({ type: 'human', content: pergunta });
    if (!resposta) {
      await this.banco.query('INSERT INTO public.n8n_chat_histories(session_id,message) VALUES ($1,$2::jsonb)',
        [sessao, entrada]);
      return;
    }
    // As duas mensagens sao atomicas e mantem o formato do historico do agente.
    await this.banco.query('INSERT INTO public.n8n_chat_histories(session_id,message) VALUES ($1,$2::jsonb),($1,$3::jsonb)',
      [sessao, entrada, JSON.stringify({ type: 'ai', content: resposta })]);
  }

  async resetar(leadId: string, atendimentoLegado?: string) {
    await this.banco.query('DELETE FROM public.n8n_chat_histories WHERE session_id IN ($1,$2)',
      [sessaoDoLead(leadId), atendimentoLegado ?? null]);
  }
}
