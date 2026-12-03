import type { UnidadeDaSerie } from "./tipos";

/**
 * Período da Telefonia. Os atalhos seguem o mockup (TelefoniaV2): 7 e 30 dias são janelas
 * corridas terminando hoje, não "semana" e "mês" de calendário (divergência registrada no E236).
 */
export type PeriodoPredefinido = "hoje" | "7d" | "30d" | "ano";
/** O que o seletor da tela Telefonia e a URL sabem expressar. */
export type PeriodoDaTela = { tipo: PeriodoPredefinido } | { tipo: "intervalo"; de: string; ate: string };
/**
 * O que a porta aceita (contrato provisório). `meses` existe para o Dashboard, cujo filtro permite
 * meses salteados: cada mês é uma janela e o que não foi marcado fica de fora, como no backend
 * (FiltroTemporalDashboard.java:101-103 e DashboardVisaoGeralRepositorioJdbc.java:738-747).
 */
export type Periodo = PeriodoDaTela | { tipo: "meses"; ano: number; meses: readonly number[] };

export const PERIODOS_PREDEFINIDOS: readonly PeriodoPredefinido[] = ["hoje", "7d", "30d", "ano"];

/** Acima disso o gráfico agrupa por mês, como o mockup faz com o intervalo personalizado. */
export const LIMITE_DE_DIAS_POR_DIA = 62;

const MS_POR_DIA = 86_400_000;

export function isoLocal(data: Date): string {
  const mes = String(data.getMonth() + 1).padStart(2, "0");
  const dia = String(data.getDate()).padStart(2, "0");
  return `${data.getFullYear()}-${mes}-${dia}`;
}

export function paraDataLocal(iso: string): Date {
  const [ano, mes, dia] = iso.slice(0, 10).split("-").map(Number);
  return new Date(ano, mes - 1, dia);
}

export function somarDias(data: Date, dias: number): Date {
  return new Date(data.getFullYear(), data.getMonth(), data.getDate() + dias);
}

/** Dias corridos entre duas datas ISO, contando as duas pontas. */
export function diasNoIntervalo(de: string, ate: string): number {
  return Math.round((paraDataLocal(ate).getTime() - paraDataLocal(de).getTime()) / MS_POR_DIA) + 1;
}

export interface JanelaDoPeriodo {
  de: string;
  ate: string;
}

export function janelaDoPeriodo(periodo: PeriodoDaTela, hoje: Date): JanelaDoPeriodo {
  const fim = isoLocal(hoje);
  switch (periodo.tipo) {
    case "hoje":
      return { de: fim, ate: fim };
    case "7d":
      return { de: isoLocal(somarDias(hoje, -6)), ate: fim };
    case "30d":
      return { de: isoLocal(somarDias(hoje, -29)), ate: fim };
    case "ano":
      return { de: `${hoje.getFullYear()}-01-01`, ate: fim };
    case "intervalo":
      return periodo.de <= periodo.ate ? { de: periodo.de, ate: periodo.ate } : { de: periodo.ate, ate: periodo.de };
  }
}

function mesesOrdenados(meses: readonly number[]): number[] {
  return [...new Set(meses)].sort((a, b) => a - b);
}

/**
 * Janelas disjuntas do período, em ordem. Só a lista de meses tem mais de uma; nela o mês corrente
 * para em hoje e mês futuro não gera janela, então a lista pode vir vazia.
 */
export function janelasDoPeriodo(periodo: Periodo, hoje: Date): JanelaDoPeriodo[] {
  if (periodo.tipo !== "meses") return [janelaDoPeriodo(periodo, hoje)];
  const limite = isoLocal(hoje);
  return mesesOrdenados(periodo.meses)
    .map((mes) => ({ de: isoLocal(new Date(periodo.ano, mes - 1, 1)), ate: isoLocal(new Date(periodo.ano, mes, 0)) }))
    .filter(({ de }) => de <= limite)
    .map(({ de, ate }) => ({ de, ate: ate < limite ? ate : limite }));
}

export function unidadeDoPeriodo(periodo: Periodo, hoje: Date): UnidadeDaSerie {
  if (periodo.tipo === "hoje") return "hora";
  if (periodo.tipo === "ano") return "mes";
  const dias = janelasDoPeriodo(periodo, hoje).reduce((total, { de, ate }) => total + diasNoIntervalo(de, ate), 0);
  return dias > LIMITE_DE_DIAS_POR_DIA ? "mes" : "dia";
}

/** Chave estável para o cache do TanStack Query. */
export function chaveDoPeriodo(periodo: Periodo): string {
  if (periodo.tipo === "meses") return `meses:${periodo.ano}:${mesesOrdenados(periodo.meses).join(",")}`;
  return periodo.tipo === "intervalo" ? `intervalo:${periodo.de}:${periodo.ate}` : periodo.tipo;
}

const INTERVALO_NA_URL = /^(\d{4}-\d{2}-\d{2})_(\d{4}-\d{2}-\d{2})$/;

/** Lê `?periodo=` da URL; qualquer valor inválido cai em "hoje". */
export function periodoDaUrl(valor: string | null): PeriodoDaTela {
  if (!valor) return { tipo: "hoje" };
  if ((PERIODOS_PREDEFINIDOS as readonly string[]).includes(valor)) return { tipo: valor as PeriodoPredefinido };
  const intervalo = INTERVALO_NA_URL.exec(valor);
  if (!intervalo) return { tipo: "hoje" };
  const [, de, ate] = intervalo;
  if (Number.isNaN(paraDataLocal(de).getTime()) || Number.isNaN(paraDataLocal(ate).getTime())) return { tipo: "hoje" };
  return de <= ate ? { tipo: "intervalo", de, ate } : { tipo: "intervalo", de: ate, ate: de };
}

export function periodoParaUrl(periodo: PeriodoDaTela): string | null {
  if (periodo.tipo === "hoje") return null;
  return periodo.tipo === "intervalo" ? `${periodo.de}_${periodo.ate}` : periodo.tipo;
}
