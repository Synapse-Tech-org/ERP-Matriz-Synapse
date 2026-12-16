import type { CanalTexto } from "../envio-texto.js";
import type { DistribuicaoCrm } from "../crm/distribuicao.js";
import type { ConfiguracaoModelo, DadosAtendimento, ModeloDeAtendimento } from "./modelo.js";
import type { Parametro } from "./prompts.js";
import type { CatalogoFaq } from "./faq.js";
import { setTimeout as esperar } from "node:timers/promises";
import type { SolicitarTransferencia, TransferirAtendimento } from "./transferencia.js";
import type { RegistrarDecisaoConversa } from "../decisoes.js";
import type { DiagnosticoTurno } from "../diagnostico-turno.js";
import type { Atendente } from "./opcoes-transferencia.js";
import type { EstadoOperacionalPrompt } from "./regras-prompt.js";

interface DependenciasResposta {
  distribuicao: Pick<DistribuicaoCrm,"consultar">;
  prompts: {listarPrompts():Promise<Parametro[]>};
  modelo: Pick<ModeloDeAtendimento,"responderComBanco">;
  canal: CanalTexto;
  faq: CatalogoFaq;
}

// EV-01 usa 10 interacoes: entrada do lead e resposta da IA por interacao.
const MENSAGENS_CONTEXTO_PADRAO = 20;

export async function responderAoCliente(deps:DependenciasResposta,
  modelos:Pick<ConfiguracaoModelo,"modeloRouter"|"modeloInstitucional"|"modeloTriagem">,
  turno:{telefone:string;mensagem:string;historico:unknown[];primeiraMensagem:boolean;respostasSeguidas:number;
    antesDoModelo?: () => void;
    contexto:Omit<DadosAtendimento,"faq"|"equipe"|"triagem"|"roteamentoSetor">; transferir?: TransferirAtendimento;
    prepararContexto?: (faq:Awaited<ReturnType<CatalogoFaq["listarAtivas"]>>, disponiveis:number) =>
      Pick<DadosAtendimento,"faq_horario"> & Pick<EstadoOperacionalPrompt,
        "expediente_aberto"|"encaminhamento_fora_expediente_ativo"|"atendentes_disponiveis"|"menu_setores_habilitado"|"setor_automatico_habilitado"|"tem_historico">;
    listarDestinosNominais?: () => Promise<readonly Atendente[] | undefined>;
    roteamentoSetor?: { listar: NonNullable<DadosAtendimento["roteamentoSetor"]>["listar"];
      transferir: (id: string | undefined, equipe: readonly Atendente[], informacoes?:string) => Promise<void>;
      pedirEscolha?: (informacoes?: string) => Promise<void> };
    registrar?: RegistrarDecisaoConversa; diagnostico?: DiagnosticoTurno }) {
  const [distribuicao,faq] = await Promise.all([deps.distribuicao.consultar(undefined,{listaCompleta:true}),deps.faq.listarAtivas()]);
  const p = distribuicao.politicas;
  // A contagem deve vir do atendimento, nao de uma janela truncada de memoria.
  if (p.maxSequencia !== undefined) {
    if (!Number.isSafeInteger(turno.respostasSeguidas) || turno.respostasSeguidas<0) throw new Error("SEQUENCIA_INVALIDA");
    if (turno.respostasSeguidas>=p.maxSequencia) return {motivo:"LIMITE_RESPOSTAS_SEGUIDAS"} as const;
  }
  const historico = turno.historico.slice(-(p.contexto ?? MENSAGENS_CONTEXTO_PADRAO));
  const contexto = turno.prepararContexto?.(faq,distribuicao.equipe.length);
  const destinos = await turno.listarDestinosNominais?.() ?? distribuicao.equipe;
  const transferir: SolicitarTransferencia | undefined = turno.transferir && (async (destino,informacoes) => {
    turno.registrar?.("FERRAMENTA_TRANSFERENCIA_ACIONADA");
    const escolhido = destino === null ? undefined : destinos.find(a => a.usuarioId === destino);
    if (destino !== null && !escolhido) throw new Error("DESTINO_TRANSFERENCIA_NAO_PERMITIDO");
    await turno.transferir!(destino, distribuicao.equipe, distribuicao.porLista, escolhido, informacoes,
      distribuicao.listaCompleta);
  });
  const roteamento = turno.roteamentoSetor;
  const roteamentoSetor = roteamento && {
    listar: roteamento.listar,
    transferir: async (id: string | undefined, informacoes?: string) => {
      turno.registrar?.("FERRAMENTA_TRANSFERENCIA_ACIONADA");
      await roteamento.transferir(id, distribuicao.equipe, informacoes);
    },
    ...(roteamento.pedirEscolha ? { pedirEscolha: roteamento.pedirEscolha } : {}),
  };
  turno.antesDoModelo?.();
  const resposta = await deps.modelo.responderComBanco(deps.prompts,modelos,turno.mensagem,historico,{
    ...turno.contexto,
    perfilCrm:distribuicao.perfil,
    ...(contexto ? {faq_horario:contexto.faq_horario} : {}),
    estado_atendimento:{
      primeira_mensagem:turno.primeiraMensagem, apresentar_assistente_virtual:p.apresentar,
      informar_precos_da_base:p.precoDaBase,
      ...(contexto ? {expediente_aberto:contexto.expediente_aberto,
        encaminhamento_fora_expediente_ativo:contexto.encaminhamento_fora_expediente_ativo,
        atendentes_disponiveis:contexto.atendentes_disponiveis,
        menu_setores_habilitado:contexto.menu_setores_habilitado,
        setor_automatico_habilitado:contexto.setor_automatico_habilitado,tem_historico:contexto.tem_historico} : {}),
    },
    faq,equipe:destinos,triagem:{porLista:distribuicao.porLista},...(roteamentoSetor ? {roteamentoSetor} : {})
  },transferir,turno.registrar,turno.diagnostico);
  if ("transferencia" in resposta) return resposta;
  if (p.atraso) await esperar(p.atraso*1000);
  const comprovante = await deps.canal.enviar(turno.telefone,resposta.texto);
  return {...resposta,comprovante};
}
