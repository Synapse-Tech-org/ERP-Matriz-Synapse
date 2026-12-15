/**
 * Fonte única do roteamento das chaves de `configuracao_automacao` na Automação (layout V2): em que aba
 * e cartão cada uma aparece. O tipo do controle vem do próprio parâmetro (`tipo`); aqui só entra o que
 * o banco não sabe (editor próprio, texto longo, limites que a automação impõe e o CRM não guarda).
 *
 * Chave que não está neste mapa cai em "Avançado". Rótulo e ajuda ficam no catálogo de textos
 * (`automacao.v2.chaves`), nunca aqui.
 */

export const ABAS_COM_CHAVES = [
  "geral", "conhecimento", "distribuicao", "sistema", "followUp", "fidelizacao", "finalizacao", "avancado",
] as const;
export type AbaDeChave = (typeof ABAS_COM_CHAVES)[number];

/** Telas fora da Automação que continuam donas da chave: aqui só listamos. */
export type OutraTela = "configuracoesGerais" | "campanhas" | "clinica";

export type Editor =
  /** Controle genérico, decidido pelo `tipo` do parâmetro (interruptor, número, texto). */
  | "generico"
  | "texto-longo"
  | "faq"
  | "mensagens"
  | "expediente"
  | "fora-expediente"
  /** Já tem tela própria dentro da aba (resumo lateral, triagem, funil, aniversário). */
  | "proprio"
  /** Mostrada em leitura, com link para a tela que edita. */
  | "leitura";

export type GrupoDeChaves =
  | "saudacao" | "respostas" | "transferencia" | "ficha" | "comandos"
  | "escolha" | "semAtendente" | "foraExpediente"
  | "envio" | "modeloMeta" | "avaliacao" | "proativo"
  | "followUpEnvio" | "fidelizacaoEnvio"
  | "encerramento" | "emMassa";

export interface DestinoDaChave {
  /** `null`: a chave é de outra tela e não aparece na Automação. */
  aba: AbaDeChave | null;
  editor: Editor;
  grupo?: GrupoDeChaves;
  outraTela?: OutraTela;
  min?: number;
  max?: number;
  unidade?: string;
}

/** Nome fixado pela automação, que lê esta chave; por isso destoa do prefixo `ia.resumo.*`. */
export const CHAVE_LIMITE_DIARIO_DO_RESUMO = "resumo.limite_diario";

const em = (aba: AbaDeChave, grupo: GrupoDeChaves, extra: Partial<DestinoDaChave> = {}): DestinoDaChave =>
  ({ aba, grupo, editor: "generico", ...extra });
const proprio = (aba: AbaDeChave): DestinoDaChave => ({ aba, editor: "proprio" });
const leitura = (aba: AbaDeChave, grupo: GrupoDeChaves): DestinoDaChave =>
  ({ aba, grupo, editor: "leitura", outraTela: "configuracoesGerais" });
const fora = (outraTela: OutraTela): DestinoDaChave => ({ aba: null, editor: "generico", outraTela });
const avancado: DestinoDaChave = { aba: "avancado", editor: "generico" };

