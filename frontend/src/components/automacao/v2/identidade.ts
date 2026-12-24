import type { NomeIconeFrontendV2 } from "@/components/shell/icone-frontend-v2";
import type { EtapaDaConversa, ChaveDeEvento } from "@/lib/automacao/conteudo-mensagens";
import type { GrupoDeChaves } from "@/lib/automacao/mapa-de-chaves";

/** Cor de cada assunto; os valores claros e escuros ficam em `elementos.module.css`. */
export type TomDoAssunto = "azul" | "roxo" | "ambar" | "verde" | "turquesa" | "rosa" | "cinza";

/** Cartões que não nascem de um grupo de chaves. */
type AssuntoSemGrupo =
  | "funil" | "atendentes" | "triagem" | "opcoesDaLista" | "indisponivel" | "horario"
  | "regrasFollowUp" | "regrasFidelizacao" | "aniversario" | "festivas" | "outrasMensagens" | "avancado"
  | "janelaClinica" | "mensagensClinicas" | "observacoesClinicas";

export type AssuntoDaAutomacao = GrupoDeChaves | AssuntoSemGrupo;

/** Único lugar que decide ícone e cor de cada assunto da Automação. */
export const IDENTIDADE_DO_ASSUNTO: Readonly<Record<AssuntoDaAutomacao, { icone: NomeIconeFrontendV2; tom: TomDoAssunto }>> = {
  perfil: { icone: "quill-pen-line", tom: "roxo" },
  regras: { icone: "git-branch-line", tom: "azul" },
  parametros: { icone: "equalizer-line", tom: "cinza" },

  comandos: { icone: "restart-line", tom: "ambar" },
  funil: { icone: "filter-2-line", tom: "azul" },

  atendentes: { icone: "group-line", tom: "verde" },
  triagem: { icone: "route-line", tom: "azul" },
  opcoesDaLista: { icone: "list-check-2", tom: "turquesa" },
  indisponivel: { icone: "user-unfollow-line", tom: "rosa" },
  escolha: { icone: "user-search-line", tom: "roxo" },
  semAtendente: { icone: "hourglass-line", tom: "ambar" },
  foraExpediente: { icone: "moon-line", tom: "roxo" },
  horario: { icone: "store-2-line", tom: "turquesa" },

  envio: { icone: "calendar-schedule-line", tom: "azul" },
  modeloMeta: { icone: "verified-badge-line", tom: "verde" },
  avaliacao: { icone: "star-smile-line", tom: "ambar" },
  proativo: { icone: "send-plane-2-line", tom: "roxo" },
  outrasMensagens: { icone: "archive-line", tom: "cinza" },

  followUpEnvio: { icone: "chat-follow-up-line", tom: "azul" },
  regrasFollowUp: { icone: "chat-history-line", tom: "roxo" },
  fidelizacaoEnvio: { icone: "hand-heart-line", tom: "rosa" },
  regrasFidelizacao: { icone: "user-received-line", tom: "turquesa" },
  aniversario: { icone: "cake-2-line", tom: "roxo" },
  festivas: { icone: "gift-line", tom: "ambar" },

  janelaClinica: { icone: "time-line", tom: "azul" },
  mensagensClinicas: { icone: "chat-check-line", tom: "verde" },
  observacoesClinicas: { icone: "file-list-3-line", tom: "turquesa" },
  avancado: { icone: "tools-line", tom: "cinza" },
};

export const TOM_DA_ETAPA: Readonly<Record<EtapaDaConversa, TomDoAssunto>> = {
  inicio: "azul",
  durante: "roxo",
  encerramento: "verde",
};

export const ICONE_DA_MENSAGEM: Readonly<Record<ChaveDeEvento, NomeIconeFrontendV2>> = {
  FORA_DO_EXPEDIENTE: "moon-line",
  TRANSFERENCIA_PARA_ATENDENTE: "user-shared-line",
  ATENDENTE_ESCOLHIDO_INDISPONIVEL: "user-unfollow-line",
  SEM_ATENDENTES_DISPONIVEIS: "group-line",
  TRANSFERENCIA_INDISPONIVEL: "error-warning-line",
  TRANSFERENCIA_AGUARDANDO_ATENDENTE: "hourglass-line",
  TRANSFERENCIA_AGUARDANDO_FORA_EXPEDIENTE: "alarm-line",
  PEDIDO_DE_AVALIACAO: "star-line",
  AGRADECIMENTO_PELA_AVALIACAO: "heart-line",
};
