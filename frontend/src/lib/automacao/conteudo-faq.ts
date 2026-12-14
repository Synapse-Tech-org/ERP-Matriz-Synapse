/**
 * `ia.faq`: array JSON de `{ pergunta, resposta, ativo }`. As regras espelham o `ConteudoDoAgente` do
 * backend: se a tela gravar algo que ele recusa, `/internal/v1/faq/ativas` responde 503 e a automação
 * para. Campos desconhecidos de cada item e a ordem são preservados.
 */

export type ItemFaq = Record<string, unknown> & { pergunta: string; resposta: string; ativo: boolean };

export type MotivoInvalido =
  | "json" | "naoArray" | "itemSemAtivo" | "semPergunta" | "semResposta"
  | "semChave" | "chaveDesconhecida" | "chaveDuplicada" | "semTexto";

export type Leitura<T> = { valido: true; itens: T[] } | { valido: false; motivo: MotivoInvalido; posicao?: number };

/** Limite dos campos em edição; texto já gravado acima disso continua editável sem ser cortado. */
export const LIMITE_PERGUNTA = 500;
export const LIMITE_RESPOSTA = 4000;

/** `String.isBlank` do Java: além dos espaços do JS, os separadores U+001C a U+001F. */
export function emBranco(texto: string): boolean {
  return /^[\s\u001c-\u001f]*$/.test(texto);
}

export function ehObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === "object" && valor !== null && !Array.isArray(valor);
}

export function textoPreenchido(valor: unknown): valor is string {
  return typeof valor === "string" && !emBranco(valor);
}

export function lerArrayJson(valor: string): Leitura<unknown> {
  let bruto: unknown;
  try {
    bruto = JSON.parse(valor);
  } catch {
    return { valido: false, motivo: "json" };
  }
  return Array.isArray(bruto) ? { valido: true, itens: bruto } : { valido: false, motivo: "naoArray" };
}

export function lerFaq(valor: string): Leitura<ItemFaq> {
  const lista = lerArrayJson(valor);
  if (!lista.valido) return lista;
  for (const [posicao, item] of lista.itens.entries()) {
    if (!ehObjeto(item) || typeof item.ativo !== "boolean") return { valido: false, motivo: "itemSemAtivo", posicao };
    if (!textoPreenchido(item.pergunta)) return { valido: false, motivo: "semPergunta", posicao };
    if (!textoPreenchido(item.resposta)) return { valido: false, motivo: "semResposta", posicao };
  }
  return { valido: true, itens: lista.itens as ItemFaq[] };
}

export function escreverFaq(itens: readonly ItemFaq[]): string {
  return JSON.stringify(itens);
}

export function adicionarPergunta(itens: readonly ItemFaq[], pergunta: string, resposta: string, ativo: boolean): ItemFaq[] {
  return [...itens, { pergunta, resposta, ativo }];
}

export function alterarPergunta(itens: readonly ItemFaq[], posicao: number, mudanca: Partial<Pick<ItemFaq, "pergunta" | "resposta" | "ativo">>): ItemFaq[] {
  return itens.map((item, indice) => (indice === posicao ? { ...item, ...mudanca } : item));
}

export function excluirPergunta(itens: readonly ItemFaq[], posicao: number): ItemFaq[] {
  return itens.filter((_, indice) => indice !== posicao);
}

const semAcento = (texto: string) => texto.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/** Busca em pergunta e resposta, sem diferenciar acento e caixa. Devolve a posição original de cada item. */
export function buscarPerguntas(itens: readonly ItemFaq[], busca: string): { item: ItemFaq; posicao: number }[] {
  const termo = semAcento(busca.trim());
  return itens
    .map((item, posicao) => ({ item, posicao }))
    .filter(({ item }) => !termo || semAcento(`${item.pergunta}\n${item.resposta}`).includes(termo));
}
