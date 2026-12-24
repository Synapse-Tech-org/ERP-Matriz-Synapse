import type { DadosEtapa, EtapaFunil } from "./funil-contrato.js";

export interface CatalogoFunil {
  listar(token: string): Promise<EtapaFunil[]>;
  criar(token: string, dados: DadosEtapa): Promise<EtapaFunil>;
  atualizar(token: string, id: string, dados: DadosEtapa): Promise<EtapaFunil>;
  excluir(token: string, id: string): Promise<void>;
}

export class FalhaCatalogoFunil extends Error {
  constructor(readonly status: number, readonly codigo: string) {
    super(codigo);
  }
}

const falhasCrm: Partial<Record<number, string>> = {
  400: "ETAPA_INVALIDA",
  401: "SESSAO_EXPIRADA",
  403: "ETAPA_SEM_PERMISSAO",
  404: "ETAPA_NAO_ENCONTRADA",
  409: "ETAPA_CONFLITO",
};

export class CatalogoFunilCrm implements CatalogoFunil {
  constructor(private readonly base: string, private readonly cliente: typeof fetch = fetch) {}

  listar(token: string) {
    return this.chamar<EtapaFunil[]>("GET", token);
  }

  criar(token: string, dados: DadosEtapa) {
    return this.chamar<EtapaFunil>("POST", token, "", dados);
  }

  atualizar(token: string, id: string, dados: DadosEtapa) {
    return this.chamar<EtapaFunil>("PUT", token, id, dados);
  }

  async excluir(token: string, id: string) {
    await this.chamar<void>("DELETE", token, id);
  }

  private async chamar<T>(method: string, token: string, id = "", dados?: DadosEtapa): Promise<T> {
    try {
      const rota = "/api/v1/etapas" + (id ? "/" + encodeURIComponent(id) : "");
      const r = await this.cliente(new URL(rota, this.base), {
        method,
        redirect: "error",
        signal: AbortSignal.timeout(5000),
        headers: {
          Accept: "application/json",
          Authorization: "Bearer " + token,
          ...(dados ? { "Content-Type": "application/json" } : {}),
        },
        ...(dados ? { body: JSON.stringify(dados) } : {}),
      });
      if (!r.ok) {
        await r.body?.cancel();
        const codigo = falhasCrm[r.status];
        throw new FalhaCatalogoFunil(codigo ? r.status : 503, codigo ?? "CRM_INDISPONIVEL");
      }
      if (method === "DELETE" && r.status === 204) return undefined as T;
      return await r.json() as T;
    } catch (erro) {
      if (erro instanceof FalhaCatalogoFunil) throw erro;
      throw new FalhaCatalogoFunil(503, "CRM_INDISPONIVEL");
    }
  }
}
