import { objeto, type TransporteJson } from "../../followup/http.js";
import { SessaoTecnica } from "./sessao.js";
import type { Atendente } from "../agente/opcoes-transferencia.js";
import { diagnosticarHttp } from "../diagnostico-http.js";

export interface SetorTriagem { id: string; nome: string }
export const uuidSetor = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;

export class EquipeCrm {
  constructor(private readonly base: string, private readonly sessao: Pick<SessaoTecnica, "obter">,
    private readonly http: TransporteJson) {}

  private consultar(caminho: string) {
    return diagnosticarHttp("CRM_EQUIPE", async () =>
      this.http.chamar(this.base + caminho,{Authorization:"Bearer " + await this.sessao.obter()}));
  }

  async listarSetores(): Promise<SetorTriagem[]> {
    const { setores } = objeto(await this.consultar("/api/v1/setores"));
    if (!Array.isArray(setores)) throw new Error("CRM_CATALOGO_SETORES_INVALIDO");
    const aptos: SetorTriagem[] = [];
    const ids = new Set<string>();
    for (const item of setores) {
      const s = objeto(item);
      if (s.ativo !== true || s.recebeDaTriagem !== true) continue;
      if (typeof s.id !== "string" || !uuidSetor.test(s.id) || ids.has(s.id.toLowerCase()) ||
          typeof s.nome !== "string" || !s.nome.trim()) throw new Error("CRM_CATALOGO_SETORES_INVALIDO");
      ids.add(s.id.toLowerCase());
      aptos.push({id:s.id.toLowerCase(),nome:s.nome.trim()});
    }
    return aptos;
  }

  async listarDestinosNominais(): Promise<Atendente[]> {
    const usuarios = await this.consultar("/api/v1/usuarios");
    if (!Array.isArray(usuarios)) throw new Error("CRM_EQUIPE_INVALIDA");
    // Nome e ID sao suficientes para a IA; a API de transferencia revalida o destino.
    return usuarios.map(objeto).flatMap(u => u.ativo === true && (u.papel === "ATENDENTE" || u.papel === "SUBGESTOR")
      && typeof u.id === "string" && uuidSetor.test(u.id) && typeof u.nome === "string" && u.nome.trim()
      ? [{usuarioId:u.id.toLowerCase(),nome:u.nome.trim()}] : []);
  }
}

export function criarCatalogoEquipe(env: NodeJS.ProcessEnv, http: TransporteJson) {
  const email = env.AUTOMACAO_CRM_EQUIPE_EMAIL?.trim();
  const senha = env.AUTOMACAO_CRM_EQUIPE_SENHA;
  if (!email || !senha?.trim()) return undefined;
  const base = (env.AUTOMACAO_CRM_URL || "http://synapse-backend-internal:8080").replace(/\/$/,"");
  return new EquipeCrm(base,new SessaoTecnica(base,{email,senha},http),http);
}