/** A ordem das entradas é a ordem em que aparecem dentro de cada cartão. */
export const MAPA_DE_CHAVES: Readonly<Record<string, DestinoDaChave>> = {
  // Comportamento
  "automacao.habilitada": proprio("geral"),
  "ia.saudacao.habilitada": em("geral", "saudacao"),
  "ia.comportamento.apresentar_assistente_virtual": em("geral", "saudacao"),
  "ia.comportamento.informar_precos_da_base": em("geral", "respostas"),
  "ia.contexto.mensagens": em("geral", "respostas", { min: 5, max: 100, unidade: "mensagens" }),
  "ia.resposta.atraso_segundos": em("geral", "respostas", { min: 0, max: 30, unidade: "segundos" }),
  "ia.resposta.max_sequencia": em("geral", "respostas", { min: 1, max: 20, unidade: "mensagens" }),
  "ia.transferir_apos_mensagens": em("geral", "transferencia"),
  "transferencia.por_lista": em("geral", "transferencia"),
  "ia.preenchimento_automatico": em("geral", "ficha"),
  [CHAVE_LIMITE_DIARIO_DO_RESUMO]: em("geral", "ficha"),
  "ia.preenchimento_automatico.intervalo_horas": em("geral", "ficha"),
  "ia.resumo.intervalo_horas": em("geral", "ficha"),
  "automacao.comando_reset": em("geral", "comandos"),
  "automacao.comando_reset_geral": em("geral", "comandos"),
  "automacao.comando_reset_texto_confirmacao": em("geral", "comandos", { editor: "texto-longo" }),
  "funil.classificacao.habilitada": proprio("geral"),
  "funil.classificacao.inatividade_minutos": proprio("geral"),

  // Base de conhecimento
  "ia.faq": { aba: "conhecimento", editor: "faq" },

  // Distribuição
  "ia.distribuicao.por_botoes": proprio("distribuicao"),
  "ia.distribuicao.sequencial": em("distribuicao", "escolha"),
  "ia.distribuicao.atendente_vinculado": em("distribuicao", "escolha"),
  "ia.distribuicao.perguntar_preferencia": em("distribuicao", "escolha"),
  "ia.distribuicao.por_setor": em("distribuicao", "escolha"),
  "ia.distribuicao.fila_aguardando_humano": em("distribuicao", "semAtendente"),
  "ia.distribuicao.ferias_substituicao": em("distribuicao", "semAtendente"),
  "ia.distribuicao.fora_expediente": em("distribuicao", "foraExpediente", { editor: "fora-expediente" }),

  // Mensagens do sistema
  "automacao.mensagens_sistema": { aba: "sistema", editor: "mensagens" },
  "sistematicas.somente_horario_comercial": em("sistema", "envio"),
  "sistematicas.expediente": em("sistema", "envio", { editor: "expediente" }),
  "sistematicas.meta.template_nome": em("sistema", "modeloMeta"),
  "sistematicas.meta.template_idioma": em("sistema", "modeloMeta"),
  "sistematicas.meta.parametro_texto": em("sistema", "modeloMeta"),
  "avaliacao_atendimento.habilitada": leitura("sistema", "avaliacao"),
  "avaliacao_atendimento.nps_habilitado": leitura("sistema", "avaliacao"),
  "avaliacao_atendimento.nps_pergunta": leitura("sistema", "avaliacao"),
  "automacao_proativa.avaliacao.habilitada": em("sistema", "avaliacao"),
  "atendimento.resposta_avaliacao_no_finalizado": em("sistema", "avaliacao"),
  "atendimento.resposta_avaliacao_janela_minutos": em("sistema", "avaliacao"),
  "automacao_proativa.habilitada": em("sistema", "proativo"),
  "automacao_proativa.cooldown_horas": em("sistema", "proativo"),
  "automacao_proativa.teto_diario_por_lead": em("sistema", "proativo"),
  "automacao_proativa.campanha.habilitada": em("sistema", "proativo"),
  "automacao_proativa.lembrete.habilitada": em("sistema", "proativo"),
  "automacao_proativa.outro.habilitada": em("sistema", "proativo"),

  // Follow-up
  "automacao_proativa.follow_up.habilitada": em("followUp", "followUpEnvio"),
  "followup.limite_envios_por_rodada": em("followUp", "followUpEnvio"),
  "followup.encerrar_pos_followup_minutos": em("followUp", "followUpEnvio", { unidade: "minutos" }),
  "followup.janela_texto_livre_minutos": em("followUp", "followUpEnvio", { unidade: "minutos" }),
  "followup.botao_sim_titulo": em("followUp", "followUpEnvio", { max: 20 }),
  "followup.botao_nao_titulo": em("followUp", "followUpEnvio", { max: 20 }),

  // Fidelização
  "automacao_proativa.fidelizacao.habilitada": em("fidelizacao", "fidelizacaoEnvio"),
  "automacao_proativa.festiva.habilitada": em("fidelizacao", "fidelizacaoEnvio"),
  "automacao_proativa.aniversario.habilitada": em("fidelizacao", "fidelizacaoEnvio"),
  "fidelizacao.excluir_finalizados": em("fidelizacao", "fidelizacaoEnvio"),
  "fidelizacao.aniversario.habilitado": proprio("fidelizacao"),
  "fidelizacao.aniversario.mensagem": proprio("fidelizacao"),

  // Finalização
  "atendimento.finalizar_fim_expediente.habilitado": leitura("finalizacao", "encerramento"),
  "atendimento.finalizar_fim_expediente.usar_expediente": leitura("finalizacao", "encerramento"),
  "atendimento.finalizar_fim_expediente.horario": leitura("finalizacao", "encerramento"),
  "atendimento.finalizar_inativos.habilitado": leitura("finalizacao", "encerramento"),
  "atendimento.finalizar_apos_horas": leitura("finalizacao", "encerramento"),
  "atendimentos.limite_sem_resposta_minutos": leitura("finalizacao", "encerramento"),
  "atendimento.finalizacao_em_massa.limite_por_operacao": em("finalizacao", "emMassa"),
  "atendimento.finalizacao_em_massa.periodo_maximo_dias": em("finalizacao", "emMassa"),
  "atendimento.finalizacao_em_massa.lote": em("finalizacao", "emMassa"),

  // Continuam em Gestão › Configurações gerais
  "alerta.horario_cliente.inicio": fora("configuracoesGerais"),
  "alerta.horario_cliente.fim": fora("configuracoesGerais"),
  "alerta.horario_cliente.seg": fora("configuracoesGerais"),
  "alerta.horario_cliente.ter": fora("configuracoesGerais"),
  "alerta.horario_cliente.qua": fora("configuracoesGerais"),
  "alerta.horario_cliente.qui": fora("configuracoesGerais"),
  "alerta.horario_cliente.sex": fora("configuracoesGerais"),
  "alerta.horario_cliente.sab": fora("configuracoesGerais"),
  "alerta.horario_cliente.dom": fora("configuracoesGerais"),
  "presenca.automatica": fora("configuracoesGerais"),
  "gravacao_audio.duracao_maxima_segundos": fora("configuracoesGerais"),

  // Continuam em Campanhas
  "campanhas.envio_habilitado": fora("campanhas"),
  "campanhas.teto_diario_instancia": fora("campanhas"),
  "campanhas.limite_diario_padrao": fora("campanhas"),
  "campanhas.limite_meta_informado": fora("campanhas"),
  "campanhas.pausa.limiar_falha_pct": fora("campanhas"),
  "campanhas.pausa.janela_envios": fora("campanhas"),
  "campanhas.pausa.minimo_amostra": fora("campanhas"),
  "campanhas.conferencia_apos_minutos": fora("campanhas"),
  "campanhas.respondeu_janela_dias": fora("campanhas"),

  // Sobra: Avançado (sem lugar próprio ou sem leitor no código)
  "automacao.saudacao": avancado,
  "atendimento.pedido-entrada-expiracao-minutos": avancado,
  "ia.resumo.a_cada_mensagens": avancado,
  "followup.botao_sim_id": avancado,
  "followup.botao_nao_id": avancado,
  "followup.primeiro.minutos": avancado,
  "followup.segundo.minutos": avancado,
  "followup.tentativas.maximo": avancado,
  "fidelizacao.dias_sem_contato": avancado,
  "campanha.intervalo_padrao_dias": avancado,
  "anexo.tamanho_maximo_imagem_mb": avancado,
  "anexo.tamanho_maximo_audio_mb": avancado,
  "anexo.tamanho_maximo_documento_mb": avancado,
};

export function destinoDaChave(chave: string): DestinoDaChave {
  if (Object.hasOwn(MAPA_DE_CHAVES, chave)) return MAPA_DE_CHAVES[chave];
  if (chave.startsWith("clinica.")) return fora("clinica");
  return avancado;
}

const ORDEM = new Map(Object.keys(MAPA_DE_CHAVES).map((chave, indice) => [chave, indice]));

/** Parâmetros da instância que pertencem a um cartão, na ordem do mapa. Chave ausente não aparece. */
export function parametrosDoGrupo<T extends { chave: string }>(parametros: readonly T[], grupo: GrupoDeChaves): T[] {
  return parametros
    .filter((p) => destinoDaChave(p.chave).grupo === grupo)
    .sort((a, b) => (ORDEM.get(a.chave) ?? 0) - (ORDEM.get(b.chave) ?? 0));
}
