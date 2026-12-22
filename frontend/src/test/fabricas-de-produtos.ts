import type { ColunaDoProduto, Produto } from "@/lib/produtos/types";

/** Produto e colunas mínimos para os testes da aba Produtos (E258). */
export function produto(extra: Partial<Produto> = {}): Produto {
  return {
    id: "p1",
    nome: "Camiseta básica",
    codigo: "CAM-01",
    valores: { preco: 39.9, cor: "Azul" },
    ativo: true,
    origem: "MANUAL",
    versao: 3,
    foto: null,
    atualizadoEm: "2026-12-18T12:00:00Z",
    ...extra,
  };
}

export function coluna(chave: string, extra: Partial<ColunaDoProduto> = {}): ColunaDoProduto {
  return {
    id: `c-${chave}`,
    chave,
    rotulo: chave,
    tipo: "TEXTO",
    opcoes: null,
    ordem: 10,
    obrigatoria: false,
    pesquisavel: false,
    visivelParaIa: true,
    largura: null,
    ativa: true,
    fixa: false,
    origem: "MANUAL",
    versao: 0,
    ...extra,
  };
}

export const COLUNAS_PADRAO: ColunaDoProduto[] = [
  coluna("nome", { rotulo: "Nome", ordem: 0, fixa: true, obrigatoria: true, pesquisavel: true }),
  coluna("codigo", { rotulo: "Código", ordem: 1, fixa: true, pesquisavel: true }),
  coluna("preco", { rotulo: "Preço", tipo: "MOEDA", ordem: 2 }),
  coluna("cor", { rotulo: "Cor", tipo: "LISTA", opcoes: ["Azul", "Preto"], ordem: 3 }),
];
