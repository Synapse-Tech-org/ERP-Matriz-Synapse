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
import { opcoesTransferencia, type Atendente } from "./opcoes-transferencia.js";
import { decidirExpediente } from "./expediente-transferencia.js";
import { diagnosticarHttp, diagnosticoEnvioConversa } from "../diagnostico-http.js";
import type { RegistrarDecisaoConversa } from "../decisoes.js";
import type { PendenciasAtendente } from "./pendencia-atendente.js";
import { listaAtendentes, prepararListaSaida, PREFIXO_ESCOLHA_SAIDA } from "./lista-saida.js";
import { identificarComando } from "./comandos.js";
import { nomePedidoPeloCliente } from "./transferencia.js";
import type { RespostasFollowupPostgres } from "./resposta-followup.js";
import type { FluxoAvaliacao } from "./fluxo-avaliacao.js";

type DepsAgente = Parameters<typeof criarAtendimentoCrm>[2];
interface Recursos {
  http: TransporteJson;
  agente: DepsAgente;
  memoria: Pick<MemoriaAgente, "historico" | "registrarTurno" | "resetar">;
  modelos: Pick<ConfiguracaoModelo, "modeloRouter" | "modeloInstitucional" | "modeloTriagem">;
  listas?: CanalLista;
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
    lote?:{vigente(atendimento:string):Promise<boolean>; prepararTexto():Promise<string>}) => {
    let entrada = m.conteudo;
    if (entrada.tipo === "midia" && (!recursos.buffer || entrada.formato==="video")) return "CONTEUDO_NAO_SUPORTADO";
    const parametros = entrada.tipo==="texto" || lote ? await distribuicao.listarParametros() : undefined;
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
        await esperar(2000);
      }
    }
    const statusInicial = vinculo.status;
    if (entrada.tipo === "clique" && entrada.origem === "botao") {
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
    let transferidoPara: { nome: string } | undefined;
    const enviar = async (telefone:string, texto:string, lista?:ListaConversa, aposAceite?: () => Promise<void>) => {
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
        wamid = lista ? await recursos.listas!.enviar(telefone,lista) : await agente.canal.enviar(telefone, texto);
      }
      catch (erro) { throw diagnosticoEnvioConversa(lista ? "LISTA" : "TEXTO", erro); }
      registrar?.("ENVIO_ACEITO_PELO_PROVEDOR");
      await aposAceite?.();
      try {
        await http.chamar(prefixo + "/mensagens-enviadas", headers, {
          wamid, tipo: lista ? "LISTA" : "TEXTO", conteudo: texto, chaveDeEnvio: chaveEnvio,
          ...(lista ? {opcoes:JSON.stringify(lista.opcoes)} : {}),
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
      registrar?.("RESET_MEMORIA_LIMPA");
      await enviar(m.telefone,comando.confirmacao);
      return "RESET_CONFIRMADO";
    }
    const canal: CanalTexto = { enviar };
    const executor = criarAtendimentoCrm(env, http, { ...agente, canal });
    const variaveisContato = {nome:m.nomeContato ?? ""};
    const historico = entrada.tipo==="texto" && !sair ? await memoria.historico(atendimento,100) : [];
    const agora = (recursos.agora ?? (()=>new Date()))();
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
    const indisponivel = async () => {
      const aviso = await executor.prepararMensagem("SEM_ATENDENTES_DISPONIVEIS", variaveisContato);
      if (aviso) await canal.enviar(m.telefone,aviso.texto);
      return aviso ? "SEM_ATENDENTE_COM_AVISO" : "SEM_ATENDENTE_SEM_AVISO_CONFIGURADO";
    };
    const transferir = async (destino:string|null, equipe:ReadonlyArray<Atendente> = [], porLista = false) => {
        await garantirLote();
        registrar?.(porLista ? "TRANSFERENCIA_POR_LISTA" : destino ? "TRANSFERENCIA_POR_NOME" : "TRANSFERENCIA_POR_RODIZIO");
        // Nunca use o ID de atendimento sugerido pelo modelo. Ele vem do CRM.
        const confirmarAtendimentoComIa = async () => {
          const atual = await resolver();
          if (atual.atendimentoId !== atendimento || atual.status !== "EM_IA" || atual.ativo !== true)
            throw new Error("ATENDIMENTO_MUDOU");
        };
        await confirmarAtendimentoComIa();
        const horario = expediente ?? usarExpediente(parametros ?? await distribuicao.listarParametros(),await executor.listarFaq());
        retorno = horario.retorno;
        let escolhaForaDoRodizio:Awaited<ReturnType<TransferenciaCrm["buscarDestinoPorNome"]>> = null;
        if (horario.aberto===false && m.conteudo.tipo==="texto") {
          const nome = nomePedidoPeloCliente(m.conteudo.texto);
          // So o texto original autoriza busca nominal; nunca o nome inferido pela IA ou vindo de um anexo.
          if (nome) {
            escolhaForaDoRodizio = await transferencias.buscarDestinoPorNome(nome);
            if (escolhaForaDoRodizio) {
              destino = escolhaForaDoRodizio.usuarioId;
              registrar?.("TRANSFERENCIA_DESTINO_EXPLICITO_VALIDADO_NO_CRM");
            }
          }
        }
        if (horario.aberto===false && historico.length && destino===null) {
          const aviso = await executor.prepararMensagem("FORA_DO_EXPEDIENTE", {...variaveisContato,horario:horario.texto});
          if (aviso) await canal.enviar(m.telefone,aviso.texto);
          resultadoTransferencia = aviso ? "FORA_EXPEDIENTE_COM_AVISO" : "FORA_EXPEDIENTE_SEM_AVISO_CONFIGURADO";
          return;
        }
        if (!equipe.length && !escolhaForaDoRodizio) {
          if (porLista) registrar?.("LISTA_SEM_ATENDENTES_ELEGIVEIS");
          resultadoTransferencia = await indisponivel();
          return;
        }
        if (porLista && !escolhaForaDoRodizio && !equipe.some(a=>a.usuarioId===destino)) {
          const itens = opcoes.listar(equipe);
          if (!itens.length) {
            registrar?.("LISTA_SEM_ATENDENTES_ELEGIVEIS");
            resultadoTransferencia = await indisponivel();
            return;
          }
          if (!recursos.listas) throw new Error("CANAL_LISTA_INDISPONIVEL");
          const lista = listaAtendentes(itens);
          await enviar(m.telefone,lista.texto,lista);
          resultadoTransferencia = "LISTA_ATENDENTES_ENVIADA";
          return;
        }
        try {
          if (escolhaForaDoRodizio) await confirmarAtendimentoComIa();
          await garantirLote();
          const confirmado = await transferencias.transferir(atendimento, destino, chave + ":transferencia");
          // Em rodizio, o CRM decide. Nunca use o nome sugerido pelo modelo.
          transferidoPara = { nome: confirmado.nome ?? escolhaForaDoRodizio?.nome ??
            equipe.find(a => a.usuarioId === confirmado.id)?.nome ?? "" };
          registrar?.("TRANSFERENCIA_CONFIRMADA_NO_CRM");
        } catch (e) {
          if (!(e instanceof FalhaIntegracao && e.status===409 && e.codigo.startsWith("HTTP_409_SEM_ATENDENTE_"))) throw e;
          registrar?.("CRM_RECUSOU_TRANSFERENCIA_SEM_ATENDENTE");
          resultadoTransferencia = await indisponivel();
        }
    };
    const finalizarTransferencia = async () => {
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
      if (registroPendente) throw new Error("ENVIADO_REGISTRO_CRM_PENDENTE");
      return "SAIR_AGUARDANDO_ESCOLHA_ATENDENTE";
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
      await transferir(destino,equipe);
      await pendencias.resolver(pendencia.id,Boolean(transferidoPara));
      if (transferidoPara) registrar?.("SAIR_PENDENCIA_CONCLUIDA");
      return finalizarTransferencia();
    }
    if (entrada.tipo==="clique") {
      registrar?.("CLIQUE_LISTA_ATENDENTES");
      const destino = opcoes.resolver(entrada.opcaoId);
      if (!destino) return "OPCAO_ATENDENTE_INVALIDA_OU_EXPIRADA";
      const {equipe,porLista} = await distribuicao.consultar();
      if (!porLista) return "MODO_LISTA_DESLIGADO";
      await transferir(destino,equipe,porLista);
      return finalizarTransferencia();
    }
    const resposta = await executor.responder(modelos, {
      telefone: m.telefone, mensagem: entrada.texto, historico,
      transferir, ...(registrar ? { registrar } : {}),
      // Esta entrada e uma nova fala do cliente, interrompendo a sequencia da IA.
      primeiraMensagem: historico.length === 0, respostasSeguidas: 0,
      contexto: { data_hora_atual: agora.toISOString(), atendente_escolhido: null },
      prepararContexto: (faq,disponiveis) => {
        const horario = usarExpediente(parametros ?? [],faq);
        const instrucao = horario.aberto===false && historico.length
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
    return "ENVIADO_E_REGISTRADO";
  };
}
