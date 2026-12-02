import { percentual } from "./formatacao";
import type {
  Canal,
  Chamada,
  DesempenhoDoAtendente,
  MetricasDoCanal,
  OcupacaoDasLinhas,
  PontoDaSerie,
  StatusDaChamada,
} from "./tipos";

/** Fixo + WhatsApp somados. Médias ponderadas: conversa pelas atendidas, espera pelas recebidas. */
export function somarCanais(fixo: MetricasDoCanal, whatsapp: MetricasDoCanal): MetricasDoCanal {
  const atendidas = fixo.atendidas + whatsapp.atendidas;
  const recebidas = fixo.recebidas + whatsapp.recebidas;
  const ponderar = (a: number, pa: number, b: number, pb: number) => (pa + pb > 0 ? Math.round((a * pa + b * pb) / (pa + pb)) : 0);
  return {
    total: fixo.total + whatsapp.total,
    recebidas,
    feitas: fixo.feitas + whatsapp.feitas,
    atendidas,
    perdidas: fixo.perdidas + whatsapp.perdidas,
    conversaMediaSegundos: ponderar(fixo.conversaMediaSegundos, fixo.atendidas, whatsapp.conversaMediaSegundos, whatsapp.atendidas),
    esperaMediaSegundos: ponderar(fixo.esperaMediaSegundos, fixo.recebidas, whatsapp.esperaMediaSegundos, whatsapp.recebidas),
    gravadas: fixo.gravadas + whatsapp.gravadas,
    videos: (fixo.videos ?? 0) + (whatsapp.videos ?? 0),
  };
}

export function taxaDeAtendimento(metricas: MetricasDoCanal): number {
  return percentual(metricas.atendidas, metricas.recebidas);
}

/** Qual lado vence a linha do comparativo Fixo × WhatsApp; empate ou linha sem critério = nenhum. */
export function melhorDaLinha(fixo: number, whatsapp: number, maiorEhMelhor: boolean | null): "fixo" | "whatsapp" | null {
  if (maiorEhMelhor === null || fixo === whatsapp) return null;
  return (fixo > whatsapp) === maiorEhMelhor ? "fixo" : "whatsapp";
}

/** Limiares do veredito do mockup (`occVals`): bloqueio sobre as recebidas no fixo e expediente lotado. */
export const LIMIARES_DE_OCUPACAO = { bloqueioAlto: 3, bloqueioMedio: 1.5, lotadoAlto: 8, lotadoMedio: 4 } as const;

export type NivelDeOcupacao = "alto" | "medio" | "baixo";

export interface ResumoDaOcupacao {
  nivel: NivelDeOcupacao;
  bloqueios: number;
  percentualBloqueado: number;
  horasLotadas: number[];
}

export function resumirOcupacao(ocupacao: OcupacaoDasLinhas, recebidasNoFixo: number): ResumoDaOcupacao {
  const bloqueios = ocupacao.horas.reduce((total, hora) => total + hora.bloqueios, 0);
  const percentualBloqueado = recebidasNoFixo > 0 ? (bloqueios / recebidasNoFixo) * 100 : 0;
  const lotado = ocupacao.percentualDoExpedienteLotado;
  const { bloqueioAlto, bloqueioMedio, lotadoAlto, lotadoMedio } = LIMIARES_DE_OCUPACAO;
  const nivel: NivelDeOcupacao = percentualBloqueado >= bloqueioAlto || lotado >= lotadoAlto
    ? "alto"
    : percentualBloqueado >= bloqueioMedio || lotado >= lotadoMedio ? "medio" : "baixo";
  return {
    nivel,
    bloqueios,
    percentualBloqueado,
    horasLotadas: ocupacao.horas.filter((hora) => hora.pico >= ocupacao.capacidade).map((hora) => hora.hora),
  };
}

export type CriterioDeAtendente = "atendidas" | "perdidas" | "falado" | "media";

export function atendidasDo(atendente: DesempenhoDoAtendente): number {
  return atendente.fixo + atendente.whatsapp;
}

