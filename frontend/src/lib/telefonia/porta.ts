import type { Periodo } from "./periodo";
import type { ControleDeChamada } from "./controle-de-chamada";
import type {
  Agora,
  ConfiguracaoDeGravacao,
  EstadoDaConexao,
  LigacaoRecente,
  ListaDeChamadas,
  MembroDaEquipe,
  PainelDaTelefonia,
  PainelDeRamais,
  Softphone,
} from "./tipos";

export interface GravacaoSalva {
  configuracao: ConfiguracaoDeGravacao;
  persistida: boolean;
}

/**
 * Porta da Telefonia: a tela inteira consome só esta interface, nunca fixtures. Hoje a única
 * implementação é a de demonstração (`./demonstracao`); a fonte real (FS PBX + Z-API pelo backend
 * do CRM) entra trocando a implementação devolvida por `carregarFonteDeTelefonia`.
 */
export interface FonteDeTelefonia {
  readonly modo: "demonstracao" | "real";
  /**
   * `true` quando não há áudio de verdade: o player só anima o progresso pelo relógio local.
   * A fonte real devolve `false` e o player toca a URL num elemento de áudio.
   */
  readonly simulaReproducao: boolean;
  /** Ligações em curso. Sem polling: a fonte real deve atualizar o cache por push (STOMP). */
  obterAgora(): Promise<Agora>;
  /** Se a central (fixo) e o WhatsApp estão ligados ao CRM agora. Atualização por push, como o "Agora". */
  obterConexao(): Promise<EstadoDaConexao>;
  obterPainel(periodo: Periodo, hoje: Date): Promise<PainelDaTelefonia>;
  listarChamadas(periodo: Periodo, hoje: Date): Promise<ListaDeChamadas>;
  obterRamais(periodo: Periodo, hoje: Date): Promise<PainelDeRamais>;
  /**
   * URL nova a cada play (recording-url do FS PBX expira em 10 minutos). Quem chama nunca guarda
   * nem reaproveita o valor devolvido.
   */
  obterUrlDaGravacao(gravacaoId: string): Promise<string>;
  /** Ramal do usuário e modo de gravação que a janela de ligação aplica. */
  obterSoftphone(): Promise<Softphone>;
  /** Regras de Gestão › Configurações gerais › "Ligações e gravação". */
  obterConfiguracaoDeGravacao(): Promise<ConfiguracaoDeGravacao>;
  /**
   * Aplica as regras e devolve se ficaram guardadas na instância. A demonstração devolve
   * `persistida: false`: a regra vale só nesta aba e a tela nunca pode dizer "Salvo".
   */
  salvarConfiguracaoDeGravacao(configuracao: ConfiguracaoDeGravacao): Promise<GravacaoSalva>;
  /** Colegas para ligar e transferir, com o status do registro de cada ramal. */
  listarEquipe(): Promise<MembroDaEquipe[]>;
  /** Últimas ligações do usuário, da mais nova para a mais antiga. */
  listarRecentes(): Promise<LigacaoRecente[]>;
}

/**
 * Controle da chamada (discar, desligar, mudo, espera, DTMF, transferir, gravar). Hoje só existe a
 * simulação local; a real fala com o backend do CRM, que fala com a central — nunca SIP/WebRTC
 * no navegador. Também por `import()` dinâmico.
 */
export async function carregarControleDeChamada(): Promise<ControleDeChamada> {
  const modulo = await import("./demonstracao-chamada");
  return modulo.criarControleDeDemonstracao();
}

/** Carregada por `import()` dinâmico: as fixtures ficam fora do bundle principal. */
export async function carregarFonteDeTelefonia(): Promise<FonteDeTelefonia> {
  const modulo = await import("./demonstracao");
  return modulo.criarFonteDeDemonstracao();
}
