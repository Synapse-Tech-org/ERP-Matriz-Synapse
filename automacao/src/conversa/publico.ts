import { carregarRestricaoNumeros } from "../compartilhado/restricao-numeros.js";
import { telefone as telefoneValido } from "./json.js";

// null libera numeros validos. Um conjunto vazio nunca equivale a publico aberto.
export type PublicoConversa = ReadonlySet<string> | null;

export function carregarPublicoConversa(env: NodeJS.ProcessEnv) {
  const configurada = carregarRestricaoNumeros(env);
  // Conversa responde a contatos validos sem lista; follow-up e sistematicas preservam suas guardas.
  const restricao = { ...configurada, habilitada: configurada.habilitada && configurada.numeros.length > 0 };
  const numeros: PublicoConversa = restricao.habilitada ? new Set(restricao.numeros) : null;
  return { restricao, numeros };
}

export function numeroNoPublico(numeros: PublicoConversa, telefone: string): boolean {
  return telefoneValido(telefone) && (numeros === null || numeros.has(telefone));
}
