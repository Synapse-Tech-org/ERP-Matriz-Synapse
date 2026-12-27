import { createHash } from "node:crypto";
import { setTimeout as esperar } from "node:timers/promises";
import { FalhaIntegracao, objeto, textoObrigatorio, type TransporteJson } from "../../followup/http.js";
import type { CanalTexto } from "../envio-texto.js";
import type { MensagemRecebida } from "../entrada.js";
import { LIMITE_LEITURA_MEMORIA, type MemoriaAgente } from "./memoria.js";
import { lerEscopoMemoria } from "./configuracao-memoria.js";
import { criarAtendimentoCrm } from "./atendimento-crm.js";
import type { ConfiguracaoModelo } from "./modelo.js";
import { TransferenciaCrm } from "../crm/atendimento.js";
import { DistribuicaoCrm } from "../crm/distribuicao.js";
import { LIMITE_TEXTO_LISTA, type CanalLista, type ListaConversa } from "../envio-lista.js";
import { opcoesTransferencia, prefixoIndisponivelEsse, prefixoIndisponivelOutro, prefixoOpcaoAjuda, prefixoOpcaoSetor, type Atendente } from "./opcoes-transferencia.js";
import { criarFluxoIndisponivel, type AtendenteListavel } from "./atendente-indisponivel.js";
import { opcoesTriagemSetor, triagemPorSetorHabilitada } from "./triagem-setor.js";
import { chaveMenuSetores, lerMenu, type ConfigMenu } from "./configuracao-menu-setores.js";
import { interpretarEscolha, textoNumerado, type EstadoMenu } from "./menu-numerado.js";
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
import { identificarComando, type ParametrosConversa } from "./comandos.js";
import type { RespostasFollowupPostgres } from "./resposta-followup.js";
import type { FluxoAvaliacao } from "./fluxo-avaliacao.js";
import type { CardChatbotCrm } from "../crm/informacoes-chatbot.js";
import type { CpfDoLeadCrm } from "../crm/cpf-do-lead.js";
import { cpfDoCard } from "./informacoes-chatbot.js";
import { prepararTextoMidia } from "../agrupar-mensagens.js";
import type { InformacoesChatbotPendentes } from "./informacoes-chatbot-pendentes.js";

type DepsAgente = Parameters<typeof criarAtendimentoCrm>[2];
interface Recursos {
  handoffCrm?: boolean;
  cardChatbot?: { habilitado(): Promise<boolean>; crm: Pick<CardChatbotCrm,"registrar">;
    ficha?: Pick<CpfDoLeadCrm,"registrar">;
    pendentes: Pick<InformacoesChatbotPendentes,"guardar"|"retirar"|"limpar"> };
  http: TransporteJson;
  agente: DepsAgente;
  memoria: Pick<MemoriaAgente, "historico" | "registrarTurno" | "resetar">;
  modelos: Pick<ConfiguracaoModelo, "modeloRouter" | "modeloInstitucional" | "modeloTriagem">;
  listas?: CanalLista;
  indicarDigitando?: (mensagem: MensagemRecebida) => Promise<void>;
  catalogoEquipe?: Pick<EquipeCrm,"listarSetores"|"listarDestinosNominais">;
  enviarBotoes?: (pedido: PedidoMensagem) => Promise<string>;
  pendencias?: PendenciasAtendente;
  respostasFollowup?: Pick<RespostasFollowupPostgres,"identificar"|"recusar">;
  avaliacao?: Pick<FluxoAvaliacao,"responder">;
  suprimirAvaliacao?: (atendimento: string) => Promise<void>;
  agora?: () => Date;
  aguardarVinculo?: (ms: number) => Promise<void>;
  buffer?: { menuNumerado?:EstadoMenu; adicionar(atendimento:string,m:MensagemRecebida):Promise<void>;
    adicionarMidia?(atendimento:string,m:MensagemRecebida,preparar:(limiteAtingido:boolean)=>Promise<string>):Promise<void>;
    cancelar(atendimento:string,m:MensagemRecebida):Promise<void> };
  processarMidia?: (m:MensagemRecebida, diagnostico?:DiagnosticoTurno) => Promise<string>;
}

