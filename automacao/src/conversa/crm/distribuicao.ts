import { objeto, textoObrigatorio, type TransporteJson } from "../../followup/http.js";
import { politicasConversa } from "../agente/politicas.js";
import { diagnosticarHttp } from "../diagnostico-http.js";
import type { ParametrosConversa } from "../agente/comandos.js";

export class DistribuicaoCrm {
  constructor(private readonly http:TransporteJson,private readonly base:string,private readonly token:string) {}
  private get(rota:string) {
    return this.http.chamar(new URL("/internal/v1/"+rota,this.base).href,{"X-Synapse-Token":this.token});
  }
  async listarParametros(): Promise<ParametrosConversa> {
    const config = await diagnosticarHttp("CRM_CONFIGURACAO",()=>this.get("automation-config"));
    const parametros = objeto(config).parametros;
    if (!Array.isArray(parametros)) throw new Error("DISTRIBUICAO_CRM_INVALIDA");
    return parametros.map(objeto);
  }
  async consultar(parametrosDoTurno?: ParametrosConversa) {
    const [lista,parametros] = await Promise.all([
      diagnosticarHttp("CRM_EQUIPE",()=>this.get("atendentes/disponiveis")),
      parametrosDoTurno ?? this.listarParametros(),
    ]);
    if (!Array.isArray(lista)) throw new Error("DISTRIBUICAO_CRM_INVALIDA");
    const valores = parametros.filter(p=>p.chave==="transferencia.por_lista");
    const modo = valores[0]?.valor;
    if (valores.length!==1 || (modo!=="true" && modo!=="false")) throw new Error("MODO_TRANSFERENCIA_INVALIDO");
    // Preservar a ordem do CRM; nao enviar emails para o modelo.
    return {politicas:politicasConversa(parametros),porLista:modo==="true",equipe:lista.map(l=>{
      const a=objeto(l);
      return {usuarioId:textoObrigatorio(a.usuarioId),nome:textoObrigatorio(a.nome)};
    })};
  }
}
