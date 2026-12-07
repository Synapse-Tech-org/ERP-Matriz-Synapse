/**
 * Domínio da Telefonia (E236).
 *
 * CONTRATO PROVISÓRIO, SUJEITO AO BACKEND. Ainda não existe endpoint `/api/v1/telefonia/*`: as
 * fontes previstas (FS PBX — CDR, extension-statistics, active-calls, registrations, ring-groups,
 * recording-url — e os webhooks da Z-API) entram num prompt próprio. Nesta etapa a única
 * implementação é a fonte de demonstração; quando o backend publicar o contrato real, estes tipos
 * mudam junto com a implementação da porta, sem reescrever componente.
 */

export type Canal = "fixo" | "whatsapp" | "interno";
/** Canais de cliente. Ligação interna (ramal ↔ ramal) fica fora das métricas de atendimento. */
export type CanalDeCliente = Exclude<Canal, "interno">;
export type Direcao = "recebida" | "feita" | "interna";

/** Exatamente o conjunto `ST` do mockup (TelefoniaV2.dc.html). */
export const STATUS_DE_CHAMADA = [
  "atendida",
  "perdida",
  "caixa_postal",
  "desistiu",
  "sem_resposta",
  "recusada",
  "interna",
  "interna_nao_atendida",
] as const;
export type StatusDaChamada = (typeof STATUS_DE_CHAMADA)[number];

/**
 * Passo do "Caminho da ligação". O texto é montado pela tela a partir do evento e dos valores;
 * `valores.espera` e `valores.duracao` vêm em segundos e a tela formata.
 */
export const EVENTOS_DO_CAMINHO = [
  "iniciada_no_crm",
  "chamando_cliente",
  "recebida_whatsapp",
  "recebida_whatsapp_video",
  "atendida_por",
  "encerrada",
  "ninguem_atendeu",
  "aguardando_retorno",
  "cliente_nao_atendeu",
  "ramal_discou",
  "atendida_no_ramal",
  "interna_nao_atendida",
  "discado_do_ramal",
  "cliente_atendeu",
  "encerrada_gravada",
  "entrou_pela_linha",
  "grupo_de_toque",
  "atendida_no_ramal_por",
  "transferida",
  "cliente_desligou",
  "sem_atendimento_em",
  "caixa_postal",
  "desistiu",
  "aguardando_retorno_curto",
  "encerrada_sem_gravacao",
  "transferida_pela_janela",
] as const;
export type EventoDoCaminho = (typeof EVENTOS_DO_CAMINHO)[number];

export type TomDoPasso = "azul" | "cinza" | "verde" | "vermelho" | "ambar" | "violeta";

export interface PassoDoCaminho {
  evento: EventoDoCaminho;
  tom: TomDoPasso;
  /** ISO 8601; `null` = ainda acontecendo ("agora"). */
  momento: string | null;
  valores: Record<string, string>;
}

export interface IdentificacaoTecnica {
  /** WhatsApp (Z-API) traz o ID da chamada; o fixo (FS PBX) traz o SIP Call-ID e o código Q.850. */
  origem: "zapi" | "fspbx";
  idDaChamada: string;
  /** Z-API: "recebida" ou "feita"; FS PBX: causa de encerramento, ex. `NORMAL_CLEARING · Q.850 16`. */
  detalhe: string;
}

export interface Chamada {
  id: string;
  canal: Canal;
  direcao: Direcao;
  contato: { nome: string; numero: string | null; ehLead: boolean; atendimentoId: string | null };
  atendente: string | null;
  ramal: string | null;
  /** Grupo de toque que recebeu a ligação, quando ninguém atendeu no fixo. */
  grupoDeToque: string | null;
  inicio: string;
  esperaSegundos: number;
  duracaoSegundos: number;
  status: StatusDaChamada;
  temGravacao: boolean;
  video: boolean;
  caminho: PassoDoCaminho[];
  identificacao: IdentificacaoTecnica;
}

export interface ListaDeChamadas {
  itens: Chamada[];
  /** Total do período no servidor; `itens` pode vir paginado. */
  total: number;
}

export interface ContagensDoRamal {
  total: number;
  recebidas: number;
  feitas: number;
  perdidas: number;
}

export interface Ramal {
  numero: string;
  posicao: string;
  usuario: string;
  registrado: boolean;
  aparelho: string;
  /** Latência do registro SIP; `null` quando offline. */
  latenciaMs: number | null;
  offlineDesde: string | null;
  contagens: ContagensDoRamal;
  faladoSegundos: number;
  mediaSegundos: number;
  recados: number;
}

export interface GrupoDeToque {
  nome: string;
  numero: string;
  modo: "simultaneo" | "sequencial";
  /** Segundos tocando antes de ir para a caixa postal (modo simultâneo). */
  toqueSegundos: number | null;
  numeroPrincipal: string | null;
  membros: string[];
}

export interface RecadoDeCaixaPostal {
  id: string;
  de: string;
  ramal: string;
  recebidoEm: string;
  duracaoSegundos: number;
  novo: boolean;
}

export interface PainelDeRamais {
  ramais: Ramal[];
  grupos: GrupoDeToque[];
  recados: RecadoDeCaixaPostal[];
}

/** Uma ligação em curso agora (active-calls do FS PBX / webhook ACCEPTED da Z-API). */
export interface LigacaoAoVivo {
  id: string;
  canal: Canal;
  quem: string;
  outro: string;
  /** Linha usada ou par de ramais, como o PBX descreve. */
  detalhe: string;
  inicio: string;
}

