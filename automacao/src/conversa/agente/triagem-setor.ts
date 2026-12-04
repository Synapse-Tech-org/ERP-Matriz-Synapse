import type { SetorTriagem } from "../crm/equipe.js";
import type { ParametrosConversa } from "./comandos.js";
import { opcoesTransferencia, prefixoOpcaoSetor } from "./opcoes-transferencia.js";

export function triagemPorSetorHabilitada(parametros: ParametrosConversa) {
  return parametros.some(p => p.chave === "ia.distribuicao.por_setor" && p.valor === "true");
}

export function exigirRodizioRestritoAoSetor(parametros: ParametrosConversa) {
  // Mesmo com setorId, o CRM atual pode escolher um vinculado de outro setor.
  // Nao tente desfazer depois: a primeira transferencia ja teria sido gravada.
  if (parametros.some(p => p.chave === "ia.distribuicao.atendente_vinculado" && p.valor !== "false"))
    throw new Error("TRIAGEM_SETOR_CONFLITO_ATENDENTE_VINCULADO");
}

export function opcoesTriagemSetor(segredo: string, escopo: readonly string[], agora: number) {
  const opcoes = opcoesTransferencia(segredo, escopo, agora, prefixoOpcaoSetor);
  return {
    montar(setores: readonly SetorTriagem[]) {
      if (!setores.length) return null;
      if (setores.length > 10) throw new Error("TRIAGEM_SETORES_EXCEDEM_LIMITE");
      const itens = opcoes.listar(setores.map(s => ({usuarioId:s.id,nome:s.nome})));
      if (new Set(itens.map(i=>i.titulo.toLowerCase())).size !== itens.length)
        throw new Error("TRIAGEM_SETORES_ROTULOS_AMBIGUOS");
      return { texto: "Qual setor pode ajudar voc\u00ea?", titulo: "Setores", botao: "Ver setores", opcoes: itens };
    },
    resolver: opcoes.resolver,
  };
}
