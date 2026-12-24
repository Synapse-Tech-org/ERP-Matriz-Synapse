import { Pool } from "pg";
import type { PgBoss } from "pg-boss";
import { HttpJson, textoObrigatorio } from "../../followup/http.js";
import type { ConfiguracaoProvedor } from "../../followup/provedores/contratos.js";
import { criarProvedorFollowup } from "../../followup/provedores.js";
import { DistribuicaoCrm } from "../crm/distribuicao.js";
import { CpfDoLeadCrm } from "../crm/cpf-do-lead.js";
import { conectarDarwin } from "../femina/agenda-darwin.js";
import { canalDeConversa } from "../envio-texto.js";
import { canalLista } from "../envio-lista.js";
import type { PublicoConversa } from "../publico.js";
import { DadosChatbot } from "./configuracao.js";
import { CrmChatbot } from "./crm.js";
import { EstadoPostgresChatbot } from "./estado.js";
import { JornadaChatbot } from "./jornada.js";
import { RotinasAgenda } from "./rotinas-agenda.js";
import type { carregarRestricaoNumeros } from "../../compartilhado/restricao-numeros.js";

export async function montarChatbot(env: NodeJS.ProcessEnv, banco:Pool, canal:ConfiguracaoProvedor,
  restricao:ReturnType<typeof carregarRestricaoNumeros>, numeros:PublicoConversa, avisar:(codigo:string)=>void) {
  const base=(env.AUTOMACAO_CRM_URL || "http://synapse-backend-internal:8080").replace(/\/$/,"");
  const token=textoObrigatorio(env.SYNAPSE_TOKEN_INTERNO);
  const crmDb=new Pool({host:env.POSTGRES_HOST || "postgres",port:Number(env.POSTGRES_PORT || 5432),
    database:textoObrigatorio(env.POSTGRES_DB),user:textoObrigatorio(env.POSTGRES_USER),
    password:textoObrigatorio(env.POSTGRES_PASSWORD),max:2,statement_timeout:5000,connectionTimeoutMillis:5000});
  crmDb.on("error",()=>avisar("CHATBOT_BANCO_CRM_INDISPONIVEL"));
  try {
    const dados=new DadosChatbot(crmDb);
    const config=await dados.catalogo();
    const agenda=config.agenda==="darwin" ? conectarDarwin(env,config.fuso) : undefined;
    if (config.agenda && !agenda) throw new Error("CHATBOT_PROVEDOR_AGENDA_DESCONHECIDO");
    const http=new HttpJson(10000);
    const crm=new CrmChatbot(base,token,{texto:canalDeConversa(canal,http,restricao),
      listas:canalLista(canal,http,numeros),botoes:criarProvedorFollowup(canal,http,restricao,3)});
    const estado=new EstadoPostgresChatbot(banco);
    const distribuicao=new DistribuicaoCrm(http,base,token);
    const jornada=new JornadaChatbot(dados,estado,crm,new CpfDoLeadCrm(base,token,http),agenda,
      ()=>distribuicao.listarParametros());
    const rotinas=agenda && new RotinasAgenda(agenda,dados,estado,crm,numeros,avisar);
    return {jornada,estado, fechar:()=>crmDb.end(), async agendar(boss:PgBoss) {
      if (!rotinas) return;
      const tarefas = [
        {fila:"chatbot-agenda-lembrete-72h",cron:"* * * * *",executar:()=>rotinas.lembretes(72)},
        {fila:"chatbot-agenda-lembrete-24h",cron:"*/7 * * * *",executar:()=>rotinas.lembretes(24)},
        {fila:"chatbot-agenda-reconciliar",cron:"0 * * * *",executar:()=>rotinas.reconciliar()},
      ];
      for (const {fila,cron,executar} of tarefas) {
        await boss.createQueue(fila,{policy:"singleton",expireInSeconds:450,retryLimit:0});
        await boss.work(fila,{localConcurrency:1},async ()=>executar());
        await boss.schedule(fila,cron);
      }
    }};
  } catch (e) { await crmDb.end(); throw e; }
}