export interface Agora {
  aoVivo: LigacaoAoVivo[];
  linhasFixoEmUso: number;
  linhasFixoTotal: number;
  recadosNovos: number;
}

export type SituacaoDaConexao = "conectado" | "desconectado";
/** Estado da integração por canal de cliente: central FS PBX (fixo) e instância Z-API (WhatsApp). */
export type EstadoDaConexao = Record<CanalDeCliente, SituacaoDaConexao>;

export interface MetricasDoCanal {
  /** Ligações de clientes (recebidas + feitas). */
  total: number;
  recebidas: number;
  feitas: number;
  /** Recebidas que alguém atendeu. */
  atendidas: number;
  perdidas: number;
  conversaMediaSegundos: number;
  esperaMediaSegundos: number;
  gravadas: number;
  /** `null` quando o canal não tem vídeo (fixo). */
  videos: number | null;
}

/** Variação contra o período anterior equivalente. */
export interface Variacao {
  totalPercentual: number;
  atendimentoPontos: number;
  perdidas: number;
  conversaSegundos: number;
  esperaSegundos: number;
}

export type UnidadeDaSerie = "hora" | "dia" | "mes";

export interface PontoDaSerie {
  /** Início do intervalo (ISO local `YYYY-MM-DD` ou `YYYY-MM-DDTHH`). */
  inicio: string;
  fixoAtendidas: number;
  fixoPerdidas: number;
  whatsappAtendidas: number;
  whatsappPerdidas: number;
}

export interface SerieDeLigacoes {
  unidade: UnidadeDaSerie;
  pontos: PontoDaSerie[];
}

export interface HoraDeOcupacao {
  hora: number;
  /** Maior número de linhas fixas em uso ao mesmo tempo nessa hora. */
  pico: number;
  /** Ligações de clientes que encontraram todas as linhas ocupadas. */
  bloqueios: number;
}

export interface OcupacaoDasLinhas {
  capacidade: number;
  horas: HoraDeOcupacao[];
  /** Parte do expediente com todas as linhas em uso ao mesmo tempo. */
  percentualDoExpedienteLotado: number;
  ocupacaoMediaPercentual: number;
  linhasMediasEmUso: number;
}

export interface DesempenhoDoAtendente {
  id: string;
  nome: string;
  ramal: string;
  fixo: number;
  whatsapp: number;
  perdidas: number;
  faladoSegundos: number;
}

export interface RetornoPendente {
  id: string;
  canal: CanalDeCliente;
  nome: string | null;
  numero: string;
  ehLead: boolean;
  nota: string;
  perdidaEm: string;
}

export interface PainelDaTelefonia {
  metricas: Record<CanalDeCliente, MetricasDoCanal>;
  variacao: Variacao;
  serie: SerieDeLigacoes;
  ocupacao: OcupacaoDasLinhas;
  atendentes: DesempenhoDoAtendente[];
  retornos: RetornoPendente[];
}

/**
 * Quem a janela de ligação deve chamar. `canal: "interno"` com `ramal` = ligação entre ramais;
 * fixo ou WhatsApp = ligação para cliente, e quem escolhe a linha é o CRM, não o atendente.
 */
export interface AlvoDaLigacao {
  nome: string;
  numero: string | null;
  canal: Canal;
  ramal: string | null;
  ehLead: boolean;
  /** Lead da agenda, quando a ligação sai de um contato conhecido. */
  leadId?: string | null;
  /** Empresa do contato ou função do ramal ("Comercial"), para a segunda linha. */
  descricao?: string | null;
}

/** Status de um colega na aba Equipe e na lista de transferência (registrations do FS PBX). */
export type SituacaoDoRamal = "disponivel" | "em_ligacao" | "offline" | "grupo";

export interface MembroDaEquipe {
  ramal: string;
  nome: string;
  /** Posição do ramal ("Comercial") ou, num grupo de toque, como ele toca. */
  funcao: string;
  situacao: SituacaoDoRamal;
}

/** Resultado de uma ligação na lista Recentes da janela. */
export type ResultadoRecente = "feita" | "recebida" | "perdida";

export interface LigacaoRecente {
  id: string;
  canal: Canal;
  resultado: ResultadoRecente;
  nome: string;
  numero: string | null;
  ramal: string | null;
  leadId: string | null;
  descricao: string | null;
  inicio: string;
  /** `null` quando ninguém atendeu. */
  duracaoSegundos: number | null;
}

/**
 * Modo de gravação da instância (Gestão › Configurações gerais, PR 4):
 * livre = começa gravando e o atendente pode pausar; obrigatória = travada; manual = começa sem
 * gravar e o atendente liga; desligada = sem gravação.
 */
export type ModoDeGravacao = "livre" | "obrigatoria" | "manual" | "desligada";

/**
 * Regras de gravação da Gestão (GestaoV2.dc.html:739-755). O modo sai dos três interruptores; os
 * canais dizem em quais linhas a regra vale. Contrato provisório, sujeito ao backend.
 */
export interface ConfiguracaoDeGravacao {
  gravarPorPadrao: boolean;
  /** Só conta com `gravarPorPadrao`: ligado = livre, desligado = obrigatória. */
  atendentePodeDesligar: boolean;
  /** Só conta sem `gravarPorPadrao`: ligado = manual, desligado = desligada. */
  atendentePodeGravar: boolean;
  canais: Record<CanalDeCliente, boolean>;
}

export interface Softphone {
  /** Ramal do usuário logado no softphone do CRM. */
  ramal: string;
  modoDeGravacao: ModoDeGravacao;
}
