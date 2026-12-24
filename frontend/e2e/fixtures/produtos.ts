import type { Page, Route } from "@playwright/test";

// E258: catálogo sintético para as capturas da aba Produtos. Formato do contrato (docs/automacao/e258 §3 e §5).
const instante = "2026-12-18T12:00:00Z";

const coluna = (id: string, chave: string, rotulo: string, tipo: string, ordem: number, extra: Record<string, unknown> = {}) => ({
  id, chave, rotulo, tipo, opcoes: null, ordem, obrigatoria: false, pesquisavel: false, visivelParaIa: true,
  largura: null, ativa: true, fixa: false, origem: "MANUAL", versao: 0, ...extra,
});

export const colunasFixture = [
  coluna("c1", "nome", "Nome", "TEXTO", 0, { fixa: true, obrigatoria: true, pesquisavel: true }),
  coluna("c2", "codigo", "Código", "TEXTO", 1, { fixa: true, pesquisavel: true }),
  coluna("c3", "preco", "Preço", "MOEDA", 2, { obrigatoria: true }),
  coluna("c4", "categoria", "Categoria", "LISTA", 3, { opcoes: ["Camisetas", "Canecas", "Adesivos", "Banners"], pesquisavel: true }),
  coluna("c5", "estoque", "Estoque", "NUMERO", 4),
  coluna("c6", "descricao", "Descrição", "TEXTO_LONGO", 5, { pesquisavel: true }),
  coluna("c7", "destaque", "Destaque", "SIM_NAO", 6),
  coluna("c8", "pagina", "Página do produto", "URL", 7, { visivelParaIa: false }),
  coluna("c9", "fornecedor", "Fornecedor", "TEXTO", 8, { ativa: false, visivelParaIa: false }),
];

const NOMES = [
  ["Camiseta algodão básica", "Camisetas"], ["Caneca de porcelana 325 ml", "Canecas"], ["Adesivo vinil recortado", "Adesivos"],
  ["Banner lona 1 x 2 m", "Banners"], ["Camiseta dry fit", "Camisetas"], ["Caneca mágica", "Canecas"],
  ["Adesivo redondo 5 cm", "Adesivos"], ["Banner roll-up", "Banners"], ["Camiseta polo bordada", "Camisetas"],
  ["Caneca de alumínio", "Canecas"], ["Adesivo para vitrine", "Adesivos"], ["Faixa de tecido", "Banners"],
] as const;

/** Miniatura sintética: um quadrado com a inicial, servido como imagem de verdade. */
const miniatura = (indice: number) => `https://storage.test/produtos/${indice}.svg`;

export const produtosFixture = Array.from({ length: 64 }, (_, indice) => {
  const [base, categoria] = NOMES[indice % NOMES.length];
  const lote = Math.floor(indice / NOMES.length);
  const temFoto = indice % 3 !== 2;
  return {
    id: `p${String(indice + 1).padStart(3, "0")}`,
    nome: lote ? `${base} · modelo ${lote + 1}` : base,
    codigo: `${categoria.slice(0, 3).toUpperCase()}-${String(100 + indice)}`,
    valores: {
      preco: Number((19.9 + (indice * 7.35) % 180).toFixed(2)),
      categoria,
      estoque: (indice * 13) % 240,
      descricao: indice % 4 === 0 ? `${base} com acabamento profissional. Prazo de produção de cinco dias úteis.` : null,
      destaque: indice % 5 === 0,
      pagina: indice % 2 === 0 ? `https://loja.exemplo/produtos/${indice + 1}` : null,
    },
    ativo: indice % 7 !== 3,
    origem: indice % 11 === 5 ? "ERP" : "MANUAL",
    versao: 1,
    foto: temFoto ? { miniaturaUrl: miniatura(indice), status: "PRONTA" } : null,
    atualizadoEm: instante,
  };
});

