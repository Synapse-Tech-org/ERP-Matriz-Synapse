import type { PedidoMensagem } from "../../followup/contratos.js";
import type { ListaConversa } from "../envio-lista.js";
import type { RegistrarDecisaoConversa } from "../decisoes.js";
import {
  opcoesTransferencia, prefixoIndisponivelEsse, prefixoIndisponivelOutro, type Atendente,
} from "./opcoes-transferencia.js";

// E250 — lista de atendentes que tambem mostra quem esta indisponivel.

export type PoliticaAtendenteIndisponivel = "OBRIGATORIO" | "NAO_OBRIGATORIO" | "ESCOLHA";

/** Atendente da lista enviada ao cliente. `equipe` (so disponiveis) continua sendo a unica base de rodizio e de contagem. */
export interface AtendenteListavel extends Atendente { disponivel: boolean }

export interface RegraListaIndisponivel {
  /** So e verdadeiro com a lista ligada e `so_disponiveis` explicitamente "false". */
  incluirIndisponiveis: boolean;
  politica: PoliticaAtendenteIndisponivel;
}

const POLITICAS: readonly PoliticaAtendenteIndisponivel[] = ["OBRIGATORIO", "NAO_OBRIGATORIO", "ESCOLHA"];
const CHAVE_SO_DISPONIVEIS = "ia.distribuicao.lista.so_disponiveis";
const CHAVE_POLITICA = "ia.distribuicao.lista.atendente_indisponivel";
export const TITULO_OUTRO_DISPONIVEL = "Atendente disponível";
export const TITULO_ESSE_ATENDENTE = "Quero esse atendente";
export const TEXTO_PADRAO_PERGUNTA = "{atendente} não está disponível agora, mas temos outros atendentes disponíveis. Como prefere continuar?";

export function lerRegraListaIndisponivel(parametros: readonly Record<string, unknown>[], porLista: boolean): RegraListaIndisponivel {
  const valor = (chave: string) => parametros.find(p => p.chave === chave)?.valor;
  const politica = POLITICAS.find(p => p === valor(CHAVE_POLITICA)) ?? "ESCOLHA";
  return { incluirIndisponiveis: porLista && valor(CHAVE_SO_DISPONIVEIS) === "false", politica };
}

/** Disponivel primeiro (ordem do CRM preservada dentro de cada grupo): o WhatsApp corta em 10 linhas. */
export function ordenarDisponiveisPrimeiro(itens: readonly AtendenteListavel[]): AtendenteListavel[] {
  return [...itens.filter(a => a.disponivel), ...itens.filter(a => !a.disponivel)];
}

type Acao = "OUTRO" | "ESSE";
type Botoes = NonNullable<PedidoMensagem["botoes"]>;
interface Equipe { equipe: readonly Atendente[]; listaCompleta: readonly AtendenteListavel[]; porLista: boolean }
type EntradaClique = { opcaoId: string };

export interface ContextoIndisponivel {
  segredo: string;
  escopo: readonly string[];
  agora: number;
  atendimento: string;
  telefone: string;
  registrar: RegistrarDecisaoConversa | undefined;
  /** Config e equipe lidas no momento do clique, nunca reaproveitadas da lista. */
  consultar(): Promise<Equipe & { politica: PoliticaAtendenteIndisponivel; incluirIndisponiveis: boolean }>;
  /** Mensagem do CRM para ATENDENTE_ESCOLHIDO_INDISPONIVEL (variaveis nome e atendente); null = sem mensagem ativa. */
  prepararPergunta(atendente: string): Promise<{ texto: string } | null>;
  /** Transferencia comum do turno (`destino` null = proximo humano sequencial, com fila e "ninguem disponivel"). */
  transferir(destino: string | null, equipe: readonly Atendente[], porLista: boolean): Promise<void>;
  finalizar(): Promise<string>;
  indisponivel(): Promise<string>;
  enviar(texto: string, interativo: ListaConversa | { botoes: PedidoMensagem["botoes"] }, aposAceite: () => Promise<void>): Promise<unknown>;
  temBotoes: boolean;
  temLista: boolean;
  /** Leva o resumo do chatbot guardado para o id da opcao clicada para os novos ids. */
  levarInformacoes(origem: string, novas: readonly { id: string }[]): Promise<void>;
}

