/** Contrato de `/api/v1/automacao/produtos` (docs/automacao/e258-catalogo-de-produtos.md §3 e §5). */

export const TIPOS_DE_COLUNA = ["TEXTO", "TEXTO_LONGO", "NUMERO", "MOEDA", "SIM_NAO", "LISTA", "URL"] as const;
export type TipoDeColuna = (typeof TIPOS_DE_COLUNA)[number];

export type OrigemDoProduto = "MANUAL" | "IMPORTACAO" | "ERP";
export type ValorDaCelula = string | number | boolean;
export type ValoresDoProduto = Record<string, ValorDaCelula | null>;

export type StatusDaFoto = "AGUARDANDO" | "PROCESSANDO" | "PRONTA" | "RECUSADA" | "REMOVENDO";

export interface Produto {
  id: string;
  nome: string;
  codigo: string | null;
  valores: ValoresDoProduto;
  ativo: boolean;
  origem: OrigemDoProduto;
  versao: number;
  foto: { miniaturaUrl: string | null; status: StatusDaFoto } | null;
  atualizadoEm: string;
}

export interface PaginaDeProdutos {
  itens: Produto[];
  proximoCursor: string | null;
}

export interface ContagemDeProdutos {
  total: number;
  ativos: number;
}

export interface ColunaDoProduto {
  id: string;
  chave: string;
  rotulo: string;
  tipo: TipoDeColuna;
  opcoes: string[] | null;
  ordem: number;
  obrigatoria: boolean;
  pesquisavel: boolean;
  visivelParaIa: boolean;
  largura: number | null;
  ativa: boolean;
  fixa: boolean;
  origem: "MANUAL" | "ERP";
  versao: number;
}

export interface DadosDaColuna {
  rotulo: string;
  tipo: TipoDeColuna;
  opcoes?: string[] | null;
  obrigatoria: boolean;
  pesquisavel: boolean;
  visivelParaIa: boolean;
  largura?: number | null;
}

/** Filtro da lista; o mesmo objeto vai para ações em massa e exportação. */
export interface FiltroDeProdutos {
  q?: string;
  ativo?: boolean;
  foto?: "com" | "sem";
  f?: Record<string, string>;
}

export interface DadosDoProduto {
  nome: string;
  codigo: string | null;
  valores: ValoresDoProduto;
  ativo: boolean;
}

export interface ErroDeCampo {
  campo: string;
  motivo: string;
}

export type AcaoEmMassa = "ATIVAR" | "DESATIVAR" | "EXCLUIR";
export type StatusDeTarefa = "PENDENTE" | "PROCESSANDO" | "CONCLUIDA" | "FALHOU";

/** 200 `{afetados}` quando síncrona; 202 `{id,status,total}` quando vira job. */
export type ResultadoDaAcao = { afetados: number } | { id: string; status: StatusDeTarefa; total: number };

export interface ProgressoDaAcao {
  id: string;
  status: StatusDeTarefa;
  total: number | null;
  processadas: number;
}

export interface EnvioDeFoto {
  imagemId: string;
  url: string;
  campos: Record<string, string>;
  tamanhoMaximo: number;
  tipos: string[];
  expiraEm: string;
}

export interface FotoDoProduto {
  imagemId: string;
  status: StatusDaFoto;
  motivo?: string | null;
  miniaturaUrl: string | null;
  ampliadaUrl: string | null;
  largura: number | null;
  altura: number | null;
}

export type FormatoDeExportacao = "XLSX" | "CSV";

export interface Exportacao {
  id: string;
  status: StatusDeTarefa;
  total: number | null;
  processadas: number;
  url?: string | null;
  erro?: string | null;
}

export type StatusDaImportacao = "ENVIADA" | "ANALISADA" | "PROCESSANDO" | "CONCLUIDA" | "FALHOU" | "CANCELADA";
export type ModoDeImportacao = "ADICIONAR" | "ATUALIZAR_POR_CODIGO";

export interface ImportacaoEnviada {
  id: string;
  status: StatusDaImportacao;
  fonte: "XLSX" | "CSV" | "GOOGLE_SHEETS";
  abas?: string[] | null;
}

export interface Mapeamento {
  indice: number;
  coluna: string | null;
}

export interface AnaliseDaImportacao {
  cabecalho: string[];
  amostra: string[][];
  sugestao: Mapeamento[];
  /** Por índice da coluna da planilha: lista alinhada ao cabeçalho ou objeto `{"<indice>": tipo}`. */
  tiposSugeridos?: (TipoDeColuna | null)[] | Record<string, TipoDeColuna>;
}

export interface ErroDaPrevia {
  /** Índice da coluna da planilha, ou chave da coluna do catálogo. */
  indice?: number;
  coluna?: string;
  motivo: string;
}

export interface LinhaDaPrevia {
  linha: number;
  celulas: string[];
  erros: ErroDaPrevia[];
}

export interface PreviaDaImportacao {
  linhas: LinhaDaPrevia[];
}

export interface ProgressoDaImportacao {
  id: string;
  status: StatusDaImportacao;
  total: number | null;
  processadas: number;
  criadas: number;
  atualizadas: number;
  recusadas: number;
  erros?: { linha: number; motivo: string }[];
  erro?: string | null;
  iniciadaEm?: string | null;
  concluidaEm?: string | null;
}
