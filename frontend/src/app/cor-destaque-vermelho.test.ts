// Lê o globals.css de verdade: o que se prova aqui é a cascata e o contraste dos valores publicados,
// não uma cópia deles. A cor computada em navegador real está em e2e/cor-destaque-vermelho.visual.ts.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { compor, parseCor, razao, type Cor } from "../../../docker/provisionamento/marca/contraste-tema.mjs";

const css = readFileSync(resolve(process.cwd(), "src/app/globals.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const regrasDeDestaque = css.match(/^[^\n{}]*data-cor-destaque[^{}]*\{[^}]*\}/gm) ?? [];
const raiz = document.documentElement;

function aplicar(cor: string, escuro: boolean) {
  raiz.dataset.corDestaque = cor;
  raiz.classList.toggle("dark", escuro);
}

const valor = (variavel: string) => getComputedStyle(raiz).getPropertyValue(variavel).trim();

describe("cor de destaque vermelha no globals.css", () => {
  beforeAll(() => {
    const estilo = document.createElement("style");
    estilo.textContent = regrasDeDestaque.join("\n");
    document.head.append(estilo);
  });
  afterEach(() => {
    delete raiz.dataset.corDestaque;
    raiz.classList.remove("dark");
  });

  it("no claro, vermelho leva --primary para #8E0000 sem separar a cor de texto", () => {
    aplicar("vermelho", false);

    expect(valor("--cor-destaque").toUpperCase()).toBe("#8E0000");
    expect(valor("--primary")).toBe("var(--cor-destaque)");
    expect(valor("--primary-foreground")).toBe("white");
    expect(valor("--primary-texto")).toBe("");
  });

  it("no escuro, usa a variante: preenchimento mais claro e um tom ainda mais claro para texto", () => {
    aplicar("vermelho", true);

    expect(valor("--cor-destaque").toUpperCase()).toBe("#D83535");
    expect(valor("--primary")).toBe("var(--cor-destaque)");
    expect(valor("--primary-texto").toUpperCase()).toBe("#FF8A80");
  });

  it("não muda as outras cores no escuro", () => {
    aplicar("verde", true);

    expect(valor("--cor-destaque")).toBe("#12855a");
    expect(valor("--primary-texto")).toBe("");
  });

  it("azul continua sem sobrescrever --primary do tema da instância", () => {
    aplicar("azul", false);

    expect(valor("--primary")).toBe("");
  });

  const cor = (texto: string) => parseCor(texto) as Cor;
  const branco = cor("#FFFFFF");
  const claro = { cartao: branco, fundo: cor("#F4F5F7") };
  const escuro = { cartao: cor("#171C2B"), fundo: cor("#0E1220"), suave: cor("#20263A") };

  it.each<[string, boolean, Record<string, Cor>]>([
    ["claro", false, claro],
    ["escuro", true, escuro],
  ])("passa WCAG no %s: texto 4,5, componente 3 e branco sobre o botão 4,5", (_nome, noEscuro, fundos) => {
    aplicar("vermelho", noEscuro);
    const preenchimento = cor(valor("--cor-destaque"));
    const texto = valor("--primary-texto") ? cor(valor("--primary-texto")) : preenchimento;
    const acento = compor({ ...preenchimento, a: 0.2 }, fundos.cartao);

    expect(razao(branco, preenchimento)).toBeGreaterThanOrEqual(4.5);
    for (const [nome, fundo] of Object.entries(fundos)) {
      expect(razao(texto, fundo), `texto sobre ${nome}`).toBeGreaterThanOrEqual(4.5);
      expect(razao(preenchimento, fundo), `componente sobre ${nome}`).toBeGreaterThanOrEqual(3);
    }
    if (noEscuro) {
      expect(razao(texto, acento), "texto sobre o fundo de realce").toBeGreaterThanOrEqual(4.5);
      expect(razao(preenchimento, acento), "componente sobre o fundo de realce").toBeGreaterThanOrEqual(3);
    }
  });

  // Superfícies que continuam claras no modo escuro: o tom de texto claro sumiria nelas.
  it.each([
    ["components/automacao/automacao-v2.module.css", /^\.pagina \{[^}]*--primary-texto: initial;/m],
    ["components/gestao/gestao-v2.module.css", /^\.detalhePessoa:global\(\[data-slot="dialog-content"\]\) \{[^}]*--primary-texto: initial;/m],
  ])("%s anula --primary-texto na superfície clara", (arquivo, regra) => {
    expect(readFileSync(resolve(process.cwd(), "src", arquivo), "utf8")).toMatch(regra);
  });

  it("o texto em cor primária segue --primary-texto quando ele existe, e --primary no resto", () => {
    expect(css).toContain("--text-color-primary: var(--primary-texto, var(--primary));");
  });
});
