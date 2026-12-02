import type { Periodo } from "./periodo";
import type { Agora, EstadoDaConexao, ListaDeChamadas, PainelDaTelefonia, PainelDeRamais } from "./tipos";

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
}

/** Carregada por `import()` dinâmico: as fixtures ficam fora do bundle principal. */
export async function carregarFonteDeTelefonia(): Promise<FonteDeTelefonia> {
  const modulo = await import("./demonstracao");
  return modulo.criarFonteDeDemonstracao();
}
