/**
 * Mesma regra do backend (§5.4) para avisar na hora, enquanto a pessoa cola o link. O servidor valida
 * de novo: esta checagem só evita uma ida e volta com um link que certamente será recusado.
 */
const CAMINHO = /^\/spreadsheets\/d\/[A-Za-z0-9_-]{20,}(\/|$)/;

export function linkDoGoogleSheetsValido(texto: string): boolean {
  let url: URL;
  try {
    url = new URL(texto.trim());
  } catch {
    return false;
  }
  return url.protocol === "https:"
    && url.hostname === "docs.google.com"
    && url.port === ""
    && url.username === ""
    && url.password === ""
    && CAMINHO.test(url.pathname);
}
