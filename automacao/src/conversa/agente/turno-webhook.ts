import { createHash } from "node:crypto";
import { setTimeout as esperar } from "node:timers/promises";
import { FalhaIntegracao, objeto, textoObrigatorio, type TransporteJson } from "../../followup/http.js";
import type { CanalTexto } from "../envio-texto.js";
import type { MensagemRecebida } from "../entrada.js";
import type { MemoriaAgente } from "./memoria.js";
import { criarAtendimentoCrm } from "./atendimento-crm.js";
import type { ConfiguracaoModelo } from "./modelo.js";
import { TransferenciaCrm } from "../crm/atendimento.js";
import { DistribuicaoCrm } from "../crm/distribuicao.js";
import type { CanalLista, ListaConversa } from "../envio-lista.js";
import { opcoesTransferencia, prefixoOpcaoSetor, type Atendente } from "./opcoes-transferencia.js";
import { exigirRodizioRestritoAoSetor, opcoesTriagemSetor, triagemPorSetorHabilitada } from "./triagem-setor.js";
import type { EquipeCrm } from "../crm/equipe.js";
import type { PedidoMensagem } from "../../followup/contratos.js";
import { decidirExpediente } from "./expediente-transferencia.js";
import { lerDistribuicaoForaExpediente, type DistribuicaoForaExpediente } from "./distribuicao-fora-expediente.js";
import { saudacaoInicial } from "./saudacao.js";
import { diagnosticarHttp, diagnosticoEnvioConversa } from "../diagnostico-http.js";
import type { RegistrarDecisaoConversa } from "../decisoes.js";
import type { DiagnosticoTurno } from "../diagnostico-turno.js";
import type { PendenciasAtendente } from "./pendencia-atendente.js";
import { listaAtendentes, prepararListaSaida, PREFIXO_ESCOLHA_SAIDA } from "./lista-saida.js";
import { identificarComando } from "./comandos.js";
import type { RespostasFollowupPostgres } from "./resposta-followup.js";
import type { FluxoAvaliacao } from "./fluxo-avaliacao.js";
import type { CardChatbotCrm } from "../crm/informacoes-chatbot.js";
import type { InformacoesChatbotPendentes } from "./informacoes-chatbot-pendentes.js";

type DepsAgente = Parameters<typeof criarAtendimentoCrm>[2];
interface Recursos {
  handoffCrm?: boolean;
  cardChatbot?: { habilitado(): Promise<boolean>; crm: Pick<CardChatbotCrm,"registrar">;
    pendentes: Pick<InformacoesChatbotPendentes,"guardar"|"retirar"|"limpar"> };
  http: TransporteJson;
  agente: DepsAgente;
  memoria: Pick<MemoriaAgente, "historico" | "registrarTurno" | "resetar">;
  modelos: Pick<ConfiguracaoModelo, "modeloRouter" | "modeloInstitucional" | "modeloTriagem">;
  listas?: CanalLista;
  catalogoEquipe?: Pick<EquipeCrm,"listarSetores"|"listarDestinosNominais">;
  enviarBotoes?: (pedido: PedidoMensagem) => Promise<string>;
  pendencias?: PendenciasAtendente;
  respostasFollowup?: Pick<RespostasFollowupPostgres,"identificar"|"recusar">;
  avaliacao?: Pick<FluxoAvaliacao,"responder">;
  suprimirAvaliacao?: (atendimento: string) => Promise<void>;
  agora?: () => Date;
  buffer?: { adicionar(atendimento:string,m:MensagemRecebida):Promise<void>;
    cancelar(atendimento:string,m:MensagemRecebida):Promise<void> };
}

// Mesmo contrato de IdentidadeDeMensagemDoCanal.chaveInterna() do CRM.
// O WAMID da Meta ja e a chave de busca; nos outros canais o ID so vale na instancia.
export function idEntradaCrm(m: MensagemRecebida): string {
  if (m.provedor === "meta") return m.mensagemId;
  if (m.provedor !== "z-api" && m.provedor !== "evolution") throw new Error("CANAL_DESCONHECIDO");
  const chave = [m.provedor, m.instancia, "WHATSAPP", m.mensagemId].join("\0");
  return "canal:" + createHash("sha256").update(chave).digest("hex");
}

