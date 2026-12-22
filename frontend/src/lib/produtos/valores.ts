/**
 * Valores das células do catálogo: leitura do que a pessoa digita, apresentação e checagem de
 * formato. Os limites de tamanho e faixa ficam no backend (`synapse.catalogo.*`); a tela só antecipa o
 * que dá para saber sem consultar a instância e mostra a recusa do servidor (422) no resto.
 */
import type { ColunaDoProduto, TipoDeColuna, ValorDaCelula } from "./types";

const LOCALIDADE = "pt-BR";
const moeda = new Intl.NumberFormat(LOCALIDADE, { style: "currency", currency: "BRL" });
const numero = new Intl.NumberFormat(LOCALIDADE, { maximumFractionDigits: 6 });

/** Motivos que a tela consegue apontar antes de gravar; o texto vem do catálogo (`produtos.motivos`). */
export type MotivoLocal = "OBRIGATORIO" | "NUMERO_INVALIDO" | "URL_INVALIDA" | "OPCAO_INVALIDA";

export function formatarMoeda(valor: number): string {
  return moeda.format(valor);
}

export function formatarNumero(valor: number): string {
  return numero.format(valor);
}

/** Aceita `1.234,56`, `1234.56`, `R$ 12,90` e `-3`; devolve `null` para vazio e `NaN` para inválido. */
export function lerNumero(texto: string): number | null {
  const limpo = texto.replace(/R\$/gi, "").replace(/\s/g, "");
  if (!limpo) return null;
  const normalizado = limpo.includes(",")
    ? limpo.replace(/\./g, "").replace(",", ".")
    : (limpo.match(/\./g) ?? []).length > 1 ? limpo.replace(/\./g, "") : limpo;
  return /^-?\d+(\.\d+)?$/.test(normalizado) ? Number(normalizado) : Number.NaN;
}

/** Máscara de moeda: os dígitos digitados são centavos (`1290` → 12,90). */
export function centavosDigitados(texto: string): number | null {
  const digitos = texto.replace(/\D/g, "");
  return digitos ? Number(digitos) / 100 : null;
}

export function ehUrl(texto: string): boolean {
  try {
    const url = new URL(texto);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

export function vazio(valor: ValorDaCelula | null | undefined): boolean {
  return valor === null || valor === undefined || (typeof valor === "string" && valor.trim() === "");
}

/** Texto da célula fechada. SIM_NAO fica com o componente, que tem os rótulos do catálogo. */
export function apresentar(tipo: TipoDeColuna, valor: ValorDaCelula | null | undefined): string {
  if (vazio(valor)) return "";
  if (tipo === "MOEDA" && typeof valor === "number") return formatarMoeda(valor);
  if (tipo === "NUMERO" && typeof valor === "number") return formatarNumero(valor);
  return String(valor);
}

export function motivoLocal(coluna: Pick<ColunaDoProduto, "tipo" | "obrigatoria" | "opcoes">, valor: ValorDaCelula | null | undefined): MotivoLocal | null {
  if (vazio(valor)) return coluna.obrigatoria ? "OBRIGATORIO" : null;
  switch (coluna.tipo) {
    case "NUMERO":
    case "MOEDA":
      return typeof valor === "number" && Number.isFinite(valor) ? null : "NUMERO_INVALIDO";
    case "URL":
      return ehUrl(String(valor)) ? null : "URL_INVALIDA";
    case "LISTA":
      return coluna.opcoes?.includes(String(valor)) ? null : "OPCAO_INVALIDA";
    default:
      return null;
  }
}
