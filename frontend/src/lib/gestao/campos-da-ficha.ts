import { apiFetch } from "@/lib/api/http-client";
import type { TipoCampoCustomizado } from "@/lib/lead/types";

export type CampoDaGestao = {
  chave: string;
  rotulo: string;
  tipo: TipoCampoCustomizado;
  opcoes: string[];
  obrigatorio: boolean;
  filtravel: boolean;
  ordem: number;
  ativo: boolean;
  /** Data de nascimento com a mensagem de aniversário ligada. */
  desativacaoBloqueada: boolean;
};

export type DefinicaoDeCampo = Pick<CampoDaGestao, "rotulo" | "tipo" | "opcoes" | "obrigatorio" | "filtravel">;

const BASE = "/api/v1/campos-customizados";

export function listarCamposParaGestao(): Promise<CampoDaGestao[]> {
  return apiFetch<CampoDaGestao[]>(`${BASE}/gestao`);
}

export function criarCampo(definicao: DefinicaoDeCampo): Promise<CampoDaGestao> {
  return apiFetch<CampoDaGestao>(BASE, { method: "POST", body: JSON.stringify(definicao) });
}

export function editarCampo(chave: string, definicao: DefinicaoDeCampo): Promise<CampoDaGestao> {
  return apiFetch<CampoDaGestao>(`${BASE}/${encodeURIComponent(chave)}`, {
    method: "PUT",
    body: JSON.stringify(definicao),
  });
}

export function reordenarCampos(chaves: string[]): Promise<void> {
  return apiFetch<void>(`${BASE}/ordem`, { method: "PUT", body: JSON.stringify({ chaves }) });
}

export function alterarSituacaoDoCampo(chave: string, ativo: boolean): Promise<CampoDaGestao> {
  return apiFetch<CampoDaGestao>(`${BASE}/${encodeURIComponent(chave)}/ativo`, {
    method: "PUT",
    body: JSON.stringify({ ativo }),
  });
}
