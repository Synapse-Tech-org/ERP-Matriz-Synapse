import { lerFaq } from "@/lib/automacao/conteudo-faq";
import { EVENTOS_DE_MENSAGEM, lerMensagens } from "@/lib/automacao/conteudo-mensagens";
import { useConfiguracaoAutomacao, useRegrasFollowUp } from "@/lib/automacao/use-automacao";
import { recebeAtendimento } from "@/lib/equipe/papel";
import { useEquipe } from "@/lib/equipe/use-equipe";
import { useCapacidades } from "@/lib/gestao/use-capacidades";

export type ContagensDoMenu = Partial<Record<"conhecimento" | "distribuicao" | "sistema" | "followUp", string>>;

/** Números ao lado do menu, só com dados que a tela já consulta. O que não carregou não aparece. */
export function useContagensDoMenu(): ContagensDoMenu {
  const parametros = useConfiguracaoAutomacao().data ?? [];
  const equipe = useEquipe(useCapacidades().pode("equipe.ver")).data;
  const followUps = useRegrasFollowUp().data;
  const valorDe = (chave: string) => parametros.find((p) => p.chave === chave)?.valor;
  const faq = lerFaq(valorDe("ia.faq") ?? "");
  const mensagens = lerMensagens(valorDe("automacao.mensagens_sistema") ?? "");
  const atendentes = equipe?.filter((usuario) => usuario.ativo && recebeAtendimento(usuario.papel));
  return {
    ...(faq.valido && { conhecimento: String(faq.itens.length) }),
    ...(atendentes && atendentes.length > 0 && { distribuicao: `${atendentes.filter((u) => u.disponivelParaIa).length}/${atendentes.length}` }),
    ...(mensagens.valido && {
      sistema: `${EVENTOS_DE_MENSAGEM.filter(({ chave }) => mensagens.itens.some((item) => item.chave === chave && item.ativo)).length}/${EVENTOS_DE_MENSAGEM.length}`,
    }),
    ...(followUps && { followUp: String(followUps.length) }),
  };
}
