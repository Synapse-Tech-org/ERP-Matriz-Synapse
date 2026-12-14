/**
 * `automacao.mensagens_sistema`: array JSON de `{ chave, texto, ativo }`. Validação igual à do
 * `ConteudoDoAgente` (todo item, ativo ou não, precisa de chave aceita, única, e texto).
 *
 * Catálogo levantado nas chamadas de `prepararMensagemSistema`/`prepararMensagem` da automação
 * (branches `codex/frontend-automacao-hml` e `codex/disbrel-diagnostico-turno`, 13/12/2026).
 */
import { ehObjeto, lerArrayJson, textoPreenchido, type Leitura } from "./conteudo-faq";

export type ItemMensagem = Record<string, unknown> & { chave: string; texto: string; ativo: boolean };

export const VARIAVEIS_DE_MENSAGEM = ["nome", "atendente", "horario", "nota"] as const;
export type VariavelDeMensagem = (typeof VARIAVEIS_DE_MENSAGEM)[number];

export type ChaveDeEvento =
  | "TRANSFERENCIA_PARA_ATENDENTE" | "FORA_DO_EXPEDIENTE" | "SEM_ATENDENTES_DISPONIVEIS"
  | "PEDIDO_DE_AVALIACAO" | "AGRADECIMENTO_PELA_AVALIACAO"
  | ChaveDaFila;

/** Só a automação com fila de espera usa; sem mensagem ativa, ela envia um texto padrão. */
export type ChaveDaFila =
  | "TRANSFERENCIA_INDISPONIVEL" | "TRANSFERENCIA_AGUARDANDO_ATENDENTE" | "TRANSFERENCIA_AGUARDANDO_FORA_EXPEDIENTE";

export interface EventoDeMensagem {
  chave: ChaveDeEvento;
  /** O que a automação preenche neste evento; usar outra variável faz o envio falhar. */
  variaveis: readonly VariavelDeMensagem[];
  limite: number;
  temTextoPadrao?: boolean;
  /** Sem o nome do contato, a automação troca pelo texto padrão em vez de falhar. */
  semNomeUsaPadrao?: boolean;
}

/** Corpo de mensagem de texto do WhatsApp; com botões, o provedor aceita menos. */
const LIMITE_TEXTO = 4096;
const LIMITE_COM_BOTOES = 1024;

export const EVENTOS_DE_MENSAGEM: readonly EventoDeMensagem[] = [
  { chave: "TRANSFERENCIA_PARA_ATENDENTE", variaveis: ["nome", "atendente"], limite: LIMITE_TEXTO },
  { chave: "FORA_DO_EXPEDIENTE", variaveis: ["nome", "horario"], limite: LIMITE_TEXTO },
  { chave: "SEM_ATENDENTES_DISPONIVEIS", variaveis: ["nome"], limite: LIMITE_TEXTO },
  { chave: "PEDIDO_DE_AVALIACAO", variaveis: [], limite: LIMITE_COM_BOTOES },
  { chave: "AGRADECIMENTO_PELA_AVALIACAO", variaveis: ["nota", "nome"], limite: LIMITE_TEXTO },
  { chave: "TRANSFERENCIA_INDISPONIVEL", variaveis: ["nome"], limite: LIMITE_TEXTO, temTextoPadrao: true, semNomeUsaPadrao: true },
  { chave: "TRANSFERENCIA_AGUARDANDO_ATENDENTE", variaveis: ["nome"], limite: LIMITE_TEXTO, temTextoPadrao: true },
  { chave: "TRANSFERENCIA_AGUARDANDO_FORA_EXPEDIENTE", variaveis: ["nome"], limite: LIMITE_TEXTO, temTextoPadrao: true },
];

