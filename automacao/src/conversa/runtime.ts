import { createHash, randomUUID } from "node:crypto";
import { Pool } from "pg";
import { PgBoss } from "pg-boss";
import { carregarCanal } from "../followup/configuracao.js";
import { HttpJson, textoObrigatorio } from "../followup/http.js";
import type { ConfiguracaoBanco } from "../operacao/configuracao.js";
import { criarAdaptadorEntrada } from "./adaptador.js";
import { canalDeConversa } from "./envio-texto.js";
import { canalLista } from "./envio-lista.js";
import { criarIndicadorDigitando } from "./indicador-digitando.js";
import { MemoriaAgente } from "./agente/memoria.js";
import { modeloOpenAI } from "./agente/openai.js";
import { criarTurnoWebhook } from "./agente/turno-webhook.js";
import { chavesPrompt, lerPrompts, type Parametro } from "./agente/prompts.js";
import type { MensagemRecebida } from "./entrada.js";
import type { EntradaConversa } from "./webhook.js";
import { diagnosticoHttpConversa } from "./diagnostico-http.js";
import type { DecisaoConversa } from "./decisoes.js";
import { DiagnosticoTurno, normalizarFala, repeticoes } from "./diagnostico-turno.js";
import { PendenciasAtendentePostgres } from "./agente/pendencia-atendente.js";
import type { Descartes } from "./descartes.js";
import { RespostasFollowupPostgres } from "./agente/resposta-followup.js";
import { PendenciasAvaliacaoPostgres } from "./agente/pendencia-avaliacao.js";
import { FluxoAvaliacao, type FinalizacaoAvaliavel } from "./agente/fluxo-avaliacao.js";
import { criarProvedorFollowup } from "../followup/provedores.js";
import { conectarBuffer } from "./buffer-redis.js";
import { agruparMensagens } from "./agrupar-mensagens.js";
import { criarDownloadMidia } from "./midia/download.js";
import { criarProcessadorMidia } from "./midia/processar.js";
import { criarCatalogoEquipe } from "./crm/equipe.js";
import { carregarPublicoConversa, numeroNoPublico } from "./publico.js";
import { CardChatbotCrm, causaInformacoesChatbot } from "./crm/informacoes-chatbot.js";
import { CpfDoLeadCrm } from "./crm/cpf-do-lead.js";
import { InformacoesChatbotPendentes } from "./agente/informacoes-chatbot-pendentes.js";
import { resumoTransferenciaHabilitado } from "./agente/configuracao-resumo-transferencia.js";
import { lerModoConversa } from "./modo.js";
import { montarChatbot } from "./chatbot/composicao.js";
import { ehCliqueChatbot } from "./chatbot/jornada.js";

const fila = "conversa-agente-texto";
const filaAvaliacao = "conversa-avaliacao-finalizada";

// Publicar apenas codigos conhecidos: erros de banco/HTTP podem conter dados do lead.
export function codigoSeguro(e: unknown) {
  const msg = e instanceof Error ? e.message : "";
  if (msg.startsWith("MENSAGEM_SISTEMA_VARIAVEL_AUSENTE:")) return "MENSAGEM_SISTEMA_VARIAVEL_AUSENTE";
  return diagnosticoHttpConversa(msg) || /^(?:HTTP_[0-9]{3}(?:_[A-Z_]+)?|PROMPT_NAO_CONFIGURADO:conversa\.ia\.prompt\.[a-z_]+|[A-Z][A-Z_]{2,80})$/.test(msg)
    ? msg : "FALHA_TURNO_CONVERSA";
}