export function criarTurnoWebhook(env: NodeJS.ProcessEnv, recursos: Recursos) {
  const { http, agente, memoria, modelos } = recursos;
  const base = (env.AUTOMACAO_CRM_URL || "http://synapse-backend-internal:8080").replace(/\/$/, "");
  const headers = { "X-Synapse-Token": textoObrigatorio(env.SYNAPSE_TOKEN_INTERNO) };
  const transferencias = new TransferenciaCrm(base, headers["X-Synapse-Token"], http);
  const distribuicao = new DistribuicaoCrm(http,base,headers["X-Synapse-Token"]);
  return async (id: string, m: MensagemRecebida, registrar?: RegistrarDecisaoConversa,
    lote?:{vigente(atendimento:string):Promise<boolean>; prepararTexto():Promise<string>},
    diagnostico?: DiagnosticoTurno) => {
    let entrada = m.conteudo;
    if (entrada.tipo === "midia" && (!recursos.buffer || entrada.formato==="video")) return "CONTEUDO_NAO_SUPORTADO";
    const parametros = entrada.tipo==="texto" || lote ? await distribuicao.listarParametros() : undefined;
    const escolherPorSetor = triagemPorSetorHabilitada(parametros ?? []);
    const comando = !lote && entrada.tipo==="texto" ? identificarComando(entrada.texto,parametros ?? []) : undefined;
    if (comando?.tipo==="ignorado") return "COMANDO_FORA_DO_PILOTO";
    const sair = comando?.tipo==="sair";
    const mensagemComum = !comando || comando.tipo==="mensagem";
    // Uma avaliacao pertence ao atendimento encerrado, nao ao atendimento
    // que recebeu esta mensagem. Comandos explicitos mantem seu proprio caminho.
    if (!lote && mensagemComum && recursos.avaliacao) {
      const resultado = await recursos.avaliacao.responder(id,m,registrar);
      if (resultado) return resultado;
    }
    const rota = base + "/internal/v1/mensagens-recebidas/atendimento?idExterno=" + encodeURIComponent(idEntradaCrm(m));
    const resolver = async () => objeto(await diagnosticarHttp("CRM_BUSCA_ATENDIMENTO",()=>http.chamar(rota, headers)));
    // O repasse pode chegar antes de o CRM terminar de registrar a entrada.
    let vinculo;
    for (let tentativa = 1; ; tentativa++) {
      try { vinculo = await resolver(); break; }
      catch (e) {
        if (!(e instanceof FalhaIntegracao && e.status === 404 && tentativa < 3)) throw e;
        diagnostico?.registrar("CRM_BUSCA_RETRY", { tentativa, http:404 });
        await esperar(2000);
      }
    }
    const statusInicial = vinculo.status;
    if (entrada.tipo === "clique" && entrada.origem === "botao" && !entrada.opcaoId.startsWith(prefixoOpcaoSetor)) {
      if (!recursos.respostasFollowup) return "CONTEUDO_NAO_SUPORTADO";
      const lead = textoObrigatorio(vinculo.leadId), at = textoObrigatorio(vinculo.atendimentoId);
      const resposta = await recursos.respostasFollowup.identificar(m,lead);
      if (!resposta) return "BOTAO_SEM_CONTEXTO";
      if (resposta.escolha === "nao") {
        await recursos.respostasFollowup.recusar(lead,resposta.atendimentoId,m.telefone);
        registrar?.("FOLLOWUP_OPT_OUT_PERSISTIDO");
        // Uma resposta apos o fechamento ainda vale como opt-out, mas nao fecha a conversa nova.
        if (resposta.atendimentoId === at && vinculo.ativo === true &&
            (statusInicial === "EM_IA" || statusInicial === "EM_ATENDIMENTO")) {
          await recursos.suprimirAvaliacao?.(at);
          await transferencias.finalizar(at,lead,"followup:recusa:" + at);
        }
        return "FOLLOWUP_RECUSA_REGISTRADA";
      }
      // O sim e uma nova interacao do lead: o relogio do ciclo usa essa entrada no CRM.
      // Nao apagar opt-outs: retomada de conversa nao e consentimento para novos envios.
      entrada = { tipo:"texto", texto:entrada.rotulo };
      registrar?.("FOLLOWUP_CICLO_RETOMADO");
    }
    if (vinculo.ativo !== true || (statusInicial !== "EM_IA" && !(sair && statusInicial === "EM_ATENDIMENTO")))
      return "ATENDIMENTO_FORA_DA_IA";
    const atendimento = textoObrigatorio(vinculo.atendimentoId);
    if (!lote && mensagemComum && recursos.buffer && m.conteudo.tipo!=="clique") {
      await recursos.buffer.adicionar(atendimento,m);
      return "CONVERSA_AGUARDANDO_BUFFER";
    }
    if (comando?.tipo==="reset" || sair) await recursos.buffer?.cancelar(atendimento,m);
    const garantirLote = async () => {
      if (lote && !await lote.vigente(atendimento)) throw new Error("BUFFER_LOTE_SUPERADO");
    };
    if (lote) {
      await garantirLote();
      entrada = {tipo:"texto",texto:await lote.prepararTexto()};
    }
    if (entrada.tipo==="midia") return "CONTEUDO_NAO_SUPORTADO";
    const prefixo = base + "/internal/v1/atendimentos/" + encodeURIComponent(atendimento);
    const chave = "conversa:" + id;
    const chaveListaSaida = "conversa:sair:" + atendimento + ":lista";
    const opcoes = opcoesTransferencia(headers["X-Synapse-Token"], [m.provedor,m.instancia,m.telefone,atendimento]);
    const opcoesForaExpediente = opcoesTransferencia(headers["X-Synapse-Token"],
      [m.provedor,m.instancia,m.telefone,atendimento,"fora-expediente"]);
    let transferidoPara: { nome: string } | undefined;
    let dadosChatbot: string | undefined;
    let chaveTransferenciaConfirmada: string | undefined;
    const cardChatbot = recursos.cardChatbot;
    const limparInformacoesPendentes = () =>
      cardChatbot?.pendentes.limpar(atendimento).catch(() => registrar?.("CARD_CHATBOT_FALHA"));
    const guardarParaEscolha = async (opcoes: readonly {id: string}[]) => {
      if (!cardChatbot || !dadosChatbot) return;
      try {
        if (await cardChatbot.habilitado()) await cardChatbot.pendentes.guardar(atendimento,opcoes,dadosChatbot);
      }
      catch { registrar?.("CARD_CHATBOT_FALHA"); }
    };
    const enviar = async (telefone:string, texto:string, interativo?:ListaConversa | { botoes:PedidoMensagem["botoes"] },
      aposAceite?: () => Promise<void>) => {
      const lista = interativo && "opcoes" in interativo ? interativo : undefined;
      const botoes = interativo && "botoes" in interativo ? interativo.botoes : undefined;
      await garantirLote();
      const chaveEnvio = sair && lista ? chaveListaSaida : chave;
      // A equipe pode assumir a conversa enquanto o modelo responde.
      const atual = await resolver();
      if (atual.atendimentoId !== atendimento ||
          atual.status !== (transferidoPara ? "EM_ATENDIMENTO" : statusInicial) || atual.ativo !== true)
        throw new Error("ATENDIMENTO_MUDOU");
      const reserva = objeto(await diagnosticarHttp("CRM_RESERVA_ENVIO",
        ()=>http.chamar(prefixo + "/envios-automacao/reservas", headers, { chave:chaveEnvio })));
      if (reserva.novaReserva !== true || reserva.atendimentoId !== atendimento || reserva.chave !== chaveEnvio)
        throw new Error("RESERVA_NAO_CONCEDIDA");
      let wamid;
      await garantirLote();
      try {
        if (lista && !recursos.listas) throw new Error("CANAL_LISTA_INDISPONIVEL");
        if (botoes && !recursos.enviarBotoes) throw new Error("CANAL_BOTOES_INDISPONIVEL");
        diagnostico?.envio(texto);
        wamid = lista ? await recursos.listas!.enviar(telefone,lista)
          : botoes ? await recursos.enviarBotoes!({telefone,texto,botoes}) : await agente.canal.enviar(telefone,texto,
            diagnostico && (({ tentativas, http, duracaoMs }) => diagnostico.registrar("ENVIO_HTTP", { tentativas, http, duracaoMs })));
      }
      catch (erro) { throw diagnosticoEnvioConversa(lista ? "LISTA" : botoes ? "BOTOES" : "TEXTO", erro); }
      registrar?.("ENVIO_ACEITO_PELO_PROVEDOR");
      await aposAceite?.();
      try {
        await http.chamar(prefixo + "/mensagens-enviadas", headers, {
          wamid, tipo: lista ? "LISTA" : botoes ? "BOTOES" : "TEXTO", conteudo: texto, chaveDeEnvio: chaveEnvio,
          ...(interativo ? {opcoes:JSON.stringify(lista?.opcoes ?? botoes)} : {}),
          origemTipo: "RESPOSTA_IA", origemExecucaoId: "ia_" + id,
        });
      } catch { throw new Error("ENVIADO_REGISTRO_CRM_PENDENTE"); }
      registrar?.("REGISTRO_CONCLUIDO_NO_CRM");
      return wamid;
    };
    if (comando?.tipo==="reset") {
      // A guarda acima exige que o CRM ja tenha devolvido este atendimento a IA.
      try { await memoria.resetar(atendimento); }
      catch { throw new Error("RESET_MEMORIA_NAO_LIMPA"); }
      await limparInformacoesPendentes();
      registrar?.("RESET_MEMORIA_LIMPA");
      await enviar(m.telefone,comando.confirmacao);
      return "RESET_CONFIRMADO";
    }
    const canal: CanalTexto = { enviar:(telefone,texto) => enviar(telefone,texto) };
    const executor = criarAtendimentoCrm(env, http, { ...agente, canal });
    const variaveisContato = {nome:m.nomeContato ?? ""};
    const historico = entrada.tipo==="texto" && !sair ? await memoria.historico(atendimento,100) : [];
    if (entrada.tipo==="texto" && !sair) diagnostico?.registrar("MEMORIA_LIDA", { mensagens:historico.length });
    const agora = (recursos.agora ?? (()=>new Date()))();
    const opcoesSetor = opcoesTriagemSetor(headers["X-Synapse-Token"],[m.provedor,m.instancia,m.telefone,atendimento],agora.getTime());
    const fuso = env.TZ || "America/Sao_Paulo";
    let expediente:ReturnType<typeof decidirExpediente>|undefined;
    function usarExpediente(config: NonNullable<typeof parametros>, faq:Awaited<ReturnType<typeof executor.listarFaq>>) {
      if (expediente) return expediente;
      expediente = decidirExpediente(agora,fuso,config,faq);
      if (expediente.fonte==="CRM") registrar?.("HORARIO_FONTE_CRM");
      if (expediente.fonte==="FAQ") registrar?.("HORARIO_FONTE_FAQ");
      return expediente;
    }
    let resultadoTransferencia:string | undefined;
    let retorno:Date|null = null;
    let lembreteCriado = false;
    let politicaFora: DistribuicaoForaExpediente | null = null;
    let politicaForaInvalida = false;
    const filaAtiva = recursos.handoffCrm && parametros?.some(p =>
      p.chave==="ia.distribuicao.fila_aguardando_humano" && p.valor==="true");
    const avisoFalha = async () => {
      const aviso = await executor.prepararMensagem("TRANSFERENCIA_INDISPONIVEL",variaveisContato).catch(() => null);
      // A reserva de envio revalida a conversa: nao avisar se alguem ja assumiu.
      await enviar(m.telefone,aviso?.texto ?? "Ainda n\u00e3o consegui confirmar o encaminhamento. Posso continuar te ajudando por aqui.");
      registrar?.("TRANSFERENCIA_FALHA_COM_AVISO");
      return "TRANSFERENCIA_FALHA_COM_AVISO";
    };
    const conflitoSetor = (e:unknown) => e instanceof Error && e.message==="TRIAGEM_SETOR_CONFLITO_ATENDENTE_VINCULADO";
    const lerPoliticaFora = (config: NonNullable<typeof parametros>) => {
      try { return lerDistribuicaoForaExpediente(config); }
      catch (erro) {
        if (!(erro instanceof Error) || erro.message !== "DISTRIBUICAO_FORA_EXPEDIENTE_INVALIDA") throw erro;
        // Um JSON invalido nao deve silenciar a conversa nem iniciar rodizio global.
        politicaForaInvalida = true;
        registrar?.("DISTRIBUICAO_FORA_EXPEDIENTE_INVALIDA");
        return null;
      }
    };
    const indisponivel = async () => {
      const aviso = await executor.prepararMensagem("SEM_ATENDENTES_DISPONIVEIS", variaveisContato);
      if (aviso) await canal.enviar(m.telefone,aviso.texto);
      if (!aviso && recursos.handoffCrm) return avisoFalha();
      return aviso ? "SEM_ATENDENTE_COM_AVISO" : "SEM_ATENDENTE_SEM_AVISO_CONFIGURADO";
    };
    const escolherSetor = async () => {
      try { exigirRodizioRestritoAoSetor(parametros ?? []); }
      catch (e) {
        if (!recursos.handoffCrm || !conflitoSetor(e)) throw e;
        registrar?.("TRIAGEM_SETOR_CONFLITO_ATENDENTE_VINCULADO");
        return avisoFalha();
      }
      if (!recursos.catalogoEquipe) throw new Error("CRM_SETORES_CREDENCIAL_AUSENTE");
      const menu = opcoesSetor.montar(await recursos.catalogoEquipe.listarSetores());
      if (!menu) return indisponivel();
      const cabeEmBotoes = (menu.opcoes.length === 2 || menu.opcoes.length === 3) &&
        menu.opcoes.every(opcao => opcao.titulo.length <= 20);
      await enviar(m.telefone,menu.texto,cabeEmBotoes && recursos.enviarBotoes ? {botoes:[...menu.opcoes]} : menu);
      await guardarParaEscolha(menu.opcoes);
      return "TRIAGEM_SETORES_ENVIADOS";
    };
    const transferir = async (destino:string|null, equipe:ReadonlyArray<Atendente> = [], porLista = false,
      origem: "modelo" | "clique" | "nome" = "modelo", nomeConfirmado?: string, setorEscolhido?: string,
      informacoes?: string) => {
        dadosChatbot = informacoes;
        await garantirLote();
        // Nunca use o ID de atendimento sugerido pelo modelo. Ele vem do CRM.
        const confirmarAtendimentoComIa = async () => {
          const atual = await resolver();
          if (atual.atendimentoId !== atendimento || atual.status !== "EM_IA" || atual.ativo !== true)
            throw new Error("ATENDIMENTO_MUDOU");
        };
        await confirmarAtendimentoComIa();
        const horario = expediente ?? usarExpediente(parametros ?? await distribuicao.listarParametros(),await executor.listarFaq());
        retorno = horario.retorno;
        const politica = horario.aberto===false && origem==="modelo" && destino===null ? politicaFora : null;
        const setorId = setorEscolhido;
        const listarFallback = async (politica: DistribuicaoForaExpediente) => {
          const itens = opcoesForaExpediente.listar(equipe);
          if (!itens.length) {
            registrar?.("LISTA_SEM_ATENDENTES_ELEGIVEIS");
            await enviar(m.telefone,politica.avisoSemEquipe);
            return "FORA_EXPEDIENTE_FALLBACK_SEM_EQUIPE";
          }
          const lista = {...listaAtendentes(itens),texto:politica.avisoFallback};
          await enviar(m.telefone,lista.texto,lista);
          await guardarParaEscolha(lista.opcoes);
          registrar?.("TRANSFERENCIA_FORA_EXPEDIENTE_LISTA_FALLBACK");
          return "LISTA_ATENDENTES_ENVIADA";
        };
        if (politica) {
          if (!setorId) {
            resultadoTransferencia = await listarFallback(politica);
            return;
          }
          // O CRM prioriza o vinculado elegivel antes de distribuir no setor.
          destino = null;
          registrar?.("TRANSFERENCIA_FORA_EXPEDIENTE_POR_SETOR");
        } else if (origem==="modelo" && escolherPorSetor && horario.aberto!==false) {
          resultadoTransferencia = await escolherSetor();
          return;
        } else registrar?.(porLista ? "TRANSFERENCIA_POR_LISTA" : destino ? "TRANSFERENCIA_POR_NOME" : "TRANSFERENCIA_POR_RODIZIO");
        if (!politica && !setorEscolhido && horario.aberto===false &&
          (historico.length || politicaForaInvalida) && destino===null) {
          resultadoTransferencia = await avisarForaExpediente(horario.texto);
          return;
        }
        if (!setorId && !politica && !equipe.length && origem!=="nome" && !(filaAtiva && !porLista)) {
          if (porLista) registrar?.("LISTA_SEM_ATENDENTES_ELEGIVEIS");
          resultadoTransferencia = await indisponivel();
          return;
        }
        if (porLista && !politica && origem!=="nome" && !equipe.some(a=>a.usuarioId===destino)) {
          if (origem==="clique") {
            resultadoTransferencia = await indisponivel();
            return;
          }
          const itens = opcoes.listar(equipe);
          if (!itens.length) {
            registrar?.("LISTA_SEM_ATENDENTES_ELEGIVEIS");
            resultadoTransferencia = await indisponivel();
            return;
          }
          if (!recursos.listas) throw new Error("CANAL_LISTA_INDISPONIVEL");
          const lista = listaAtendentes(itens);
          await enviar(m.telefone,lista.texto,lista);
          await guardarParaEscolha(lista.opcoes);
          resultadoTransferencia = "LISTA_ATENDENTES_ENVIADA";
          return;
        }
        try {
          if (setorId) exigirRodizioRestritoAoSetor(parametros ?? await distribuicao.listarParametros());
          await garantirLote();
          const chaveTransferencia = chave + ":transferencia";
          const confirmado = await transferencias.transferir(atendimento, destino, chaveTransferencia,setorId,
            recursos.handoffCrm);
          // Em rodizio, o CRM decide. Nunca use o nome sugerido pelo modelo.
          transferidoPara = { nome: confirmado.nome ?? nomeConfirmado ??
            equipe.find(a => a.usuarioId === confirmado.id)?.nome ?? "" };
          chaveTransferenciaConfirmada = chaveTransferencia;
          registrar?.("TRANSFERENCIA_CONFIRMADA_NO_CRM");
        } catch (e) {
          if (recursos.handoffCrm && conflitoSetor(e)) {
            registrar?.("TRIAGEM_SETOR_CONFLITO_ATENDENTE_VINCULADO");
            resultadoTransferencia = await avisoFalha();
            return;
          }
          if (filaAtiva && destino===null && e instanceof FalhaIntegracao && e.status===409 &&
              e.codigo==="HTTP_409_SEM_ATENDENTE_ONLINE") {
            let fila;
            const chaveFila = chave + ":fila";
            try { fila = await transferencias.aguardar(atendimento,chaveFila,setorId); }
            catch {
              resultadoTransferencia = await avisoFalha();
              return;
            }
            if (fila.resultado==="TRANSFERIDO") {
              transferidoPara = {nome:fila.nome ?? equipe.find(a=>a.usuarioId===fila.id)?.nome ?? ""};
              chaveTransferenciaConfirmada = chaveFila;
              registrar?.("TRANSFERENCIA_CONFIRMADA_NO_CRM");
              return;
            }
            registrar?.("TRANSFERENCIA_FILA_ACEITA");
            resultadoTransferencia = "TRANSFERENCIA_FILA_ACEITA";
            if (fila.primeiraVez) {
              const chaveAviso = fila.dentroDoExpediente ? "TRANSFERENCIA_AGUARDANDO_ATENDENTE" :
                "TRANSFERENCIA_AGUARDANDO_FORA_EXPEDIENTE";
              const aviso = await executor.prepararMensagem(chaveAviso,variaveisContato);
              await enviar(m.telefone,aviso?.texto ?? (fila.dentroDoExpediente
                ? "Seu atendimento entrou na fila. A equipe continua assim que algu\u00e9m estiver dispon\u00edvel."
                : "Seu atendimento entrou na fila. A equipe continua no pr\u00f3ximo hor\u00e1rio de atendimento."));
            }
            return;
          }
          // O setor pode ter sido desativado depois da consulta ao catalogo.
          if (politica && e instanceof FalhaIntegracao && e.status===422) {
            registrar?.("CRM_RECUSOU_TRANSFERENCIA_SETOR");
            resultadoTransferencia = await listarFallback(politica);
            return;
          }
          if (!(e instanceof FalhaIntegracao && e.status===409 && e.codigo.startsWith("HTTP_409_SEM_ATENDENTE_"))) {
            if (recursos.handoffCrm && (e instanceof FalhaIntegracao ||
                (e instanceof Error && e.message==="TRANSFERENCIA_NAO_CONFIRMADA"))) {
              resultadoTransferencia = await avisoFalha();
              return;
            }
            throw e;
          }
          registrar?.("CRM_RECUSOU_TRANSFERENCIA_SEM_ATENDENTE");
          resultadoTransferencia = politica ? await listarFallback(politica) : await indisponivel();
        }
    };
    const avisarForaExpediente = async (horario:string) => {
      const aviso = await executor.prepararMensagem("FORA_DO_EXPEDIENTE", {...variaveisContato,horario});
      if (aviso) await canal.enviar(m.telefone,aviso.texto);
      return aviso ? "FORA_EXPEDIENTE_COM_AVISO" : "FORA_EXPEDIENTE_SEM_AVISO_CONFIGURADO";
    };
    const confirmarAoCliente = async () => {
      if (resultadoTransferencia) return resultadoTransferencia;
      let falhaLembrete:"TRANSFERIDO_SEM_TEXTO_LEMBRETE"|"TRANSFERIDO_LEMBRETE_NAO_CONFIRMADO"|undefined;
      if (retorno) {
        const texto = env.AUTOMACAO_CONVERSA_LEMBRETE_RETORNO_TEXTO?.trim();
        if (!texto) falhaLembrete = "TRANSFERIDO_SEM_TEXTO_LEMBRETE";
        else try {
          await transferencias.lembrete(atendimento,chave+":lembrete",texto,retorno);
          lembreteCriado = true;
          registrar?.("LEMBRETE_RETORNO_CONFIRMADO_NO_CRM");
        } catch { falhaLembrete = "TRANSFERIDO_LEMBRETE_NAO_CONFIRMADO"; }
      } else if (expediente?.aberto===false) {
        registrar?.("LEMBRETE_SEM_PROXIMA_ABERTURA");
      }
      // Falha do lembrete interno nao desfaz a atribuicao nem silencia a confirmacao ao cliente.
      if (falhaLembrete) registrar?.(falhaLembrete);
      const aviso = await executor.prepararMensagem("TRANSFERENCIA_PARA_ATENDENTE", {
        ...variaveisContato, atendente: transferidoPara?.nome ?? "",
      });
      if (!aviso) {
        if (falhaLembrete) throw new Error(falhaLembrete);
        return lembreteCriado ? "TRANSFERIDO_COM_LEMBRETE" : "TRANSFERIDO_NO_CRM";
      }
      // Preserva a fase do erro sem apagar a confirmacao da transferencia.
      await canal.enviar(m.telefone, aviso.texto);
      if (falhaLembrete) throw new Error(falhaLembrete);
      return lembreteCriado ? "TRANSFERIDO_COM_LEMBRETE_E_AVISO" : "TRANSFERIDO_COM_AVISO_REGISTRADO";
    };
    const finalizarTransferencia = async () => {
      try { return await confirmarAoCliente(); }
      finally {
        if (cardChatbot && chaveTransferenciaConfirmada) {
          try {
            const opcao = entrada.tipo === "clique" && !entrada.opcaoId.startsWith(PREFIXO_ESCOLHA_SAIDA)
              ? entrada.opcaoId : undefined;
            if ((dadosChatbot || opcao) && await cardChatbot.habilitado()) {
              const conteudo = dadosChatbot ?? (opcao
                ? await cardChatbot.pendentes.retirar(atendimento,opcao) : undefined);
              if (conteudo) {
                const {resultado,http,tentativas} = await cardChatbot.crm.registrar(atendimento,chaveTransferenciaConfirmada,conteudo);
                diagnostico?.registrar("CRM_INFORMACOES_CHATBOT",{http,tentativas});
                registrar?.(resultado);
              }
            }
          } catch { registrar?.("CARD_CHATBOT_FALHA"); }
        }
      }
    };
    const pendencias = recursos.pendencias;
    const contato = () => ({leadId:textoObrigatorio(vinculo.leadId),provedor:m.provedor,instancia:m.instancia});
    if (sair) {
      if (!pendencias) throw new Error("PENDENCIAS_ATENDENTE_INDISPONIVEIS");
      const c = contato();
      const { equipe } = await distribuicao.consultar(parametros);
      const { id:pendenciaId, lista, destinos } = prepararListaSaida(equipe);
      if (!lista.opcoes.length) return indisponivel();
      const pendencia = {id:pendenciaId,atendimentoAnterior:atendimento,opcoes:destinos};
      let registroPendente = false;
      try {
        await enviar(m.telefone,lista.texto,lista,async () => {
          await pendencias.abrir(c,pendencia);
          registrar?.("SAIR_PENDENCIA_ABERTA");
        });
      } catch (erro) {
        if (!(erro instanceof Error) || erro.message !== "ENVIADO_REGISTRO_CRM_PENDENTE") throw erro;
        registroPendente = true;
      }
      // A lista foi aceita. Encerrar pelo CRM libera o lead sem editar seu historico.
      await recursos.suprimirAvaliacao?.(atendimento);
      try { await transferencias.finalizar(atendimento,c.leadId,chaveListaSaida+":finalizar"); }
      catch { throw new Error("SAIR_FINALIZACAO_NAO_CONFIRMADA"); }
      registrar?.("SAIR_ATENDIMENTO_FINALIZADO");
      try { await pendencias.limparCiclo(atendimento); }
      catch { throw new Error("SAIR_LIMPEZA_PENDENTE"); }
      await limparInformacoesPendentes();
      if (registroPendente) throw new Error("ENVIADO_REGISTRO_CRM_PENDENTE");
      return "SAIR_AGUARDANDO_ESCOLHA_ATENDENTE";
    }
    if (entrada.tipo==="clique" && entrada.opcaoId.startsWith(prefixoOpcaoSetor)) {
      const setor = opcoesSetor.resolver(entrada.opcaoId);
      if (!setor) return "TRIAGEM_SETOR_OPCAO_INVALIDA_OU_EXPIRADA";
      const config = await distribuicao.listarParametros();
      if (!triagemPorSetorHabilitada(config)) return "TRIAGEM_SETOR_DESLIGADA";
      try { exigirRodizioRestritoAoSetor(config); }
      catch (e) {
        if (!recursos.handoffCrm || !conflitoSetor(e)) throw e;
        registrar?.("TRIAGEM_SETOR_CONFLITO_ATENDENTE_VINCULADO");
        return avisoFalha();
      }
      if (!recursos.catalogoEquipe) throw new Error("CRM_SETORES_CREDENCIAL_AUSENTE");
      if (!(await recursos.catalogoEquipe.listarSetores()).some(s => s.id===setor)) return "TRIAGEM_SETOR_INDISPONIVEL";
      const horario = usarExpediente(config,await executor.listarFaq());
      if (horario.aberto===false && !lerPoliticaFora(config))
        return avisarForaExpediente(horario.texto);
      const {equipe} = await distribuicao.consultar(config);
      registrar?.("TRIAGEM_SETOR_ESCOLHIDO");
      await transferir(null,equipe,false,"clique",undefined,setor);
      return finalizarTransferencia();
    }
    if (entrada.tipo === "clique" && entrada.opcaoId.startsWith(PREFIXO_ESCOLHA_SAIDA)) {
      if (!pendencias) throw new Error("PENDENCIAS_ATENDENTE_INDISPONIVEIS");
      const pendencia = await pendencias.aberta(contato());
      if (!pendencia || !Object.hasOwn(pendencia.opcoes,entrada.opcaoId)) return "SAIR_ESCOLHA_SEM_PENDENCIA";
      if (pendencia.atendimentoAnterior === atendimento) return "SAIR_AGUARDANDO_NOVO_ATENDIMENTO";
      const destino = pendencia.opcoes[entrada.opcaoId]!;
      const { equipe } = await distribuicao.consultar();
      if (!equipe.some(a => a.usuarioId === destino)) return indisponivel();
      if (!await pendencias.reivindicar(pendencia.id)) return "SAIR_ESCOLHA_JA_EM_PROCESSAMENTO";
      // A reserva e fechada so depois de uma mudanca confirmada no CRM.
      await transferir(destino,equipe,false,"clique");
      await pendencias.resolver(pendencia.id,Boolean(transferidoPara));
      if (transferidoPara) registrar?.("SAIR_PENDENCIA_CONCLUIDA");
      return finalizarTransferencia();
    }
    if (entrada.tipo==="clique") {
      registrar?.("CLIQUE_LISTA_ATENDENTES");
      const destinoFallback = opcoesForaExpediente.resolver(entrada.opcaoId);
      const destino = destinoFallback ?? opcoes.resolver(entrada.opcaoId);
      if (!destino) return "OPCAO_ATENDENTE_INVALIDA_OU_EXPIRADA";
      const config = await distribuicao.listarParametros();
      const {equipe,porLista} = await distribuicao.consultar(config);
      if (destinoFallback ? !lerPoliticaFora(config) : !porLista)
        return "MODO_LISTA_DESLIGADO";
      if (!equipe.some(a=>a.usuarioId===destino)) return indisponivel();
      await transferir(destino,equipe,true,"clique");
      return finalizarTransferencia();
    }
    const resposta = await executor.responder(modelos, {
      telefone: m.telefone, mensagem: entrada.texto, historico,
      transferir: async (destino,equipe,porLista,escolhido,informacoes) => {
        if (escolhido) registrar?.("TRANSFERENCIA_DESTINO_EXPLICITO_VALIDADO_NO_CRM");
        await transferir(destino,equipe,porLista,escolhido ? "nome" : "modelo",escolhido?.nome,undefined,informacoes);
      },
      listarDestinosNominais: async () => expediente?.aberto===false
        ? recursos.catalogoEquipe?.listarDestinosNominais() : undefined,
      roteamentoSetor: {
        listar: async () => {
          if (!politicaFora) return [];
          try { exigirRodizioRestritoAoSetor(parametros ?? []); }
          catch (erro) {
            if (!(erro instanceof Error) || erro.message!=="TRIAGEM_SETOR_CONFLITO_ATENDENTE_VINCULADO") throw erro;
            registrar?.("TRIAGEM_SETOR_CONFLITO_ATENDENTE_VINCULADO");
            return [];
          }
          const setores = await recursos.catalogoEquipe?.listarSetores().catch(() => undefined);
          if (setores) return setores;
          registrar?.("TRANSFERENCIA_FORA_EXPEDIENTE_CATALOGO_INDISPONIVEL");
          return [];
        },
        transferir: (setor, equipe, informacoes) => transferir(null,equipe,false,"modelo",undefined,setor,informacoes),
      },
      ...(registrar ? { registrar } : {}),
      ...(diagnostico ? { diagnostico } : {}),
      // Esta entrada e uma nova fala do cliente, interrompendo a sequencia da IA.
      primeiraMensagem: historico.length === 0, respostasSeguidas: 0,
      contexto: { data_hora_atual: agora.toISOString(), atendente_escolhido: null,
        saudacao_inicial: (historico.length===0 ? saudacaoInicial(agora,fuso,parametros ?? []) : undefined) ?? "" },
      prepararContexto: (faq,disponiveis) => {
        const horario = usarExpediente(parametros ?? [],faq);
        politicaFora = horario.aberto===false
          ? lerPoliticaFora(parametros ?? [])
          : null;
        const instrucao = escolherPorSetor && horario.aberto!==false
          ? "Para atendimento humano sem nome especifico, chame a ferramenta com atendenteId null. O sistema mostrara as opcoes de setor."
          : politicaFora
          ? "Expediente fechado. Para atendimento humano, use as ferramentas de transferencia. Quando nao houver um destino claro, use atendenteId null para oferecer alternativas."
          : horario.aberto===false && historico.length
          ? "Expediente fechado e conversa com historico. Nao prometa transferencia generica. Se o cliente pedir um atendente por nome, acione a ferramenta; o sistema valida a escolha."
          : disponiveis===0 ? "Nao ha atendentes disponiveis. Nao prometa transferencia imediata."
          : "";
        return {faq_horario:horario.texto || null,instrucao_operacional_transferencia:instrucao};
      },
    }, parametros);
    if ("transferencia" in resposta && resposta.transferencia) return finalizarTransferencia();
    if ("motivo" in resposta && resposta.motivo) return resposta.motivo;
    if (!("texto" in resposta)) throw new Error("RESPOSTA_AUSENTE");
    try { await memoria.registrarTurno(atendimento, entrada.texto, resposta.texto); }
    catch { throw new Error("ENVIADO_MEMORIA_PENDENTE"); }
    diagnostico?.registrar("MEMORIA_GRAVADA", { mensagens:2 });
    return "ENVIADO_E_REGISTRADO";
  };
}