/** Tudo o que o backend aceita gravar (`ConteudoDoAgente.TipoMensagem`), usado pela automação ou não. */
export const CHAVES_ACEITAS_PELO_CRM: readonly string[] = [
  "BOAS_VINDAS", "FORA_DO_EXPEDIENTE", "FERIADO", "TRANSFERENCIA_PARA_ATENDENTE", "SEM_ATENDENTES_DISPONIVEIS",
  "AVISO_DE_DEMORA", "APRESENTACAO_DO_ATENDENTE", "FINALIZACAO_DO_ATENDIMENTO", "ENCERRAMENTO_POR_INATIVIDADE",
  "PEDIDO_DE_AVALIACAO", "AGRADECIMENTO_PELA_AVALIACAO",
  "TRANSFERENCIA_INDISPONIVEL", "TRANSFERENCIA_AGUARDANDO_ATENDENTE", "TRANSFERENCIA_AGUARDANDO_FORA_EXPEDIENTE",
];

export function eDaFila(chave: ChaveDeEvento): chave is ChaveDaFila {
  return EVENTOS_DE_MENSAGEM.some((evento) => evento.chave === chave && evento.temTextoPadrao);
}

export function eventoDaChave(chave: string): EventoDeMensagem | undefined {
  return EVENTOS_DE_MENSAGEM.find((evento) => evento.chave === chave);
}

export function lerMensagens(valor: string): Leitura<ItemMensagem> {
  const lista = lerArrayJson(valor);
  if (!lista.valido) return lista;
  const chaves = new Set<string>();
  for (const [posicao, item] of lista.itens.entries()) {
    if (!ehObjeto(item) || typeof item.ativo !== "boolean") return { valido: false, motivo: "itemSemAtivo", posicao };
    if (!textoPreenchido(item.chave)) return { valido: false, motivo: "semChave", posicao };
    if (!CHAVES_ACEITAS_PELO_CRM.includes(item.chave)) return { valido: false, motivo: "chaveDesconhecida", posicao };
    if (chaves.has(item.chave)) return { valido: false, motivo: "chaveDuplicada", posicao };
    chaves.add(item.chave);
    if (!textoPreenchido(item.texto)) return { valido: false, motivo: "semTexto", posicao };
  }
  return { valido: true, itens: lista.itens as ItemMensagem[] };
}

export function escreverMensagens(itens: readonly ItemMensagem[]): string {
  return JSON.stringify(itens);
}

/** Altera o item do evento no lugar; evento ainda não cadastrado entra no fim da lista. */
export function gravarMensagem(itens: readonly ItemMensagem[], chave: string, mudanca: { texto?: string; ativo?: boolean }): ItemMensagem[] {
  if (itens.some((item) => item.chave === chave)) {
    return itens.map((item) => (item.chave === chave ? { ...item, ...mudanca } : item));
  }
  return [...itens, { chave, texto: mudanca.texto ?? "", ativo: mudanca.ativo ?? false }];
}

/** Itens gravados que a automação não usa hoje: aparecem em "Outras mensagens" e são preservados. */
export function outrasMensagens(itens: readonly ItemMensagem[]): ItemMensagem[] {
  return itens.filter((item) => !eventoDaChave(item.chave));
}

// Mesma expressão da automação: `{{variavel}}`, `{variavel}` e `[atendente]`.
const MARCADORES = /\{\{([a-zA-Z_][a-zA-Z0-9_]*)\}\}|\{([a-zA-Z_][a-zA-Z0-9_]*)\}|\[(atendente)\]/g;

export function variaveisUsadas(texto: string): string[] {
  return [...new Set([...texto.matchAll(MARCADORES)].map((m) => m[1] ?? m[2] ?? m[3]))];
}

export function variaveisNaoFornecidas(texto: string, fornecidas: readonly string[]): string[] {
  return variaveisUsadas(texto).filter((variavel) => !fornecidas.includes(variavel));
}

export function preverMensagem(texto: string, amostras: Readonly<Record<string, string>>): string {
  return texto.replace(MARCADORES, (marcador, duplas?: string, simples?: string, colchetes?: string) => {
    const nome = duplas ?? simples ?? colchetes ?? "";
    return Object.hasOwn(amostras, nome) ? amostras[nome] : marcador;
  });
}
