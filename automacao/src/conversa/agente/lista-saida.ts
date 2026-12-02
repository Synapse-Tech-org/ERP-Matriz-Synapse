import { randomUUID } from "node:crypto";
import type { ListaConversa } from "../envio-lista.js";
import { atendentesListaveis, type Atendente } from "./opcoes-transferencia.js";

export const PREFIXO_ESCOLHA_SAIDA = "ia-sair:";

export function listaAtendentes(opcoes: ListaConversa["opcoes"]): ListaConversa {
  return {texto:"Escolha um atendente.",titulo:"Atendentes",botao:"Ver atendentes",opcoes};
}

export function prepararListaSaida(equipe: readonly Atendente[]) {
  const id = randomUUID();
  const opcoes = atendentesListaveis(equipe).map(a => ({
    id:PREFIXO_ESCOLHA_SAIDA + id + ":" + a.usuarioId,
    titulo:[...a.nome.trim()].slice(0,24).join(""),
    destino:a.usuarioId,
  }));
  return {
    id,
    destinos:Object.fromEntries(opcoes.map(o=>[o.id,o.destino])),
    lista:listaAtendentes(opcoes.map(({id,titulo})=>({id,titulo}))),
  };
}
