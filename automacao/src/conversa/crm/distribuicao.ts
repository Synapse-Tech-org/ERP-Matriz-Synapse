import { objeto, textoObrigatorio, type TransporteJson } from "../../followup/http.js";
import { politicasConversa } from "../agente/politicas.js";
import { diagnosticarHttp } from "../diagnostico-http.js";
import type { ParametrosConversa } from "../agente/comandos.js";
import { lerRegraListaIndisponivel, ordenarDisponiveisPrimeiro, type AtendenteListavel } from "../agente/atendente-indisponivel.js";
import { perfilDoCrm } from "../agente/perfil.js";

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
  private async listarAtendentes(incluir = false): Promise<AtendenteListavel[]> {
    const lista = await diagnosticarHttp("CRM_EQUIPE",()=>this.get("atendentes/disponiveis"+(incluir ? "?incluirIndisponiveis=true" : "")));
    if (!Array.isArray(lista)) throw new Error("DISTRIBUICAO_CRM_INVALIDA");
    // Preservar a ordem do CRM; disponibilidade ausente equivale ao contrato antigo.
    return lista.map(l=>{
      const a=objeto(l);
      return {usuarioId:textoObrigatorio(a.usuarioId),nome:textoObrigatorio(a.nome),disponivel:a.disponivel!==false};
    });
  }
  async listarDisponiveis() {
    return (await this.listarAtendentes()).filter(a=>a.disponivel);
  }
  /**
   * `equipe` sao so os disponiveis: base de rodizio, contagem e fluxos de saida. `listaCompleta` inclui os
   * indisponiveis apenas quando o chamador pede (`listaCompleta`) e a configuracao mandar (lista ligada e
   * `ia.distribuicao.lista.so_disponiveis=false`); caso contrario e a propria equipe.
   */
  async consultar(parametrosDoTurno?: ParametrosConversa, opcoes: {listaCompleta?: boolean} = {}) {
    const parametros = parametrosDoTurno ?? await this.listarParametros();
    const valores = parametros.filter(p=>p.chave==="transferencia.por_lista");
    const modo = valores[0]?.valor;
    if (valores.length!==1 || (modo!=="true" && modo!=="false")) throw new Error("MODO_TRANSFERENCIA_INVALIDO");
    const regraLista = lerRegraListaIndisponivel(parametros,modo==="true");
    const incluir = opcoes.listaCompleta === true && regraLista.incluirIndisponiveis;
    const todos = await this.listarAtendentes(incluir);
    const equipe = todos.filter(a=>a.disponivel).map(({usuarioId,nome})=>({usuarioId,nome}));
    return {politicas:politicasConversa(parametros),porLista:modo==="true",equipe,
      listaCompleta:incluir ? ordenarDisponiveisPrimeiro(todos) : todos.filter(a=>a.disponivel),
      regraLista,perfil:perfilDoCrm(parametros)};
  }
}
