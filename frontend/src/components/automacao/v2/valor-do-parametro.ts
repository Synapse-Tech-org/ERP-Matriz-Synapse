import { preencher } from "@/components/gestao/apoio";
import { emBranco } from "@/lib/automacao/conteudo-faq";
import { destinoDaChave } from "@/lib/automacao/mapa-de-chaves";
import type { ParametroAutomacao } from "@/lib/automacao/types";
import type { TextosAutomacaoV2 } from "@/lib/config/textos-automacao-v2.padrao";

export function limitesDe(parametro: ParametroAutomacao) {
  const destino = destinoDaChave(parametro.chave);
  return {
    min: parametro.valorMin ?? destino.min,
    max: parametro.valorMax ?? destino.max,
    unidade: parametro.unidade ?? destino.unidade,
  };
}

export const ehNumerico = ({ tipo }: ParametroAutomacao) => tipo === "INT" || tipo === "DECIMAL";

/** Mesmas recusas do CRM (vazio, tipo e faixa), mostradas no campo antes de enviar. */
export function erroDoValor(parametro: ParametroAutomacao, valor: string, t: TextosAutomacaoV2["comum"]): string | null {
  const limpo = valor.trim();
  if (!limpo) return destinoDaChave(parametro.chave).aceitaVazio ? null : t.valorObrigatorio;
  if (!ehNumerico(parametro)) return null;
  if (parametro.tipo === "INT" && !/^-?\d+$/.test(limpo)) return t.erroNumero;
  const numero = Number(limpo);
  if (!Number.isFinite(numero)) return t.erroDecimal;
  const { min, max } = limitesDe(parametro);
  if ((min != null && numero < min) || (max != null && numero > max)) {
    if (min != null && max != null) return preencher(t.erroFaixa, { min, max });
    return min != null ? preencher(t.erroMinimo, { min }) : preencher(t.erroMaximo, { max: max! });
  }
  return null;
}

/** Texto vai como foi digitado; número vai sem espaço; só espaços, onde vazio é aceito, vira vazio. */
export function valorParaGravar(parametro: ParametroAutomacao, digitado: string): string {
  if (parametro.tipo !== "TEXT") return digitado.trim();
  return destinoDaChave(parametro.chave).aceitaVazio && emBranco(digitado) ? "" : digitado;
}
