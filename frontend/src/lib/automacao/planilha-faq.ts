/** Linhas da planilha da base de conhecimento: rascunho local do array `ia.faq`, gravado de uma vez. */
import { emBranco, type ItemFaq } from "./conteudo-faq";

export type ColunaDaBase = "pergunta" | "resposta";

export interface LinhaDaBase {
  /** Identidade local: não muda quando outra linha é excluída. */
  id: string;
  item: ItemFaq;
  /** Criada na tela e ainda não gravada. */
  nova: boolean;
}

export function linhasDaBase(itens: readonly ItemFaq[]): LinhaDaBase[] {
  return itens.map((item, posicao) => ({ id: `gravada-${posicao}`, item, nova: false }));
}

export function comLinhaNova(linhas: readonly LinhaDaBase[], id: string): LinhaDaBase[] {
  return [...linhas, { id, item: { pergunta: "", resposta: "", ativo: true }, nova: true }];
}

export function comLinhaAlterada(
  linhas: readonly LinhaDaBase[], id: string, mudanca: Partial<Pick<ItemFaq, "pergunta" | "resposta" | "ativo">>,
): LinhaDaBase[] {
  return linhas.map((linha) => (linha.id === id ? { ...linha, item: { ...linha.item, ...mudanca } } : linha));
}

export function semLinha(linhas: readonly LinhaDaBase[], id: string): LinhaDaBase[] {
  return linhas.filter((linha) => linha.id !== id);
}

/** Linha nova ainda sem nada escrito: some ao salvar e não conta como alteração. */
export function estaIntocada({ item, nova }: LinhaDaBase): boolean {
  return nova && emBranco(item.pergunta) && emBranco(item.resposta);
}

/** O CRM recusa pergunta ou resposta em branco, mesmo em linha que a IA não usa. */
export function estaIncompleta(linha: LinhaDaBase): boolean {
  return !estaIntocada(linha) && (emBranco(linha.item.pergunta) || emBranco(linha.item.resposta));
}

export function itensParaGravar(linhas: readonly LinhaDaBase[]): ItemFaq[] {
  return linhas.filter((linha) => !estaIntocada(linha)).map(({ item }) => item);
}

const semAcento = (texto: string) => texto.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/** Busca em pergunta e resposta, sem diferenciar acento e caixa. A linha em edição nunca some da tela. */
export function filtrarLinhas(linhas: readonly LinhaDaBase[], busca: string, idEmEdicao?: string): { linha: LinhaDaBase; numero: number }[] {
  const termo = semAcento(busca.trim());
  return linhas
    .map((linha, posicao) => ({ linha, numero: posicao + 1 }))
    .filter(({ linha }) => !termo || linha.id === idEmEdicao
      || semAcento(`${linha.item.pergunta}\n${linha.item.resposta}`).includes(termo));
}