// Mesmo contrato de IdentidadeDeMensagemDoCanal.chaveInterna() do CRM.
// O WAMID da Meta ja e a chave de busca; nos outros canais o ID so vale na instancia.
export function idEntradaCrm(m: MensagemRecebida): string {
  if (m.provedor === "meta") return m.mensagemId;
  if (m.provedor !== "z-api" && m.provedor !== "evolution") throw new Error("CANAL_DESCONHECIDO");
  const chave = [m.provedor, m.instancia, "WHATSAPP", m.mensagemId].join("\0");
  return "canal:" + createHash("sha256").update(chave).digest("hex");
}

const ehBotaoIndisponivel = (id: string) =>
  id.startsWith(prefixoIndisponivelOutro) || id.startsWith(prefixoIndisponivelEsse);

export function criarTurnoWebhook(env: NodeJS.ProcessEnv, recursos: Recursos) {
  const { http, agente, memoria, modelos } = recursos;
  const aguardarVinculo = recursos.aguardarVinculo ?? esperar;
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
    const distribuirPorSetor = triagemPorSetorHabilitada(parametros ?? []);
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
    // A fila do CRM pode ainda estar baixando a midia antes de gravar a mensagem.
    // So a primeira leitura de midia e alongada; o lote ja tem vinculo confirmado.
    const intervalos = !lote && entrada.tipo==="midia" ? [2000,2000,4000,4000] : [2000,2000];
    let vinculo;
    for (let tentativa = 0; ; tentativa++) {
      try { vinculo = await resolver(); break; }
      catch (e) {
        const intervalo = intervalos[tentativa];
        if (!(e instanceof FalhaIntegracao && e.status === 404 && intervalo !== undefined)) throw e;
        diagnostico?.registrar("CRM_BUSCA_RETRY", { tentativa:tentativa+1, http:404 });
        await aguardarVinculo(intervalo);
      }
    }
    const statusInicial = vinculo.status;
    const cancelarBufferFinalizado = async (v:Record<string,unknown>) => {
      if (v.ativo===false && v.status==="FINALIZADO" && typeof v.atendimentoId==="string")
        await recursos.buffer?.cancelar(v.atendimentoId,m).catch(()=>registrar?.("BUFFER_CANCELAMENTO_PENDENTE"));
    };
    if (entrada.tipo === "clique" && entrada.origem === "botao" && !entrada.opcaoId.startsWith(prefixoOpcaoSetor) &&
        !entrada.opcaoId.startsWith(prefixoOpcaoAjuda) &&
        !ehBotaoIndisponivel(entrada.opcaoId)) {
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
    if (vinculo.ativo !== true || (statusInicial !== "EM_IA" && !(sair && statusInicial === "EM_ATENDIMENTO"))) {
      await cancelarBufferFinalizado(vinculo);
      return "ATENDIMENTO_FORA_DA_IA";
    }
    const atendimento = textoObrigatorio(vinculo.atendimentoId);
    if (!lote && mensagemComum && recursos.buffer && m.conteudo.tipo!=="clique") {
      const {buffer,processarMidia} = recursos;
      if (m.conteudo.tipo==="midia" && buffer.adicionarMidia && processarMidia) {
        await buffer.adicionarMidia(atendimento,m,limiteAtingido=>prepararTextoMidia(m,async () => {
          if (limiteAtingido) throw new Error("MIDIA_LIMITE_POR_LOTE");
          return processarMidia(m,diagnostico);
        },registrar ?? (()=>{})));
      } else await buffer.adicionar(atendimento,m);
      return "CONVERSA_AGUARDANDO_BUFFER";
    }
    if (comando?.tipo==="reset" || sair) await recursos.buffer?.cancelar(atendimento,m);
    const garantirLote = async () => {
      if (lote && !await lote.vigente(atendimento)) throw new Error("BUFFER_LOTE_SUPERADO");
    };
    const prefixo = base + "/internal/v1/atendimentos/" + encodeURIComponent(atendimento);
    const chave = "conversa:" + id;
    const chaveListaSaida = "conversa:sair:" + atendimento + ":lista";
    const opcoes = opcoesTransferencia(headers["X-Synapse-Token"], [m.provedor,m.instancia,m.telefone,atendimento]);
    const opcoesForaExpediente = opcoesTransferencia(headers["X-Synapse-Token"],
      [m.provedor,m.instancia,m.telefone,atendimento,"fora-expediente"]);
    const opcoesAjuda = opcoesTransferencia(headers["X-Synapse-Token"],
      [m.provedor,m.instancia,m.telefone,atendimento], undefined, prefixoOpcaoAjuda);
    let transferidoPara: { nome: string } | undefined;
    let envioTentado = false;
    let fallbackTentado = false;
    let dadosChatbot: string | undefined;
    let falaRegistrada: string | undefined;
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
      opcoesEnvio: { aposAceite?: () => Promise<void>; digitando?: boolean } = {}) => {
      const lista = interativo && "opcoes" in interativo ? interativo : undefined;
      const botoes = interativo && "botoes" in interativo ? interativo.botoes : undefined;
      await garantirLote();
      const chaveEnvio = sair && lista ? chaveListaSaida : chave;
      // A equipe pode assumir a conversa enquanto o modelo responde.
      const atual = await resolver();
      if (atual.atendimentoId !== atendimento ||
          atual.status !== (transferidoPara ? "EM_ATENDIMENTO" : statusInicial) || atual.ativo !== true) {
        await cancelarBufferFinalizado(atual);
        throw new Error("ATENDIMENTO_MUDOU");
      }
      const reserva = objeto(await diagnosticarHttp("CRM_RESERVA_ENVIO",
        ()=>http.chamar(prefixo + "/envios-automacao/reservas", headers, { chave:chaveEnvio })));
      if (reserva.novaReserva !== true || reserva.atendimentoId !== atendimento || reserva.chave !== chaveEnvio)
        throw new Error("RESERVA_NAO_CONCEDIDA");
      let wamid;
      await garantirLote();
      try {
        if (lista && !recursos.listas) throw new Error("CANAL_LISTA_INDISPONIVEL");
        if (botoes && !recursos.enviarBotoes) throw new Error("CANAL_BOTOES_INDISPONIVEL");
        envioTentado = true;
        diagnostico?.envio(texto);
        wamid = lista ? await recursos.listas!.enviar(telefone,lista)
          : botoes ? await recursos.enviarBotoes!({telefone,texto,botoes}) : await agente.canal.enviar(telefone,texto,
            diagnostico && (({ tentativas, http, duracaoMs }) => diagnostico.registrar("ENVIO_HTTP", { tentativas, http, duracaoMs })),
            { digitando:opcoesEnvio.digitando ?? false });
      }
      catch (erro) { throw diagnosticoEnvioConversa(lista ? "LISTA" : botoes ? "BOTOES" : "TEXTO", erro); }
      registrar?.("ENVIO_ACEITO_PELO_PROVEDOR");
      await opcoesEnvio.aposAceite?.();
      try {
        await http.chamar(prefixo + "/mensagens-enviadas", headers, {
          wamid, tipo: lista ? "LISTA" : botoes ? "BOTOES" : "TEXTO", conteudo: texto, chaveDeEnvio: chaveEnvio,
          ...(interativo ? {opcoes:JSON.stringify(lista?.opcoes ?? botoes)} : {}),
          origemTipo: "RESPOSTA_IA", origemExecucaoId: "ia_" + id,
        });
      } catch { throw new Error("ENVIADO_REGISTRO_CRM_PENDENTE"); }
      registrar?.("REGISTRO_CONCLUIDO_NO_CRM");
      falaRegistrada = texto;
      return wamid;
    };
    if (comando?.tipo==="reset") {
      // A guarda acima exige que o CRM ja tenha devolvido este atendimento a IA.
      try { await memoria.resetar(textoObrigatorio(vinculo.leadId), atendimento); }
      catch { throw new Error("RESET_MEMORIA_NAO_LIMPA"); }
      await limparInformacoesPendentes();
      registrar?.("RESET_MEMORIA_LIMPA");
      await enviar(m.telefone,comando.confirmacao);
      return "RESET_CONFIRMADO";
    }
    const canal: CanalTexto = { enviar:(telefone,texto) => enviar(telefone,texto) };
    let promptsDoTurno: ReturnType<typeof agente.prompts.listarPrompts> | undefined;
    const listarPrompts = () => promptsDoTurno ??= agente.prompts.listarPrompts();
    const executor = criarAtendimentoCrm(env, http, { ...agente, prompts: { listarPrompts },
      canal:{ enviar:(telefone,texto) => enviar(telefone,texto,undefined,{digitando:true}) } });
    let perguntarSetor = false;
    let numerado:ConfigMenu | undefined;
    const estadoMenu = recursos.buffer?.menuNumerado;
    let escolhaNumerada:string | undefined;
    const variaveisContato = {nome:m.nomeContato ?? ""};
    const leadDaMemoria = () => textoObrigatorio(vinculo.leadId);
    let historico: unknown[] = [];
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
    const filaLigada = (config: ParametrosConversa | undefined) => !!recursos.handoffCrm && !!config?.some(p =>
      p.chave==="ia.distribuicao.fila_aguardando_humano" && p.valor==="true");
    // Cliques nao leem a configuracao no inicio do turno; os fluxos da lista a atualizam ao reler a equipe.
    let filaAtiva = filaLigada(parametros);
    const oferecerAjuda = async (evento: "FALHA_CONVERSA" | "TRANSFERENCIA_INDISPONIVEL") => {
      fallbackTentado = true;
      const [aviso,equipe] = await Promise.all([
        executor.prepararMensagem("TRANSFERENCIA_INDISPONIVEL",variaveisContato).catch(() => null),
        distribuicao.listarDisponiveis().catch(() => {
          registrar?.("FALHA_CONVERSA_EQUIPE_NAO_CONSULTADA");
          return null;
        }),
      ]);
      const texto = aviso?.texto ?? (evento==="FALHA_CONVERSA"
        ? "N\u00e3o consegui responder agora. Voc\u00ea pode repetir sua mensagem?" : "Ainda n\u00e3o consegui confirmar o encaminhamento.");
      const itens = recursos.listas && equipe ? opcoesAjuda.listar(equipe) : [];
      if (itens.length) {
        const textoLista = aviso?.texto ?? (texto + " Escolha um atendente dispon\u00edvel.");
        const lista = {...listaAtendentes(itens), texto:textoLista.length<=LIMITE_TEXTO_LISTA ? textoLista :
          textoLista.slice(0,LIMITE_TEXTO_LISTA-1).replace(/[\uD800-\uDBFF]$/u,"") + "\u2026"};
        await enviar(m.telefone,lista.texto,lista);
        await guardarParaEscolha(lista.opcoes);
        registrar?.("FALHA_CONVERSA_LISTA_ENVIADA");
      } else {
        await enviar(m.telefone, aviso?.texto ?? (texto + (equipe?.length===0
          ? " No momento, n\u00e3o h\u00e1 atendentes dispon\u00edveis." : " Tente novamente em instantes.")));
        registrar?.("FALHA_CONVERSA_AVISO_ENVIADO");
      }
    };
    const relatarFalha = async (erro: unknown, evento: "FALHA_CONVERSA" | "TRANSFERENCIA_INDISPONIVEL" = "FALHA_CONVERSA"): Promise<never> => {
      const codigo = erro instanceof Error ? erro.message : "";
      if (!fallbackTentado && !envioTentado && !transferidoPara && resultadoTransferencia!=="TRANSFERENCIA_FILA_ACEITA" &&
        !["BUFFER_LOTE_SUPERADO","ATENDIMENTO_MUDOU","RESERVA_NAO_CONCEDIDA"].includes(codigo)) {
        try { await oferecerAjuda(evento); }
        catch { registrar?.("FALHA_CONVERSA_FALLBACK_NAO_CONFIRMADO"); }
      }
      // O aviso ao cliente nao transforma a falha original em sucesso no painel.
      throw erro;
    };
    if (lote) {
      await garantirLote();
      entrada = {tipo:"texto",texto:await lote.prepararTexto().catch(relatarFalha)};
    }
    if (entrada.tipo==="midia") return "CONTEUDO_NAO_SUPORTADO";
    const avisoFalha = async () => {
      await oferecerAjuda("TRANSFERENCIA_INDISPONIVEL");
      registrar?.("TRANSFERENCIA_FALHA_COM_AVISO");
      return "TRANSFERENCIA_FALHA_COM_AVISO";
    };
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
      if (!recursos.catalogoEquipe) throw new Error("CRM_SETORES_CREDENCIAL_AUSENTE");
      const setores = await recursos.catalogoEquipe.listarSetores();
      if (numerado) {
        if (!estadoMenu) throw new Error("MENU_NUMERADO_INDISPONIVEL");
        if (!setores.length) return indisponivel();
        const itens = setores.map(s=>({id:opcoesSetor.emitir(s.id),titulo:s.nome.trim()}));
        if (itens.length>99 || new Set(itens.map(i=>i.titulo.toLowerCase())).size!==itens.length)
          throw new Error("MENU_NUMERADO_CATALOGO_INVALIDO");
        await enviar(m.telefone,textoNumerado(numerado.abertura,itens),undefined,{aposAceite:async()=>{
          await estadoMenu.guardar(atendimento,m,JSON.stringify(itens));
          await guardarParaEscolha(itens);
        }});
        return "TRIAGEM_SETORES_ENVIADOS";
      }
      const menu = opcoesSetor.montar(setores);
      if (!menu) return indisponivel();
      const cabeEmBotoes = (menu.opcoes.length === 2 || menu.opcoes.length === 3) &&
        menu.opcoes.every(opcao => opcao.titulo.length <= 20);
      await enviar(m.telefone,menu.texto,cabeEmBotoes && recursos.enviarBotoes ? {botoes:[...menu.opcoes]} : menu);
      await guardarParaEscolha(menu.opcoes);
      return "TRIAGEM_SETORES_ENVIADOS";
    };
    const transferir = async (destino:string|null, equipe:ReadonlyArray<Atendente> = [], porLista = false,
      origem: "modelo" | "clique" | "nome" | "incerteza" = "modelo", nomeConfirmado?: string, setorEscolhido?: string,
      informacoes?: string, listaCompleta?: ReadonlyArray<AtendenteListavel>) => {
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
        if (numerado && origem!=="clique") {
          resultadoTransferencia = await escolherSetor();
          return;
        }
        if (origem==="incerteza") {
          if (!distribuirPorSetor || perguntarSetor || horario.aberto===false)
            throw new Error("FERRAMENTA_NAO_PERMITIDA");
          registrar?.("TRIAGEM_SETOR_MENU_POR_INCERTEZA");
          resultadoTransferencia = await escolherSetor();
          return;
        }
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
          // O CRM valida o setor e so prioriza o vinculado no setor configurado.
          destino = null;
          registrar?.("TRANSFERENCIA_FORA_EXPEDIENTE_POR_SETOR");
        } else if (origem==="modelo" && destino===null && distribuirPorSetor && horario.aberto!==false) {
          if (!setorId) {
            if (!perguntarSetor) registrar?.("TRIAGEM_SETOR_SEM_DESTINO_VALIDO");
            resultadoTransferencia = perguntarSetor ? await escolherSetor() : await avisoFalha();
            return;
          }
          registrar?.("TRIAGEM_SETOR_ESCOLHIDO_PELA_IA");
        } else if (!setorId) {
          registrar?.(porLista ? "TRANSFERENCIA_POR_LISTA" : destino ? "TRANSFERENCIA_POR_NOME" : "TRANSFERENCIA_POR_RODIZIO");
        }
        if (!politica && !setorEscolhido && horario.aberto===false &&
          (historico.length || politicaForaInvalida) && destino===null) {
          resultadoTransferencia = await avisarForaExpediente(horario.texto);
          return;
        }
        // E250: so ha indisponiveis, mas a lista deve sair mesmo assim; a equipe segue so com disponiveis.
        const soIndisponiveis = porLista && !!listaCompleta?.some(a => !a.disponivel);
        if (!setorId && !politica && !equipe.length && origem!=="nome" && !(filaAtiva && !porLista) && !soIndisponiveis) {
          if (porLista) registrar?.("LISTA_SEM_ATENDENTES_ELEGIVEIS");
          resultadoTransferencia = await indisponivel();
          return;
        }
        if (porLista && !politica && origem!=="nome" && !equipe.some(a=>a.usuarioId===destino)) {
          if (origem==="clique") {
            resultadoTransferencia = await indisponivel();
            return;
          }
          const itens = opcoes.listar(listaCompleta ?? equipe);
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
          await garantirLote();
          const chaveTransferencia = chave + ":transferencia";
          const confirmado = await transferencias.transferir(atendimento, destino, chaveTransferencia,setorId,
            recursos.handoffCrm);
          // O CRM respeita o setor na escolha, inclusive se houver um vinculo.
          transferidoPara = { nome: confirmado.nome ?? nomeConfirmado ??
            equipe.find(a => a.usuarioId === confirmado.id)?.nome ?? "" };
          chaveTransferenciaConfirmada = chaveTransferencia;
          registrar?.("TRANSFERENCIA_CONFIRMADA_NO_CRM");
        } catch (e) {
          if (filaAtiva && destino===null && e instanceof FalhaIntegracao && e.status===409 &&
              e.codigo==="HTTP_409_SEM_ATENDENTE_ONLINE") {
            let fila;
            const chaveFila = chave + ":fila";
            try { fila = await transferencias.aguardar(atendimento,chaveFila,setorId); }
            catch (erro) { return relatarFalha(erro,"TRANSFERENCIA_INDISPONIVEL"); }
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
            return relatarFalha(e,"TRANSFERENCIA_INDISPONIVEL");
          }
          registrar?.("CRM_RECUSOU_TRANSFERENCIA_SEM_ATENDENTE");
          resultadoTransferencia = politica ? await listarFallback(politica) :
            setorId || destino ? await avisoFalha() : await indisponivel();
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
    const registrarColetaDaTransferencia = async () => {
      if (!cardChatbot || !chaveTransferenciaConfirmada) return;
      const opcao = entrada.tipo === "clique" && !entrada.opcaoId.startsWith(PREFIXO_ESCOLHA_SAIDA)
        ? entrada.opcaoId : escolhaNumerada;
      let conteudo: string | undefined;
      try {
        conteudo = dadosChatbot ?? (opcao ? await cardChatbot.pendentes.retirar(atendimento,opcao) : undefined);
      } catch { registrar?.("CARD_CHATBOT_FALHA"); }
      if (!conteudo) return;
      const cpf = cpfDoCard(conteudo);
      if (cpf && cardChatbot.ficha) {
        try {
          registrar?.(await cardChatbot.ficha.registrar(leadDaMemoria(),chaveTransferenciaConfirmada,cpf));
        } catch { registrar?.("CPF_LEAD_GRAVACAO_FALHOU"); }
      }
      try {
        if (await cardChatbot.habilitado()) {
          const {resultado,http,tentativas} = await cardChatbot.crm.registrar(atendimento,chaveTransferenciaConfirmada,conteudo);
          diagnostico?.registrar("CRM_INFORMACOES_CHATBOT",{http,tentativas});
          registrar?.(resultado);
        }
      } catch { registrar?.("CARD_CHATBOT_FALHA"); }
    };
    const finalizarTransferencia = async () => {
      try { return await confirmarAoCliente(); }
      finally { await registrarColetaDaTransferencia(); }
    };
    const fluxoIndisponivel = () => criarFluxoIndisponivel({
      segredo:headers["X-Synapse-Token"],escopo:[m.provedor,m.instancia,m.telefone,atendimento],agora:agora.getTime(),
      atendimento,telefone:m.telefone,registrar,
      consultar: async () => {
        const config = await distribuicao.listarParametros();
        filaAtiva = filaLigada(config);
        const estado = await distribuicao.consultar(config,{listaCompleta:true});
        return {...estado,politica:estado.regraLista.politica,incluirIndisponiveis:estado.regraLista.incluirIndisponiveis};
      },
      prepararPergunta: atendente => executor.prepararMensagem("ATENDENTE_ESCOLHIDO_INDISPONIVEL",{...variaveisContato,atendente}),
      transferir: (destino,equipe,porLista) => transferir(destino,equipe,porLista,"clique"),
      finalizar: finalizarTransferencia, indisponivel,
      enviar: (texto,interativo,aposAceite) => enviar(m.telefone,texto,interativo,{aposAceite}),
      temBotoes:!!recursos.enviarBotoes, temLista:!!recursos.listas,
      // A pergunta e um passo extra: o resumo do chatbot precisa chegar ao CRM depois do segundo clique.
      levarInformacoes: async (origem,novas) => {
        if (!cardChatbot) return;
        try {
          if (!await cardChatbot.habilitado()) return;
          const conteudo = await cardChatbot.pendentes.retirar(atendimento,origem);
          if (conteudo) await cardChatbot.pendentes.guardar(atendimento,novas,conteudo);
        } catch { registrar?.("CARD_CHATBOT_FALHA"); }
      },
    });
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
        await enviar(m.telefone,lista.texto,lista,{aposAceite:async () => {
          await pendencias.abrir(c,pendencia);
          registrar?.("SAIR_PENDENCIA_ABERTA");
        }});
      } catch (erro) {
        if (!(erro instanceof Error) || erro.message !== "ENVIADO_REGISTRO_CRM_PENDENTE") throw erro;
        registroPendente = true;
      }
      // A lista foi aceita. Encerrar pelo CRM libera o lead sem editar seu historico.
      await recursos.suprimirAvaliacao?.(atendimento);
      try { await transferencias.finalizar(atendimento,c.leadId,chaveListaSaida+":finalizar"); }
      catch { throw new Error("SAIR_FINALIZACAO_NAO_CONFIRMADA"); }
      registrar?.("SAIR_ATENDIMENTO_FINALIZADO");
      try { await pendencias.limparCiclo(atendimento,c.leadId); }
      catch { throw new Error("SAIR_LIMPEZA_PENDENTE"); }
      await limparInformacoesPendentes();
      if (registroPendente) throw new Error("ENVIADO_REGISTRO_CRM_PENDENTE");
      return "SAIR_AGUARDANDO_ESCOLHA_ATENDENTE";
    }
    if (entrada.tipo==="texto" && distribuirPorSetor) {
      const ajustes = await listarPrompts().catch(relatarFalha);
      const menu = lerMenu(ajustes.find(p=>p.chave===chaveMenuSetores)?.valor);
      if (!menu) throw new Error("MENU_SETORES_CONFIG_INVALIDA");
      perguntarSetor = menu.modo!=="automatico";
      if (menu.modo==="numerado") {
        numerado = menu;
        if (!estadoMenu) throw new Error("MENU_NUMERADO_INDISPONIVEL");
        const pendente = await estadoMenu.ler(atendimento,m);
        if (pendente) {
          const {opcoes,opcao} = interpretarEscolha(pendente,entrada.texto);
          if (!opcao) {
            await enviar(m.telefone,textoNumerado(menu.invalida,opcoes));
            return "MENU_NUMERADO_ESCOLHA_INVALIDA";
          }
          await garantirLote();
          if (!await estadoMenu.consumir(atendimento,m,pendente)) return "MENU_NUMERADO_SUPERADO";
          escolhaNumerada = opcao.id;
        }
      }
    }
    const escolhaSetor = entrada.tipo==="clique" && entrada.opcaoId.startsWith(prefixoOpcaoSetor)
      ? entrada.opcaoId : escolhaNumerada;
    if (escolhaSetor) {
      const setor = opcoesSetor.resolver(escolhaSetor);
      if (numerado && !setor) return escolherSetor();
      if (!setor) return "TRIAGEM_SETOR_OPCAO_INVALIDA_OU_EXPIRADA";
      const config = await distribuicao.listarParametros();
      if (!triagemPorSetorHabilitada(config)) return "TRIAGEM_SETOR_DESLIGADA";
      if (!recursos.catalogoEquipe) throw new Error("CRM_SETORES_CREDENCIAL_AUSENTE");
      if (!(await recursos.catalogoEquipe.listarSetores()).some(s => s.id===setor)) {
        if (!numerado) return "TRIAGEM_SETOR_INDISPONIVEL";
        dadosChatbot = await cardChatbot?.pendentes.retirar(atendimento,escolhaSetor).catch(()=>undefined);
        return escolherSetor();
      }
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
    if (entrada.tipo==="clique" && ehBotaoIndisponivel(entrada.opcaoId)) {
      registrar?.("CLIQUE_LISTA_ATENDENTES");
      return fluxoIndisponivel().aoClicarBotao(entrada.opcaoId);
    }
    if (entrada.tipo==="clique" && entrada.opcaoId.startsWith(prefixoOpcaoAjuda)) {
      registrar?.("CLIQUE_LISTA_ATENDENTES");
      const destino = opcoesAjuda.resolver(entrada.opcaoId);
      if (!destino) return "OPCAO_ATENDENTE_INVALIDA_OU_EXPIRADA";
      const equipe = await distribuicao.listarDisponiveis();
      if (!equipe.some(a=>a.usuarioId===destino)) return avisoFalha();
      await transferir(destino,equipe,false,"clique");
      return finalizarTransferencia();
    }
    if (entrada.tipo==="clique") {
      registrar?.("CLIQUE_LISTA_ATENDENTES");
      const destinoFallback = opcoesForaExpediente.resolver(entrada.opcaoId);
      const destino = destinoFallback ?? opcoes.resolver(entrada.opcaoId);
      if (!destino) return "OPCAO_ATENDENTE_INVALIDA_OU_EXPIRADA";
      const config = await distribuicao.listarParametros();
      filaAtiva = filaLigada(config);
      const estado = await distribuicao.consultar(config,{listaCompleta:true});
      const {equipe,porLista} = estado;
      if (destinoFallback ? !lerPoliticaFora(config) : !porLista)
        return "MODO_LISTA_DESLIGADO";
      if (!equipe.some(a=>a.usuarioId===destino)) {
        // E250: pessoa indisponivel que a lista mostrou; quem sumiu do CRM cai no tratamento de sempre.
        const escolhido = destinoFallback ? undefined : estado.listaCompleta.find(a=>a.usuarioId===destino && !a.disponivel);
        if (!escolhido) return indisponivel();
        return fluxoIndisponivel().aoEscolherIndisponivel(escolhido,entrada,estado,estado.regraLista.politica);
      }
      await transferir(destino,equipe,true,"clique");
      return finalizarTransferencia();
    }
    const escopoMemoria = lerEscopoMemoria(await listarPrompts().catch(relatarFalha));
    if (escopoMemoria==="ATENDIMENTO") registrar?.("MEMORIA_POR_ATENDIMENTO");
    historico = await memoria.historico(leadDaMemoria(), LIMITE_LEITURA_MEMORIA, atendimento, escopoMemoria).catch(relatarFalha);
    diagnostico?.registrar("MEMORIA_LIDA", { mensagens:historico.length });
    const resposta = await executor.responder(modelos, {
      telefone: m.telefone, mensagem: entrada.texto, historico,
      antesDoModelo: () => { void recursos.indicarDigitando?.(m).catch(() => {}); },
      transferir: async (destino,equipe,porLista,escolhido,informacoes,listaCompleta) => {
        if (escolhido) registrar?.("TRANSFERENCIA_DESTINO_EXPLICITO_VALIDADO_NO_CRM");
        await transferir(destino,equipe,porLista,escolhido ? "nome" : "modelo",escolhido?.nome,undefined,informacoes,listaCompleta);
      },
      listarDestinosNominais: async () => expediente?.aberto===false
        ? recursos.catalogoEquipe?.listarDestinosNominais() : undefined,
      roteamentoSetor: {
        listar: async () => {
          const automatica = distribuirPorSetor && !perguntarSetor && expediente?.aberto!==false;
          if (numerado || (!politicaFora && !automatica)) return [];
          const setores = await recursos.catalogoEquipe?.listarSetores().catch(() => undefined);
          if (setores) return setores;
          registrar?.(automatica ? "TRIAGEM_SETOR_CATALOGO_INDISPONIVEL" :
            "TRANSFERENCIA_FORA_EXPEDIENTE_CATALOGO_INDISPONIVEL");
          return [];
        },
        transferir: (setor, equipe, informacoes) => transferir(null,equipe,false,"modelo",undefined,setor,informacoes),
        pedirEscolha: informacoes => transferir(null,[],false,"incerteza",undefined,undefined,informacoes),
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
        return {faq_horario:horario.texto || null,expediente_aberto:horario.aberto,
          encaminhamento_fora_expediente_ativo:politicaFora !== null,atendentes_disponiveis:disponiveis,
          menu_setores_habilitado:perguntarSetor,
          setor_automatico_habilitado:distribuirPorSetor && !perguntarSetor && horario.aberto!==false,
          tem_historico:historico.length > 0};
      },
    }, parametros).catch(relatarFalha);
    const memorizar = async (respostaAoLead?: string) => {
      try { await memoria.registrarTurno(leadDaMemoria(), entrada.texto, respostaAoLead, atendimento); }
      catch { throw new Error("CONVERSA_MEMORIA_PENDENTE"); }
      diagnostico?.registrar("MEMORIA_GRAVADA", { mensagens:respostaAoLead ? 2 : 1 });
    };
    if ("transferencia" in resposta && resposta.transferencia) {
      const resultado = await finalizarTransferencia();
      await memorizar(falaRegistrada);
      return resultado;
    }
    if ("motivo" in resposta && resposta.motivo) return resposta.motivo;
    if (!("texto" in resposta)) throw new Error("RESPOSTA_AUSENTE");
    await memorizar(resposta.texto);
    return "ENVIADO_E_REGISTRADO";
  };
}