export function mediaDo(atendente: DesempenhoDoAtendente): number {
  const atendidas = atendidasDo(atendente);
  return atendidas > 0 ? atendente.faladoSegundos / atendidas : 0;
}

const VALOR_DO_CRITERIO: Record<CriterioDeAtendente, (a: DesempenhoDoAtendente) => number> = {
  atendidas: atendidasDo,
  perdidas: (a) => a.perdidas,
  falado: (a) => a.faladoSegundos,
  media: mediaDo,
};

/** Sempre do maior para o menor, como no mockup; devolve uma cópia. */
export function ordenarAtendentes(lista: readonly DesempenhoDoAtendente[], criterio: CriterioDeAtendente): DesempenhoDoAtendente[] {
  const valor = VALOR_DO_CRITERIO[criterio];
  return [...lista].sort((a, b) => valor(b) - valor(a));
}

export type FiltroDeStatus = "todas" | "atendidas" | "perdidas" | "caixa";
export const FILTROS_DE_STATUS: readonly FiltroDeStatus[] = ["todas", "atendidas", "perdidas", "caixa"];
export type FiltroDeCanal = "todos" | Canal;
export const FILTROS_DE_CANAL: readonly FiltroDeCanal[] = ["todos", "fixo", "whatsapp", "interno"];

const GRUPO_DO_STATUS: Record<StatusDaChamada, Exclude<FiltroDeStatus, "todas">> = {
  atendida: "atendidas",
  interna: "atendidas",
  perdida: "perdidas",
  desistiu: "perdidas",
  recusada: "perdidas",
  sem_resposta: "perdidas",
  interna_nao_atendida: "perdidas",
  caixa_postal: "caixa",
};

export function statusNoFiltro(status: StatusDaChamada, filtro: FiltroDeStatus): boolean {
  return filtro === "todas" || GRUPO_DO_STATUS[status] === filtro;
}

export interface FiltrosDeChamadas {
  busca: string;
  canal: FiltroDeCanal;
  soComGravacao: boolean;
}

/** Busca, canal e gravação — o status fica de fora para os contadores do segmentado. */
export function filtrarChamadas(chamadas: readonly Chamada[], filtros: FiltrosDeChamadas): Chamada[] {
  const termo = filtros.busca.trim().toLocaleLowerCase("pt-BR");
  return chamadas.filter((chamada) => {
    if (filtros.canal !== "todos" && chamada.canal !== filtros.canal) return false;
    if (filtros.soComGravacao && !chamada.temGravacao) return false;
    if (!termo) return true;
    const texto = [chamada.contato.nome, chamada.contato.numero, chamada.atendente, chamada.ramal].filter(Boolean).join(" ");
    return texto.toLocaleLowerCase("pt-BR").includes(termo);
  });
}

export function contarPorStatus(chamadas: readonly Chamada[]): Record<FiltroDeStatus, number> {
  return Object.fromEntries(
    FILTROS_DE_STATUS.map((filtro) => [filtro, chamadas.filter((c) => statusNoFiltro(c.status, filtro)).length]),
  ) as Record<FiltroDeStatus, number>;
}

/** Ligação perdida há 30 minutos ou mais ganha destaque em "Retornos pendentes". */
export const MINUTOS_DE_RETORNO_ATRASADO = 30;
/** Meta de atendimento do mockup ("meta 20s"); espera acima disso fica destacada no log. */
export const META_DE_ESPERA_SEGUNDOS = 20;

export function totalDoPonto(ponto: PontoDaSerie): number {
  return ponto.fixoAtendidas + ponto.fixoPerdidas + ponto.whatsappAtendidas + ponto.whatsappPerdidas;
}

/** Índice do ponto mais cheio da série; empate fica com o primeiro. */
export function indiceDoPico(pontos: readonly PontoDaSerie[]): number {
  return pontos.reduce((melhor, ponto, i) => (totalDoPonto(ponto) > totalDoPonto(pontos[melhor]) ? i : melhor), 0);
}
