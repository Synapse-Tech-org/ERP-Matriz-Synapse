import { createElement } from "lucide";
import { ErroApi } from "./api";
import { t } from "./textos";

export function elemento<K extends keyof HTMLElementTagNameMap>(
  tag: K, classe = "", texto = "",
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (classe) e.className = classe;
  if (texto) e.textContent = texto;
  return e;
}

export function comando(
  texto: string, definicao?: Parameters<typeof createElement>[0], classe = "config-button",
) {
  const b = elemento("button", classe);
  b.type = "button";
  if (definicao) {
    const icone = createElement(definicao, { width: 16, height: 16 });
    icone.setAttribute("aria-hidden", "true");
    b.append(icone);
  }
  if (classe.includes("icon-button")) {
    b.title = texto;
    b.setAttribute("aria-label", texto);
  } else {
    b.append(elemento("span", "", texto));
  }
  return b;
}

export function rotular(texto: string, campo: HTMLElement) {
  const rotulo = elemento("label", "config-field");
  rotulo.append(elemento("span", "", texto), campo);
  return rotulo;
}

export function mensagem(status: HTMLElement, texto: string, erro = false) {
  status.textContent = texto;
  status.classList.toggle("error-text", erro);
}

export function falhaDeGravacao(erro: unknown) {
  if (erro instanceof ErroApi) {
    if (erro.status === 403) return t.configuracao.falhaPermissao;
    return t.funil.erros[erro.codigo] ?? t.configuracao.falhaAoSalvar;
  }
  return t.configuracao.falhaAoSalvar;
}

export function aoCarregar(destino: HTMLElement, carregar: () => Promise<void>) {
  destino.replaceChildren(elemento("p", "config-state muted", t.carregando));
  void carregar().catch(() => {
    const aviso = elemento("p", "error-text", t.falha);
    aviso.setAttribute("role", "alert");
    const tentar = comando(t.tentar);
    tentar.onclick = () => aoCarregar(destino, carregar);
    const estado = elemento("div", "config-state");
    estado.append(aviso, tentar);
    destino.replaceChildren(estado);
  });
}
