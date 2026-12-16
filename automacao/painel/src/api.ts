import type {
  DetalheExecucao,
  PaginaExecucoes,
} from "../../src/operacao/contratos";
import type { DadosEtapa, EtapaFunil } from "../../src/operacao/funil-contrato";
import type { ConfiguracaoSetorDoVinculo } from "../../src/operacao/setor-do-vinculo-contrato";
export type { DetalheExecucao, PaginaExecucoes };
export interface Usuario {
  nome: string;
  papel: string;
}
export interface EstadoOperacao {
  estado: string;
  automacaoHabilitada: boolean;
  followUpHabilitado: boolean;
  executorDisponivel: boolean;
  sistematicasHabilitadas?: boolean;
  sistematicasDisponiveis?: boolean;
  resumo: {
    total: number;
    sucesso: number;
    falhas: number;
    emExecucao: number;
  } | null;
}
export class ErroApi extends Error {
  constructor(
    readonly codigo: string,
    readonly status: number,
  ) {
    super(codigo);
  }
}
async function chamar<T>(rota: string, body?: object, method = body ? "POST" : "GET"): Promise<T> {
  const response = await fetch("/painel/api" + rota, {
    method,
    credentials: "same-origin",
    cache: "no-store",
    headers: body ? { "Content-Type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    if (response.status === 401 && !(rota === "/sessao" && body))
      window.dispatchEvent(new Event("sessao-expirada"));
    throw new ErroApi(data?.codigo || "ERRO", response.status);
  }
  return (response.status === 204 ? undefined : await response.json()) as T;
}
export const api = {
  sessao: () => chamar<{ usuario: Usuario }>("/sessao"),
  entrar: (email: string, senha: string) =>
    chamar<{ usuario: Usuario }>("/sessao", { email, senha }),
  sair: () => chamar("/sair", {}),
  estado: () => chamar<EstadoOperacao>("/status"),
  listar: (pagina: number, status: string, fluxoId = "") =>
    chamar<PaginaExecucoes>(
      "/execucoes?" +
        new URLSearchParams({
          pagina: String(pagina),
          tamanho: "20",
          ...(status ? { status } : {}),
          ...(fluxoId ? { fluxoId } : {}),
        }),
    ),
  detalhar: (id: string) =>
    chamar<DetalheExecucao>("/execucoes/" + encodeURIComponent(id)),
  prompts: () => chamar<{ chave: string; valor: string }[]>("/prompts"),
  salvarPrompt: (chave: string, valor: string) =>
    chamar<void>("/prompts/" + encodeURIComponent(chave), { valor }, "PUT"),
  setorDoVinculo: () => chamar<ConfiguracaoSetorDoVinculo>("/distribuicao/setor-do-vinculo"),
  salvarSetorDoVinculo: (setorId:string) =>
    chamar<void>("/distribuicao/setor-do-vinculo",{setorId},"PUT"),
  etapas: () => chamar<EtapaFunil[]>("/funil/etapas"),
  criarEtapa: (dados: DadosEtapa) => chamar<EtapaFunil>("/funil/etapas", dados),
  atualizarEtapa: (id: string, dados: DadosEtapa) =>
    chamar<EtapaFunil>("/funil/etapas/" + encodeURIComponent(id), dados, "PUT"),
  excluirEtapa: (id: string) =>
    chamar<void>("/funil/etapas/" + encodeURIComponent(id), undefined, "DELETE"),
};