export function criarFluxoIndisponivel(ctx: ContextoIndisponivel) {
  const outro = opcoesTransferencia(ctx.segredo, [...ctx.escopo, "indisponivel"], ctx.agora, prefixoIndisponivelOutro);
  const esse = opcoesTransferencia(ctx.segredo, [...ctx.escopo, "indisponivel"], ctx.agora, prefixoIndisponivelEsse);
  const rodizio = async (equipe: readonly Atendente[]) => {
    ctx.registrar?.("LISTA_INDISPONIVEL_REDIRECIONADO_PARA_DISPONIVEL");
    await ctx.transferir(null, equipe, false);
    return ctx.finalizar();
  };
  const mesmoAssim = async (destino: string, lista: readonly AtendenteListavel[]) => {
    ctx.registrar?.("LISTA_INDISPONIVEL_TRANSFERIDO_MESMO_ASSIM");
    // O CRM aceita destino offline explicito; a lista completa deixa o turno reconhecer o destino.
    await ctx.transferir(destino, lista, true);
    return ctx.finalizar();
  };
  const perguntar = async (escolhido: AtendenteListavel, clique: EntradaClique) => {
    const mensagem = await ctx.prepararPergunta(escolhido.nome).catch(() => null);
    const texto = mensagem?.texto ?? TEXTO_PADRAO_PERGUNTA.replace("{atendente}", escolhido.nome);
    const botoes: Botoes = [{ id: outro.emitir(escolhido.usuarioId), titulo: TITULO_OUTRO_DISPONIVEL },
      { id: esse.emitir(escolhido.usuarioId), titulo: TITULO_ESSE_ATENDENTE }];
    const interativo = ctx.temBotoes ? { botoes } : {
      texto, titulo: "Opções", botao: "Ver opções", opcoes: botoes,
    };
    await ctx.enviar(texto, interativo, () => ctx.levarInformacoes(clique.opcaoId, botoes));
    ctx.registrar?.("LISTA_INDISPONIVEL_PERGUNTA_ENVIADA");
    return "LISTA_INDISPONIVEL_PERGUNTA_ENVIADA";
  };

  return {
    ehBotao: (id: string) => id.startsWith(prefixoIndisponivelOutro) || id.startsWith(prefixoIndisponivelEsse),

    /** Cliente tocou em alguem da lista que o CRM devolveu como indisponivel (config e equipe ja relidas). */
    async aoEscolherIndisponivel(escolhido: AtendenteListavel, clique: EntradaClique, estado: Equipe,
      politica: PoliticaAtendenteIndisponivel) {
      ctx.registrar?.("LISTA_ATENDENTE_INDISPONIVEL_ESCOLHIDO");
      if (politica === "OBRIGATORIO") return mesmoAssim(escolhido.usuarioId, estado.listaCompleta);
      if (politica === "ESCOLHA" && estado.equipe.length && (ctx.temBotoes || ctx.temLista))
        return perguntar(escolhido, clique);
      // Sem outra pessoa, perguntar seria falso; sem canal interativo, nao ha como perguntar.
      return rodizio(estado.equipe);
    },

    /** Clique em um dos dois botoes (origem "botao" ou "lista"). */
    async aoClicarBotao(opcaoId: string) {
      const acao: Acao = opcaoId.startsWith(prefixoIndisponivelOutro) ? "OUTRO" : "ESSE";
      const destino = (acao === "OUTRO" ? outro : esse).resolver(opcaoId);
      if (!destino) return "LISTA_INDISPONIVEL_OPCAO_INVALIDA_OU_EXPIRADA";
      const estado = await ctx.consultar();
      if (!estado.porLista) return "MODO_LISTA_DESLIGADO";
      if (acao === "OUTRO") return rodizio(estado.equipe);
      if (estado.equipe.some(a => a.usuarioId === destino)) {
        await ctx.transferir(destino, estado.equipe, true);
        return ctx.finalizar();
      }
      const ainda = estado.listaCompleta.find(a => a.usuarioId === destino);
      return ainda ? mesmoAssim(destino, estado.listaCompleta) : ctx.indisponivel();
    },
  };
}
