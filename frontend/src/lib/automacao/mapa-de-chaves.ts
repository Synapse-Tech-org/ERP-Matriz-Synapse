/**
 * Fonte única do roteamento das chaves de `configuracao_automacao` na Automação (layout V2): em que aba
 * e cartão cada uma aparece. O tipo do controle vem do próprio parâmetro (`tipo`); aqui só entra o que
 * o banco não sabe (editor próprio, texto longo, limites que a automação impõe e o CRM não guarda).
 *
 * Chave que não está neste mapa cai em "Avançado". Rótulo e ajuda ficam no catálogo de textos
 * (`automacao.v2.chaves`), nunca aqui.
 */

export const ABAS_COM_CHAVES = [
  "personalidade", "geral", "conhecimento", "distribuicao", "sistema", "envio", "followUp", "fidelizacao", "avancado",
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
  /** Tem desenho próprio dentro da aba (perfil, regras, parâmetros avançados, triagem, funil, aniversário). */
  | "proprio"
  /** Mostrada em leitura, com link para a tela que edita. */
  | "leitura";

export type GrupoDeChaves =
  | "perfil" | "regras" | "parametros"
  | "comandos"
  | "escolha" | "semAtendente" | "foraExpediente"
  | "envio" | "modeloMeta" | "avaliacao" | "proativo"
  | "followUpEnvio" | "fidelizacaoEnvio";

/** Grupos desenhados pelo cartão genérico; os da Personalidade têm desenho próprio. */
export type GrupoDeCartao = Exclude<GrupoDeChaves, "perfil" | "regras" | "parametros">;

export interface DestinoDaChave {
  /** `null`: a chave é de outra tela e não aparece na Automação. */
  aba: AbaDeChave | null;
  editor: Editor;
  grupo?: GrupoDeChaves;
  outraTela?: OutraTela;
  /** Ninguém mais lê a chave: ela não aparece em tela nenhuma. */
  aposentada?: true;
  /** Vazio é um valor válido: a automação segue usando o do próprio painel. */
  aceitaVazio?: true;
  min?: number;
  max?: number;
  unidade?: string;
}

/** Nome fixado pela automação, que lê esta chave; por isso destoa do prefixo `ia.resumo.*`. */
export const CHAVE_LIMITE_DIARIO_DO_RESUMO = "resumo.limite_diario";

const em = (aba: AbaDeChave, grupo: GrupoDeChaves, extra: Partial<DestinoDaChave> = {}): DestinoDaChave =>
  ({ aba, grupo, editor: "generico", ...extra });
const proprio = (aba: AbaDeChave, grupo?: GrupoDeChaves, extra: Partial<DestinoDaChave> = {}): DestinoDaChave =>
  ({ aba, ...(grupo && { grupo }), editor: "proprio", ...extra });
const leitura = (aba: AbaDeChave, grupo: GrupoDeChaves): DestinoDaChave =>
  ({ aba, grupo, editor: "leitura", outraTela: "configuracoesGerais" });
const fora = (outraTela: OutraTela): DestinoDaChave => ({ aba: null, editor: "generico", outraTela });
const aposentada: DestinoDaChave = { aba: null, editor: "generico", aposentada: true };
const avancado: DestinoDaChave = { aba: "avancado", editor: "generico" };

/** A ordem das entradas é a ordem em que aparecem dentro de cada cartão. */
export const MAPA_DE_CHAVES: Readonly<Record<string, DestinoDaChave>> = {
  // Personalidade: quem é a assistente, o que ela faz e os limites técnicos
  "ia.perfil.nome": proprio("personalidade", "perfil", { max: 100, aceitaVazio: true }),
  "ia.perfil.tom": proprio("personalidade", "perfil", { aceitaVazio: true }),
  "ia.perfil.tamanho": proprio("personalidade", "perfil", { aceitaVazio: true }),
  "ia.perfil.instrucoes": proprio("personalidade", "perfil", { max: 4000, aceitaVazio: true }),
  "ia.saudacao.habilitada": proprio("personalidade", "regras"),
  "ia.comportamento.apresentar_assistente_virtual": proprio("personalidade", "regras"),
  "ia.comportamento.informar_precos_da_base": proprio("personalidade", "regras"),
  "ia.transferir_apos_mensagens": proprio("personalidade", "regras"),
  "ia.preenchimento_automatico": proprio("personalidade", "regras"),
  [CHAVE_LIMITE_DIARIO_DO_RESUMO]: proprio("personalidade", "regras"),
  "ia.contexto.mensagens": proprio("personalidade", "parametros", { min: 5, max: 100, unidade: "mensagens" }),
  "ia.resposta.atraso_segundos": proprio("personalidade", "parametros", { min: 0, max: 30, unidade: "segundos" }),
  "ia.resposta.max_sequencia": proprio("personalidade", "parametros", { min: 1, max: 20, unidade: "mensagens" }),
  "ia.preenchimento_automatico.intervalo_horas": proprio("personalidade", "parametros"),
  "ia.resumo.intervalo_horas": proprio("personalidade", "parametros"),

  // Funil e comandos (a chave geral da automação fica no resumo lateral, visível em toda aba)
  "automacao.habilitada": proprio("geral"),
  "automacao.comando_reset": em("geral", "comandos"),
  "automacao.comando_reset_geral": em("geral", "comandos"),
  "automacao.comando_reset_texto_confirmacao": em("geral", "comandos", { editor: "texto-longo" }),
  "funil.classificacao.habilitada": proprio("geral"),
  "funil.classificacao.inatividade_minutos": proprio("geral"),

  // Base de conhecimento
  "ia.faq": { aba: "conhecimento", editor: "faq" },

  // Distribuição
  "transferencia.por_lista": proprio("distribuicao"),
  "ia.distribuicao.por_botoes": proprio("distribuicao"),
  "ia.distribuicao.lista.so_disponiveis": proprio("distribuicao"),
  "ia.distribuicao.lista.atendente_indisponivel": proprio("distribuicao"),
  "ia.distribuicao.sequencial": em("distribuicao", "escolha"),
  "ia.distribuicao.atendente_vinculado": em("distribuicao", "escolha"),
  "ia.distribuicao.perguntar_preferencia": em("distribuicao", "escolha"),
  "ia.distribuicao.por_setor": em("distribuicao", "escolha"),
  "ia.distribuicao.fila_aguardando_humano": em("distribuicao", "semAtendente"),
  "ia.distribuicao.fora_expediente": em("distribuicao", "foraExpediente", { editor: "fora-expediente" }),

  // Mensagens do sistema
  "automacao.mensagens_sistema": { aba: "sistema", editor: "mensagens" },

  // Regras de envio
  "sistematicas.somente_horario_comercial": em("envio", "envio"),
  "sistematicas.expediente": em("envio", "envio", { editor: "expediente" }),
  "sistematicas.meta.template_nome": em("envio", "modeloMeta"),
  "sistematicas.meta.template_idioma": em("envio", "modeloMeta"),
  "sistematicas.meta.parametro_texto": em("envio", "modeloMeta"),
  "avaliacao_atendimento.habilitada": leitura("envio", "avaliacao"),
  "avaliacao_atendimento.nps_habilitado": leitura("envio", "avaliacao"),
  "avaliacao_atendimento.nps_pergunta": leitura("envio", "avaliacao"),
  "automacao_proativa.avaliacao.habilitada": em("envio", "avaliacao"),
  "atendimento.resposta_avaliacao_no_finalizado": em("envio", "avaliacao"),
  "atendimento.resposta_avaliacao_janela_minutos": em("envio", "avaliacao"),
  "automacao_proativa.habilitada": em("envio", "proativo"),
  "automacao_proativa.cooldown_horas": em("envio", "proativo"),
  "automacao_proativa.teto_diario_por_lead": em("envio", "proativo"),
  "automacao_proativa.campanha.habilitada": em("envio", "proativo"),
  "automacao_proativa.lembrete.habilitada": em("envio", "proativo"),
  "automacao_proativa.outro.habilitada": em("envio", "proativo"),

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
  "atendimento.finalizar_fim_expediente.habilitado": fora("configuracoesGerais"),
  "atendimento.finalizar_fim_expediente.usar_expediente": fora("configuracoesGerais"),
  "atendimento.finalizar_fim_expediente.horario": fora("configuracoesGerais"),
  "atendimento.finalizar_inativos.habilitado": fora("configuracoesGerais"),
  "atendimento.finalizar_apos_horas": fora("configuracoesGerais"),
  "atendimentos.limite_sem_resposta_minutos": fora("configuracoesGerais"),
  "atendimento.finalizacao_em_massa.limite_por_operacao": fora("configuracoesGerais"),
  "atendimento.finalizacao_em_massa.periodo_maximo_dias": fora("configuracoesGerais"),
  "atendimento.finalizacao_em_massa.lote": fora("configuracoesGerais"),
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

  // As férias valem sempre; a chave só existe no banco para permitir rollback da aplicação.
  "ia.distribuicao.ferias_substituicao": aposentada,

  // Sobra: Avançado (sem lugar próprio ou sem leitor no código)
  "automacao.saudacao": avancado,
  // Editada no painel da automação; vazio quer dizer "nenhum setor".
  "ia.distribuicao.setor_do_vinculo": { ...avancado, aceitaVazio: true },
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
