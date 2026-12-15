/** Valores fechados que a automação aceita; o texto mostrado vem do catálogo, nunca daqui. */

/** `ia.perfil.tom` e `ia.perfil.tamanho`: o valor gravado é exatamente este, com acento. */
export const TONS_DE_VOZ = [
  { valor: "Formal", texto: "formal" },
  { valor: "Equilibrado", texto: "equilibrado" },
  { valor: "Próximo", texto: "proximo" },
] as const;

export const TAMANHOS_DE_RESPOSTA = [
  { valor: "Curtas", texto: "curtas" },
  { valor: "Médias", texto: "medias" },
  { valor: "Detalhadas", texto: "detalhadas" },
] as const;

/** `ia.distribuicao.lista.atendente_indisponivel`. */
export const POLITICAS_DE_INDISPONIVEL = ["OBRIGATORIO", "NAO_OBRIGATORIO", "ESCOLHA"] as const;
export type PoliticaDeIndisponivel = (typeof POLITICAS_DE_INDISPONIVEL)[number];
