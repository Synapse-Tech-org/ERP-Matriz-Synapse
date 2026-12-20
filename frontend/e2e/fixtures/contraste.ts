import type { Page } from "@playwright/test";

/**
 * Textos com contraste abaixo de 4,5:1 dentro de `seletor` (padrão: a área V2). Controles desativados
 * ficam de fora (WCAG 1.4.3). Painéis em portal (diálogos) são checados passando o seletor deles.
 */
export async function contrasteInsuficiente(page: Page, seletor = "[data-layout='v2']") {
  return page.evaluate((alvo) => {
    const tela = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
    const rgba = (cor: string) => {
      tela.clearRect(0, 0, 1, 1);
      tela.fillStyle = "#000";
      tela.fillStyle = cor;
      tela.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = tela.getImageData(0, 0, 1, 1).data;
      return [r, g, b, a / 255];
    };
    const sobre = (frente: number[], fundo: number[]) =>
      [0, 1, 2].map((i) => frente[i] * frente[3] + fundo[i] * (1 - frente[3]));
    const luz = (cor: number[]) => {
      const [r, g, b] = cor.map((c) => { const s = c / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const falhas: string[] = [];
    for (const raiz of document.querySelectorAll(alvo)) {
      for (const el of [raiz, ...raiz.querySelectorAll("*")]) {
        if (el.closest("[disabled], :disabled, [data-disabled], [aria-hidden='true'], svg")) continue;
        const texto = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join("").trim();
        if (!texto || !el.getClientRects().length) continue;
        const cadeia: Element[] = [];
        for (let no: Element | null = el; no; no = no.parentElement) cadeia.unshift(no);
        let fundo = [255, 255, 255];
        let opacidade = 1;
        for (const no of cadeia) {
          const estilo = getComputedStyle(no);
          fundo = sobre(rgba(estilo.backgroundColor), fundo);
          opacidade *= Number(estilo.opacity);
        }
        const cor = rgba(getComputedStyle(el).color);
        const frente = sobre([cor[0], cor[1], cor[2], cor[3] * opacidade], fundo);
        const [a, b] = [luz(frente), luz(fundo)].sort((x, y) => y - x);
        const razao = (a + 0.05) / (b + 0.05);
        if (razao < 4.5) falhas.push(`${razao.toFixed(2)} ${texto.slice(0, 50)}`);
      }
    }
    return [...new Set(falhas)];
  }, seletor);
}
