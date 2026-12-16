/** Regras de tela dos dados pessoais da ficha. O backend revalida tudo ao gravar. */

/** Chave reservada do campo customizado que guarda a data de nascimento (mesma do backend). */
export const CHAVE_DATA_NASCIMENTO = "data_nascimento";

const DIGITOS_DO_CPF = 11;

export function somenteDigitosDoCpf(texto: string): string {
  return texto.replace(/\D/g, "").slice(0, DIGITOS_DO_CPF);
}

export function mascararCpf(texto: string): string {
  const digitos = somenteDigitosDoCpf(texto);
  const partes = [digitos.slice(0, 3), digitos.slice(3, 6), digitos.slice(6, 9)].filter(Boolean).join(".");
  return digitos.length > 9 ? `${partes}-${digitos.slice(9)}` : partes;
}

/** Espelha {@code domain/lead/Cpf.java}: 11 dígitos, não repetidos, com os dois verificadores. */
export function cpfValido(texto: string): boolean {
  if (!/^(\d{11}|\d{3}\.\d{3}\.\d{3}-\d{2})$/.test(texto)) return false;
  const numero = texto.replace(/\D/g, "");
  if (new Set(numero).size === 1) return false;
  return [9, 10].every((tamanho) => {
    let soma = 0;
    for (let i = 0; i < tamanho; i += 1) soma += Number(numero[i]) * (tamanho + 1 - i);
    const digito = 11 - (soma % 11);
    return (digito >= 10 ? 0 : digito) === Number(numero[tamanho]);
  });
}

export function emailValido(texto: string): boolean {
  return texto.length <= 200 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(texto);
}

/** `AAAA-MM-DD` de um valor gravado (com ou sem hora). É data civil: nunca converte fuso. */
export function dataCivil(valor: unknown): string | null {
  if (typeof valor !== "string") return null;
  const partes = /^(\d{4}-\d{2}-\d{2})(?:T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?Z)?$/.exec(valor);
  if (!partes) return null;
  const data = new Date(`${partes[1]}T00:00:00Z`);
  return Number.isFinite(data.getTime()) && data.toISOString().slice(0, 10) === partes[1] ? partes[1] : null;
}

export function formatarDataCivil(valor: unknown): string | null {
  const data = dataCivil(valor);
  return data ? data.split("-").reverse().join("/") : null;
}

export function hojeCivil(agora: Date = new Date()): string {
  const mes = String(agora.getMonth() + 1).padStart(2, "0");
  const dia = String(agora.getDate()).padStart(2, "0");
  return `${agora.getFullYear()}-${mes}-${dia}`;
}

export function idadeEmAnos(nascimento: unknown, hoje: string = hojeCivil()): number | null {
  const data = dataCivil(nascimento);
  if (!data || data > hoje) return null;
  const anos = Number(hoje.slice(0, 4)) - Number(data.slice(0, 4));
  return hoje.slice(5) < data.slice(5) ? anos - 1 : anos;
}
