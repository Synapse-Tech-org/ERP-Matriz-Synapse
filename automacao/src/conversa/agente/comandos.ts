import textos from "./textos.json" with { type: "json" };

export type ParametrosConversa = readonly Record<string, unknown>[];
const CHAVE_RESET = "automacao.comando_reset";
const CHAVE_RESET_GERAL = "automacao.comando_reset_geral";
const CHAVE_CONFIRMACAO = "automacao.comando_reset_texto_confirmacao";

function parametro(parametros: ParametrosConversa, chave: string) {
  const itens = parametros.filter(p => p.chave === chave);
  if (itens.length > 1 || (itens.length === 1 && typeof itens[0]?.valor !== "string"))
    throw new Error("CONFIGURACAO_RESET_INVALIDA");
  return (itens[0]?.valor as string | undefined)?.trim() ?? "";
}

export function identificarComando(entrada: string, parametros: ParametrosConversa) {
  const texto = entrada.trim().toLowerCase();
  // O CRM da prioridade ao reset geral. Este piloto nao executa esse comando.
  if (texto && texto === parametro(parametros, CHAVE_RESET_GERAL).toLowerCase()) return { tipo:"ignorado" } as const;
  if (texto && texto === parametro(parametros, CHAVE_RESET).toLowerCase())
    return { tipo:"reset", confirmacao:parametro(parametros, CHAVE_CONFIRMACAO) || textos.confirmacaoReset } as const;
  if (texto === "#sair") return { tipo:"sair" } as const;
  return { tipo:texto.startsWith("#") ? "ignorado" : "mensagem" } as const;
}
