import type { TransporteJson } from "../../followup/http.js";
import { ConteudoAgenteCrm } from "../crm/conteudo-agente.js";
import { DistribuicaoCrm } from "../crm/distribuicao.js";
import { prepararMensagemSistema } from "../mensagens-sistema.js";
import { responderAoCliente } from "./responder.js";
import type { ParametrosConversa } from "./comandos.js";

type Resposta = Parameters<typeof responderAoCliente>;

// Cada instancia recebe seu proprio CRM; nenhuma consulta usa o banco do n8n.
export function criarAtendimentoCrm(
  env: NodeJS.ProcessEnv,
  http: TransporteJson,
  deps: Omit<Resposta[0], "faq" | "distribuicao">,
) {
  const base = env.AUTOMACAO_CRM_URL || "http://synapse-backend-internal:8080";
  const token = env.SYNAPSE_TOKEN_INTERNO;
  if (!token?.trim()) throw new Error("TOKEN_INTERNO_CRM_AUSENTE");
  const conteudo = new ConteudoAgenteCrm(http, base, token);
  const distribuicao = new DistribuicaoCrm(http, base, token);
  return {
    listarFaq: () => conteudo.listarAtivas(),
    responder: (modelos: Resposta[1], turno: Resposta[2], parametros?: ParametrosConversa) =>
      responderAoCliente({ ...deps, faq: conteudo, distribuicao:{consultar:(_ignorado,opcoes)=>distribuicao.consultar(parametros,opcoes)} }, modelos, turno),
    prepararMensagem: (evento: string, variaveis: Readonly<Record<string, string>>) =>
      prepararMensagemSistema(conteudo, evento, variaveis),
  };
}