export async function iniciarConversa(env: NodeJS.ProcessEnv, banco: ConfiguracaoBanco,
  prompts: { listarPrompts(): Promise<Parametro[]> }, avisar: (codigo: string) => void,
  perfil: {diagnostico?:boolean; midiaPublica?:boolean; handoffCrm?:boolean; contextoCrmNoPrompt?:boolean;
    cardChatbot?:boolean} = {}) {
  const { restricao: publico, numeros } = carregarPublicoConversa(env);
  const modo = lerModoConversa(env.AUTOMACAO_CONVERSA_MODO);
  if (!modo) throw new Error("MODO_CONVERSA_NAO_CONFIGURADO");
  const agenteAtivo = modo==="AGENTE_IA";
  const token = textoObrigatorio(env.AUTOMACAO_WEBHOOK_REPASSE_TOKEN);
  textoObrigatorio(env.SYNAPSE_TOKEN_INTERNO);
  // Defaults do EV-01: o router classifica, os outros dois respondem.
  const modeloAtendimento = env.AUTOMACAO_CONVERSA_MODELO_ATENDIMENTO?.trim() || "gpt-6-luna";
  const modelos = { modeloRouter: env.AUTOMACAO_CONVERSA_MODELO_ROUTER?.trim() || "gpt-5.6-terra",
    modeloInstitucional: modeloAtendimento, modeloTriagem: modeloAtendimento };
  const canal = carregarCanal(env);
  const janelaBuffer = Number(env.AUTOMACAO_CONVERSA_BUFFER_SEGUNDOS?.trim() || 10);
  if (agenteAtivo && (!Number.isInteger(janelaBuffer) || janelaBuffer<1 || janelaBuffer>30))
    throw new Error("BUFFER_JANELA_INVALIDA");
  const http = new HttpJson(10000);
  const catalogoEquipe = agenteAtivo ? criarCatalogoEquipe(env,new HttpJson(10000)) : undefined;
  const canalTexto = canalDeConversa(canal,http,publico);
  const agente = agenteAtivo ? {prompts,modelo:modeloOpenAI(env,undefined,perfil.contextoCrmNoPrompt,perfil.cardChatbot),
    canal:canalTexto} : undefined;
  if (agenteAtivo) lerPrompts(await prompts.listarPrompts());
  const pool = new Pool({ ...banco, max: 2, connectionTimeoutMillis: 5000, statement_timeout: 15000 });
  pool.on("error", () => avisar("BANCO_CONVERSA_INDISPONIVEL"));
  const boss = new PgBoss({ schema: "automacao_fila", db: { executeSql: (sql, args) => pool.query(sql, args) } });
  boss.on("error", () => avisar("FILA_CONVERSA_INDISPONIVEL"));
  const chatbot = !agenteAtivo ? await montarChatbot(env,pool,canal,publico,numeros,avisar)
    .catch(async e=>{ await pool.end(); throw e; }) : undefined;
  const buffer = agenteAtivo ? await conectarBuffer(env.AUTOMACAO_REDIS_URL || "redis://redis:6379",
    JSON.stringify([env.SYNAPSE_TENANT_CODIGO,env.AUTOMACAO_CRM_URL,banco.database,banco.user]),janelaBuffer,
    () => avisar("BUFFER_REDIS_INDISPONIVEL")).catch(async e => { await pool.end(); throw e; }) : undefined;
  const hostsZApi = new Set((env.AUTOMACAO_CONVERSA_MIDIA_HOSTS_ZAPI ?? "").split(",").map(h=>h.trim().toLowerCase()).filter(Boolean));
  const processarMidia = agenteAtivo ? criarProcessadorMidia(criarDownloadMidia(canal,hostsZApi,fetch,perfil.midiaPublica),env,
    undefined,undefined,async () => (await prompts.listarPrompts()).find(p=>p.chave===chavesPrompt.imagem)?.valor) : undefined;
  const instancia = canal.tipo === "meta" ? canal.numero : canal.instancia;
  const pendenciasAvaliacao = new PendenciasAvaliacaoPostgres(pool);
  const baseCrm = (env.AUTOMACAO_CRM_URL || "http://synapse-backend-internal:8080").replace(/\/$/,"");
  const tokenCrm = textoObrigatorio(env.SYNAPSE_TOKEN_INTERNO);
  const cardChatbot = perfil.cardChatbot ? {
    habilitado:async () => resumoTransferenciaHabilitado(await prompts.listarPrompts()),
    crm:new CardChatbotCrm(baseCrm,tokenCrm,new HttpJson(1500,fetch,causaInformacoesChatbot)),
    ficha:new CpfDoLeadCrm(baseCrm,tokenCrm,new HttpJson(1500)),
    pendentes:new InformacoesChatbotPendentes(pool),
  } : undefined;
  const avaliacao = new FluxoAvaliacao({
    base:baseCrm,token:tokenCrm,http,pendencias:pendenciasAvaliacao,
    canal:{provedor:canal.tipo,instancia,texto:canalTexto,botoes:criarProvedorFollowup(canal,http,publico,3)},
    publico:numeros,agora:() => new Date(),
  });
  const tokenAvaliacao = env.AUTOMACAO_AVALIACAO_TOKEN;
  const headerAvaliacao = env.AUTOMACAO_AVALIACAO_AUTH_HEADER?.trim().toLowerCase();
  const indicarDigitando = criarIndicadorDigitando(canal,new HttpJson(canal.tipo==="evolution" ? 5000 : 1500));
  const processar:ReturnType<typeof criarTurnoWebhook> = agente && buffer && processarMidia
    ? criarTurnoWebhook(env, { agente, modelos, http, memoria: new MemoriaAgente(pool),
    ...(indicarDigitando ? {indicarDigitando} : {}),
    ...(perfil.handoffCrm ? {handoffCrm:true} : {}),
    ...(cardChatbot ? {cardChatbot} : {}),
    pendencias:new PendenciasAtendentePostgres(pool),
    respostasFollowup:new RespostasFollowupPostgres(pool),
    avaliacao,buffer,processarMidia,suprimirAvaliacao:atendimento => pendenciasAvaliacao.suprimir(atendimento),
    listas:canalLista(canal,new HttpJson(10000),numeros),
    ...(catalogoEquipe ? {catalogoEquipe, enviarBotoes:async pedido => {
      const quantidade = pedido.botoes.length;
      if (quantidade!==2 && quantidade!==3) throw new Error("TRIAGEM_BOTOES_INVALIDOS");
      const provedor = criarProvedorFollowup(canal,http,publico,quantidade);
      provedor.validar(pedido);
      return provedor.enviar(pedido);
    }} : {}) })
    : async (id,m,registrar) => {
      const comando = m.conteudo.tipo==="texto" && m.conteudo.texto.trimStart().startsWith("#");
      return (!comando ? await avaliacao.responder(id,m,registrar) : null) ?? chatbot!.jornada.executar(id,m);
    };
  async function registrarDescartes(descartes: Descartes, diagnostico?: DiagnosticoTurno) {
    // Um registro por repasse, sem guardar telefone, texto ou identidade da mensagem.
    await pool.query(`INSERT INTO automacao_infra.followup_rodada
      (id,fluxo,status,finalizado_em,resultados)
      VALUES ($1,'conversa-agente','discarded',now(),$2)`,
      [randomUUID(), JSON.stringify({ descartes, ...(diagnostico ? { diagnosticoTurno:diagnostico.eventos() } : {}) })]);
  }
  let limpeza: NodeJS.Timeout | undefined;
  let relogioBuffer: NodeJS.Timeout | undefined;
  let giroBuffer: Promise<void> | undefined;
  async function fechar() {
    if (limpeza) clearInterval(limpeza);
    if (relogioBuffer) clearInterval(relogioBuffer);
    try {
      await boss.stop({ graceful: true, timeout: 85000 });
      await giroBuffer;
    }
    finally { buffer?.fechar(); try { await chatbot?.fechar(); } finally { await pool.end(); } }
  }
  async function executar(id:string, trabalho:(registrar:(d:DecisaoConversa) => void, diagnostico?:DiagnosticoTurno) => Promise<string>,
    filaMeta?:{ retryCount:number; retryLimit:number }) {
    const diagnostico = perfil.diagnostico ? new DiagnosticoTurno() : undefined;
    if (filaMeta) diagnostico?.registrar("FILA", filaMeta);
    // A chave primaria do painel continua protegendo depois da limpeza dos jobs.
    const nova = await pool.query("INSERT INTO automacao_infra.followup_rodada(id,fluxo) VALUES($1,'conversa-agente') ON CONFLICT DO NOTHING RETURNING id", [id]);
    if (!nova.rowCount) {
      diagnostico?.registrar("REEXECUCAO_BLOQUEADA", {});
      try { await registrarDescartes({ DUPLICADO:1 },diagnostico); }
      catch { avisar("DESCARTE_DUPLICADO_NAO_PERSISTIDO"); }
      return;
    }
    let status = "success", motivo: string;
    const decisoes: DecisaoConversa[] = [];
    try { motivo = await trabalho(decisao => decisoes.push(decisao),diagnostico); }
    catch (e) { motivo = codigoSeguro(e); status = "error"; }
    const diagnosticoTurno = diagnostico?.eventos();
    // O trace registra contagens e IDs tecnicos, nao o conteudo do turno.
    await pool.query("UPDATE automacao_infra.followup_rodada SET finalizado_em=now(),status=$2,motivo=$3,resultados=$4 WHERE id=$1",
      [id,status,motivo,JSON.stringify({decisoes,...(diagnosticoTurno?.length ? {diagnosticoTurno} : {})})]);
    if (status === "error") throw new Error(motivo);
  }
  async function processarLote() {
    if (!buffer || !processarMidia) return;
    const lote = await buffer.retirar();
    if (!lote) return;
    try {
      await executar(lote.id,async (registrar,diagnostico) => {
        const ancora = lote.itens.at(-1);
        if (!ancora) return "BUFFER_VAZIO";
        if (!numeroNoPublico(numeros,ancora.telefone) || ancora.provedor!==canal.tipo || ancora.instancia!==instancia)
          return "FORA_DO_PUBLICO";
        if (diagnostico) diagnostico.registrar("LOTE", {
          itens:lote.itens.length, idsRepetidos:repeticoes(lote.itens.map(m => m.mensagemId)),
          textosRepetidos:repeticoes(lote.itens.flatMap(m => m.conteudo.tipo==="texto"
            ? [normalizarFala(m.conteudo.texto)] : [])),
        });
        return processar(lote.id,ancora,registrar,{
          vigente:atendimento => buffer.vigente(lote,atendimento,ancora),
          prepararTexto:async () => {
            const agrupada = await agruparMensagens(lote.itens,m=>processarMidia(m,diagnostico),registrar);
            if (agrupada.conteudo.tipo!=="texto") throw new Error("BUFFER_SEM_CONTEUDO");
            return agrupada.conteudo.texto;
          },
        },diagnostico);
      });
    } catch { /* executar ja registra o erro no painel. */ }
    finally { await buffer.concluir(lote); }
  }
  try {
    await pendenciasAvaliacao.expirar();
    await boss.start();
    await boss.createQueue(fila, { retryLimit: 0, expireInSeconds: 180, retentionSeconds: 600, deleteAfterSeconds: 3600 });
    // O texto seguinte do mesmo contato nao passa na frente do preparo de midia.
    const opcoesWorker = { localConcurrency:1, groupConcurrency:1, includeMetadata:true } as const;
    await boss.work<MensagemRecebida, void, typeof opcoesWorker>(fila, opcoesWorker, async jobs => {
      for (const { id, data, retryCount, retryLimit } of jobs) await executar(id, (registrar,diagnostico) =>
        numeroNoPublico(numeros,data.telefone) && data.provedor === canal.tipo && data.instancia === instancia
          ? processar(id,data,registrar,undefined,diagnostico) : Promise.resolve("FORA_DO_PUBLICO"), { retryCount, retryLimit });
    });
    await chatbot?.agendar(boss);
    if (tokenAvaliacao?.trim() && headerAvaliacao && /^[a-z0-9-]+$/.test(headerAvaliacao)) {
      await boss.createQueue(filaAvaliacao, {retryLimit:0,expireInSeconds:180,retentionSeconds:600,deleteAfterSeconds:3600});
      await boss.work<FinalizacaoAvaliavel>(filaAvaliacao,{localConcurrency:1},async jobs => {
        for (const {id,data} of jobs) await executar(id, async registrar => {
          // Limpa apenas o ciclo finalizado, independentemente do envio da avaliacao.
          await buffer?.cancelar(data.atendimentoId,{provedor:canal.tipo,instancia})
            .catch(()=>registrar("BUFFER_CANCELAMENTO_PENDENTE"));
          return avaliacao.convidar(data,registrar);
        });
      });
    }
    limpeza = setInterval(() => {
      void pendenciasAvaliacao.expirar().catch(() => avisar("AVALIACAO_LIMPEZA_PENDENTE"));
      void cardChatbot?.pendentes.expirar().catch(() => avisar("CARD_CHATBOT_LIMPEZA_PENDENTE"));
      void chatbot?.estado.expirar().catch(() => avisar("CHATBOT_LIMPEZA_PENDENTE"));
    },60_000);
    limpeza.unref();
    if (buffer) relogioBuffer = setInterval(() => {
      if (!giroBuffer) giroBuffer = processarLote().catch(() => avisar("BUFFER_NAO_PROCESSADO"))
        .finally(() => { giroBuffer = undefined; });
    },500);
    relogioBuffer?.unref();
    const entrada: EntradaConversa = { token, numeros, adaptador: criarAdaptadorEntrada(canal), registrarDescartes,aceitaMidia:agenteAtivo,
      ...(chatbot ? {aceitaClique:ehCliqueChatbot} : {}),
      async enfileirar(id, mensagem) {
        // O historico tambem reconhece duplicatas depois que o job original sai da fila.
        const anterior = await pool.query("SELECT 1 FROM automacao_infra.followup_rodada WHERE id=$1", [id]);
        const grupo = createHash("sha256").update(JSON.stringify([mensagem.provedor,mensagem.instancia,mensagem.telefone])).digest("hex");
        return !anterior.rowCount && (await boss.send(fila, mensagem, { id,group:{id:grupo} })) !== null;
      } };
    if (tokenAvaliacao?.trim() && headerAvaliacao && /^[a-z0-9-]+$/.test(headerAvaliacao)) {
      entrada.avaliacao = { token:tokenAvaliacao,header:headerAvaliacao,async enfileirar(evento) {
        const anterior = await pool.query("SELECT 1 FROM automacao_infra.followup_rodada WHERE id=$1",[evento.eventoId]);
        if (!anterior.rowCount) await boss.send(filaAvaliacao,evento,{id:evento.eventoId});
      } };
    }
    return { entrada, fechar };
  } catch (e) { await fechar(); throw e; }
}
