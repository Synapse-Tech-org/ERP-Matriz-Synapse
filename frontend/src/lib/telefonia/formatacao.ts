import { interpolarCatalogo } from "@/lib/atendimento/variaveis-do-template";

/** Modelos vindos de `textos.telefonia.formatos` (textos.json); aqui só a aritmética. */
export interface ModelosDeFormato {
  horasMinutos: string;
  minutosSegundos: string;
  segundos: string;
  percentual: string;
  pontos: string;
  idadeMinutos: string;
  idadeHoras: string;
  idadeHorasMinutos: string;
}

const NUMERO = new Intl.NumberFormat("pt-BR");
const UMA_CASA = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
const SINAL_MENOS = "−";

export function formatarNumero(valor: number): string {
  return NUMERO.format(Math.round(valor));
}

/** 42 → "42s"; 312 → "5m 12s"; 3720 → "1h 02m" (mesmas regras do `dur()` do mockup). */
export function formatarDuracao(segundosBrutos: number, modelos: ModelosDeFormato): string {
  const segundos = Math.max(0, Math.round(segundosBrutos));
  if (segundos >= 3600) {
    const horas = Math.floor(segundos / 3600);
    const minutos = Math.round((segundos % 3600) / 60);
    return interpolarCatalogo(modelos.horasMinutos, { h: String(horas), m: String(minutos).padStart(2, "0") });
  }
  if (segundos >= 60) {
    const minutos = Math.floor(segundos / 60);
    return interpolarCatalogo(modelos.minutosSegundos, { m: String(minutos), s: String(segundos % 60).padStart(2, "0") });
  }
  return interpolarCatalogo(modelos.segundos, { s: String(segundos) });
}

export function formatarPercentual(valor: number, modelos: ModelosDeFormato): string {
  return interpolarCatalogo(modelos.percentual, { valor: UMA_CASA.format(valor) });
}

/** Percentual de `parte` em `total`, com uma casa; total zero dá zero (sem divisão por zero). */
export function percentual(parte: number, total: number): number {
  return total > 0 ? Math.round((parte / total) * 1000) / 10 : 0;
}

/** Minutos desde a perda: "há 6 min", "há 1h", "há 2h01". */
export function formatarIdade(minutos: number, modelos: ModelosDeFormato): string {
  const inteiro = Math.max(0, Math.floor(minutos));
  if (inteiro < 60) return interpolarCatalogo(modelos.idadeMinutos, { n: String(inteiro) });
  const horas = Math.floor(inteiro / 60);
  const resto = inteiro % 60;
  return resto
    ? interpolarCatalogo(modelos.idadeHorasMinutos, { h: String(horas), m: String(resto).padStart(2, "0") })
    : interpolarCatalogo(modelos.idadeHoras, { h: String(horas) });
}

export function minutosDesde(iso: string, agora: Date): number {
  return (agora.getTime() - new Date(iso).getTime()) / 60_000;
}

const HORA = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" });

export function formatarHora(iso: string): string {
  return HORA.format(new Date(iso));
}

export type TipoDeVariacao = "percentual" | "pontos" | "quantidade" | "segundos";

/** "+12%", "+3,1 pp", "−4", "−2s". O sinal de menos é o tipográfico, como no mockup. */
export function formatarVariacao(valor: number, tipo: TipoDeVariacao, modelos: ModelosDeFormato): string {
  const sinal = valor > 0 ? "+" : valor < 0 ? SINAL_MENOS : "";
  const absoluto = Math.abs(valor);
  switch (tipo) {
    case "percentual":
      return sinal + interpolarCatalogo(modelos.percentual, { valor: UMA_CASA.format(absoluto) });
    case "pontos":
      return sinal + interpolarCatalogo(modelos.pontos, { valor: UMA_CASA.format(absoluto) });
    case "quantidade":
      return sinal + formatarNumero(absoluto);
    case "segundos":
      return sinal + formatarDuracao(absoluto, modelos);
  }
}
