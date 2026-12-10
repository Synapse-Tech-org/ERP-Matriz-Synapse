import { useQuery } from "@tanstack/react-query";

import { apiFetch } from "@/lib/api/http-client";

export type DestinoNasFerias = "RODIZIO" | "USUARIO";

export interface PeriodoDeFerias {
  id: string;
  /** Datas inteiras e inclusivas, `AAAA-MM-DD`, no fuso da instância. */
  dataInicio: string;
  dataFim: string;
  situacao: "PASSADO" | "ATUAL" | "FUTURO";
}

export interface FichaDeFerias {
  habilitada: boolean;
  fuso: string;
  periodos: PeriodoDeFerias[];
  substituto: { destino: DestinoNasFerias; substitutoId: string | null } | null;
}

const rotaDoUsuario = (usuarioId: string) => `/api/v1/usuarios/${encodeURIComponent(usuarioId)}`;

export const consultarFerias = (usuarioId: string, signal?: AbortSignal) =>
  apiFetch<FichaDeFerias>(`${rotaDoUsuario(usuarioId)}/ferias`, { signal });

export const agendarFerias = (usuarioId: string, dataInicio: string, dataFim: string) =>
  apiFetch<FichaDeFerias>(`${rotaDoUsuario(usuarioId)}/ferias`, {
    method: "POST",
    body: JSON.stringify({ dataInicio, dataFim }),
  });

export const cancelarFerias = (usuarioId: string, periodoId: string) =>
  apiFetch<FichaDeFerias>(`${rotaDoUsuario(usuarioId)}/ferias/${encodeURIComponent(periodoId)}`, {
    method: "DELETE",
  });

/** `destino` nulo = ninguém assume: entrega normalmente. */
export const definirSubstitutoEmFerias = (
  usuarioId: string,
  destino: DestinoNasFerias | null,
  substitutoId: string | null,
) =>
  apiFetch<FichaDeFerias>(`${rotaDoUsuario(usuarioId)}/substituto-em-ferias`, {
    method: "PUT",
    body: JSON.stringify({ destino, substitutoId }),
  });

export const CHAVE_FERIAS_VIGENTES = ["ferias-vigentes"] as const;

const diaEMes = (data: string) => data.split("-").slice(1).reverse().join("/");

/** usuarioId → "dd/mm" do último dia. Vazio com a funcionalidade desligada ou se a consulta falhar. */
export function useFeriasVigentes(): ReadonlyMap<string, string> {
  const { data } = useQuery({
    queryKey: CHAVE_FERIAS_VIGENTES,
    queryFn: ({ signal }) => apiFetch<{ usuarioId: string; ate: string }[]>("/api/v1/ferias/vigentes", { signal }),
    staleTime: 60_000,
    retry: false,
  });
  const lista = Array.isArray(data) ? data : [];
  return new Map(lista.filter((item) => item.usuarioId && item.ate).map((item) => [item.usuarioId, diaEMes(item.ate)]));
}
