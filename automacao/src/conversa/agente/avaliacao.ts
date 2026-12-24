import type { MensagemRecebida } from '../entrada.js';

export const JANELA_AVALIACAO_MINUTOS = 180;
const JANELA_AVALIACAO_MS = JANELA_AVALIACAO_MINUTOS * 60_000;
export const PREFIXO_AVALIACAO = "ev08_avaliacao_";

// Evolution pode devolver o mesmo celular brasileiro sem o nono digito.
// Este formato serve so para procurar a pendencia; nao altera a allowlist.
export function telefoneDaAvaliacao(telefone: string) {
  return telefone.replace(/^(55\d{2})([6-9]\d{7})$/, (_numero, ddiDdd, assinante) => ddiDdd + "9" + assinante);
}

export interface AvaliacaoPendente {
  provedor: string; instancia: string; iniciadoEm: string;
  telefone: string; atendimentoId: string; atendenteId: string; mensagemOriginalId: string;
  opcoes: readonly { id: string; nota: number; comentario: string }[];
}

export function decidirAvaliacao(m: MensagemRecebida, pendente: AvaliacaoPendente | null, agora: Date) {
  if (!pendente || telefoneDaAvaliacao(pendente.telefone) !== telefoneDaAvaliacao(m.telefone) || pendente.provedor !== m.provedor ||
      pendente.instancia !== m.instancia) return { tipo: 'nao_aplicavel' } as const;
  // A janela parte do inicio do convite, nao da finalizacao do atendimento.
  const idade = agora.getTime() - Date.parse(pendente.iniciadoEm);
  if (!Number.isFinite(idade) || idade < 0 || idade >= JANELA_AVALIACAO_MS)
    return { tipo: 'nao_aplicavel' } as const;
  if (m.mensagemRespondidaId && m.mensagemRespondidaId !== pendente.mensagemOriginalId)
    return { tipo: 'nao_aplicavel' } as const;
  // Resposta livre encerra a espera mas nao inventa uma nota pelo texto.
  const c = m.conteudo;
  if (c.tipo === 'texto') return { tipo: 'encerrar_sem_nota' } as const;
  if (c.tipo !== 'clique') return { tipo: 'nao_aplicavel' } as const;
  const opcoes = pendente.opcoes.filter(o => o.id === c.opcaoId);
  const opcao = opcoes[0];
  if (opcoes.length !== 1 || !opcao || !Number.isInteger(opcao.nota) || opcao.nota < 0 || opcao.nota > 10)
    return { tipo: 'clique_nao_reconhecido' } as const;
  return { tipo: 'registrar_nota', atendimentoId: pendente.atendimentoId, atendenteId: pendente.atendenteId,
    nota: opcao.nota, comentario: opcao.comentario } as const;
}