const svg = (indice: number) => {
  const matiz = (indice * 47) % 360;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><rect width="96" height="96" fill="hsl(${matiz} 55% 82%)"/>`
    + `<rect x="22" y="26" width="52" height="44" rx="8" fill="hsl(${matiz} 45% 52%)"/></svg>`;
};

/** Corpo JSON da escrita; multipart (planilha) fica como `null`. */
function corpoJson(rota: Route): unknown {
  try {
    return rota.request().postDataJSON();
  } catch {
    return null;
  }
}

export interface OpcoesProdutos {
  produtos?: typeof produtosFixture;
  /** Responde 500 na lista, para o estado de erro. */
  falharLista?: boolean;
  importacaoAtiva?: boolean;
  /** O PUT do produto responde 409 com outra versão. */
  conflito?: boolean;
}

/** Rotas do catálogo, registradas depois de `prepararAutomacaoV2` (a última rota registrada vence). */
export async function prepararProdutos(page: Page, opcoes: OpcoesProdutos = {}) {
  const produtos = (opcoes.produtos ?? produtosFixture).map((item) => ({ ...item }));
  const escritas: { metodo: string; caminho: string; corpo: unknown }[] = [];
  await page.route("https://storage.test/**", (rota) => {
    const indice = Number(new URL(rota.request().url()).pathname.match(/(\d+)\.svg$/)?.[1] ?? 0);
    return rota.fulfill({ contentType: "image/svg+xml", body: svg(indice) });
  });
  await page.route(/\/api\/v1\/automacao\/produtos/, async (rota: Route) => {
    const url = new URL(rota.request().url());
    const caminho = url.pathname.replace("/api/v1/automacao/produtos", "");
    const metodo = rota.request().method();
    if (metodo !== "GET") escritas.push({ metodo, caminho, corpo: corpoJson(rota) });

    if (metodo === "GET" && caminho === "") {
      if (opcoes.falharLista) return rota.fulfill({ status: 500, json: { detail: "Falha sintética." } });
      const q = url.searchParams.get("q")?.toLowerCase();
      const ativo = url.searchParams.get("ativo");
      const filtrados = produtos.filter((item) => (!q || item.nome.toLowerCase().includes(q))
        && (ativo === null || String(item.ativo) === ativo));
      const inicio = Number(url.searchParams.get("cursor") ?? 0);
      const limite = Number(url.searchParams.get("limite") ?? 50);
      const fim = inicio + limite;
      return rota.fulfill({ json: { itens: filtrados.slice(inicio, fim), proximoCursor: fim < filtrados.length ? String(fim) : null } });
    }
    if (caminho === "/contagem") return rota.fulfill({ json: { total: produtos.length, ativos: produtos.filter((item) => item.ativo).length } });
    if (caminho === "/colunas") return rota.fulfill({ json: colunasFixture });
    if (caminho === "/importacoes/ativa") {
      return opcoes.importacaoAtiva
        ? rota.fulfill({ json: { id: "i1", status: "PROCESSANDO", total: 1200, processadas: 480, criadas: 410, atualizadas: 62, recusadas: 8 } })
        : rota.fulfill({ status: 204 });
    }
    if (caminho === "/importacoes/i1") {
      return rota.fulfill({ json: {
        id: "i1", status: "PROCESSANDO", total: 1200, processadas: 480, criadas: 410, atualizadas: 62, recusadas: 8,
        erros: [{ linha: 14, motivo: "Preço inválido: “a combinar”." }, { linha: 203, motivo: "Código repetido na planilha." }],
      } });
    }
    if (metodo === "POST" && caminho === "/importacoes") return rota.fulfill({ status: 201, json: { id: "i2", status: "ENVIADA", fonte: "XLSX", abas: null } });
    if (caminho === "/importacoes/i2/analise") {
      return rota.fulfill({ json: {
        cabecalho: ["Produto", "SKU", "Valor", "Grupo", "Fornecedor"],
        amostra: [["Camiseta algodão", "CAM-1", "39,90", "Camisetas", "Malharia Sul"], ["Caneca branca", "CAN-1", "24,00", "Canecas", "Louças ABC"]],
        sugestao: [{ indice: 0, coluna: "nome" }, { indice: 1, coluna: "codigo" }, { indice: 2, coluna: "preco" }, { indice: 3, coluna: "categoria" }],
        tiposSugeridos: [null, "TEXTO", "MOEDA", "LISTA", "TEXTO"],
      } });
    }
    const foto = caminho.match(/^\/(p\d+)\/foto$/);
    if (foto && metodo === "GET") {
      const produto = produtos.find((item) => item.id === foto[1]);
      if (!produto?.foto) return rota.fulfill({ status: 404, json: { codigo: "CATALOGO_FOTO_NAO_ENCONTRADA" } });
      const indice = Number(foto[1].slice(1)) - 1;
      return rota.fulfill({ json: { imagemId: `img${indice}`, status: "PRONTA", motivo: null, miniaturaUrl: miniatura(indice), ampliadaUrl: miniatura(indice), largura: 800, altura: 800 } });
    }
    const edicao = caminho.match(/^\/(p\d+)$/);
    if (edicao && metodo === "PUT") {
      const atual = produtos.find((item) => item.id === edicao[1])!;
      if (opcoes.conflito) {
        return rota.fulfill({ status: 409, json: {
          codigo: "CATALOGO_CONFLITO_DE_VERSAO", detail: "Outra pessoa alterou este produto.",
          atual: { ...atual, nome: `${atual.nome} (revisado)`, versao: atual.versao + 1 },
        } });
      }
      const corpo = rota.request().postDataJSON() as Record<string, unknown>;
      Object.assign(atual, corpo, { versao: atual.versao + 1 });
      return rota.fulfill({ json: atual });
    }
    return rota.fulfill({ status: 501, json: { detail: "Rota de produtos não prevista pela fixture local." } });
  });
  return { escritas };
}
