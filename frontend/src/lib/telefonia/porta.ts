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
 * Controle da chamada (discar, desligar, mudo, espera, DTMF, transferir, gravar), sempre por
 * `import()` dinâmico. Com `real` (flag `telefonia` + capacidade `telefonia.ligar`), pede a credencial
 * do ramal do usuário e devolve o softphone SIP no navegador (E239); 404 `SEM_RAMAL` e 503
 * `TELEFONIA_NAO_CONFIGURADA` rejeitam com `SoftphoneIndisponivel` — a janela mostra o estado e nunca
 * cai na demonstração. Sem `real`, devolve a simulação local de sempre.
 */
export async function carregarControleDeChamada(opcoes: { real?: boolean } = {}): Promise<ControleDeChamada> {
  if (!opcoes.real) {
    const modulo = await import("./demonstracao-chamada");
    return modulo.criarControleDeDemonstracao();
  }
  const { buscarCredencialDoSoftphone } = await import("./sip/credencial");
  const credencial = await buscarCredencialDoSoftphone();
  const [jssip, real, abaUnica, toque] = await Promise.all([
    import("jssip"),
    import("./sip/controle-real"),
    import("./sip/aba-unica"),
    import("./sip/toque"),
  ]);
  return real.criarControleReal(credencial, {
    jssip: moduloPadrao(jssip),
    buscarCredencial: buscarCredencialDoSoftphone,
    eleicao: abaUnica.criarEleicaoDaAba(),
    toque: toque.criarToque(),
    criarAudio: () => new Audio(),
    janela: window,
  });
}

/** O JsSIP é CommonJS: conforme o empacotador, o `import()` devolve o módulo direto ou em `default`. */
function moduloPadrao<T extends object>(modulo: T | { default: T }): T {
  return "default" in modulo && modulo.default ? modulo.default : (modulo as T);
}

/** Carregada por `import()` dinâmico: as fixtures ficam fora do bundle principal. */
export async function carregarFonteDeTelefonia(): Promise<FonteDeTelefonia> {
  const modulo = await import("./demonstracao");
  return modulo.criarFonteDeDemonstracao();
}
