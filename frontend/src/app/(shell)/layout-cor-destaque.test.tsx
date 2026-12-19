import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useAuthStore } from "@/lib/auth/auth-store";
import { NOME_COOKIE_REFRESH } from "@/lib/auth/constants";

const tema = vi.hoisted(() => ({ atual: {} as { corDestaquePadrao?: string } }));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (nome: string) => nome === NOME_COOKIE_REFRESH ? { name: nome, value: "sessao-de-teste" } : undefined,
  }),
}));
vi.mock("next/navigation", () => ({ redirect: vi.fn(), usePathname: () => "/atendimentos" }));
vi.mock("next/font/google", () => ({ Geist: () => ({ variable: "fonte-v2-de-teste" }) }));
vi.mock("@/lib/config/use-funcionalidades", () => ({
  useFuncionalidadesHabilitadas: () => ({ data: [] }),
}));
vi.mock("@/components/shell/sidebar", () => ({ Sidebar: () => <aside>Menu</aside> }));
vi.mock("@/components/auth/sinalizador-shell-pronto", () => ({ SinalizadorShellPronto: () => null }));
vi.mock("@/components/auth/aviso-conta-teste", () => ({ AvisoContaTeste: () => null }));
vi.mock("@/lib/config/fetch-config", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/config/fetch-config")>(),
  // O tema validado sempre tem a primária; os casos daqui só variam o destaque.
  buscarTema: async () => ({ corPrimaria: "#1F74E0", ...tema.atual }),
  temaParaCssVariaveis: () => ":root{}",
}));

import ShellLayout from "./layout";

/** Todos os valores que `data-cor-destaque` recebeu no <html>, na ordem: pega o "pisca azul". */
async function coresAplicadas(): Promise<string[]> {
  const valores: string[] = [];
  const raiz = document.documentElement;
  const anotar = (cor: string | null | undefined) => { if (cor && valores.at(-1) !== cor) valores.push(cor); };
  // O valor antigo de cada mutação também conta: uma troca na mesma tarefa não some.
  const observador = new MutationObserver((mudancas) => {
    for (const mudanca of mudancas) anotar(mudanca.oldValue);
    anotar(raiz.dataset.corDestaque);
  });
  observador.observe(raiz, { attributeFilter: ["data-cor-destaque"], attributeOldValue: true });
  render(await ShellLayout({ children: <div>Conteúdo</div> }));
  await Promise.resolve();
  observador.disconnect();
  return valores;
}

describe("padrão da cor de destaque vindo do tema da instância", () => {
  afterEach(() => {
    localStorage.clear();
    useAuthStore.setState({ usuarioId: null });
    tema.atual = {};
  });

  it("sem o token, o shell aplica azul como antes", async () => {
    expect(await coresAplicadas()).toEqual(["azul"]);
  });

  it("com o token, a primeira cor aplicada já é a do tema, sem passar por azul", async () => {
    tema.atual = { corDestaquePadrao: "vermelho" };

    expect(await coresAplicadas()).toEqual(["vermelho"]);
  });

  it.each([
    ["claro", "#8E0000"],
    ["escuro", "#D83535"],
  ])("no tema %s, o shell com vermelho leva --primary para %s pelo globals.css real", async (modo, esperado) => {
    const css = readFileSync(resolve(process.cwd(), "src/app/globals.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const estilo = document.createElement("style");
    estilo.textContent = (css.match(/^[^\n{}]*data-cor-destaque[^{}]*\{[^}]*\}/gm) ?? []).join("\n");
    document.head.append(estilo);
    tema.atual = { corDestaquePadrao: "vermelho" };
    localStorage.setItem("synapse:aparencia:ana:tema", modo);
    useAuthStore.setState({ usuarioId: "ana" });

    await coresAplicadas();

    const computado = getComputedStyle(document.documentElement);
    expect(document.documentElement.classList.contains("dark")).toBe(modo === "escuro");
    expect(computado.getPropertyValue("--primary").trim()).toBe("var(--cor-destaque)");
    expect(computado.getPropertyValue("--cor-destaque").trim()).toBe(esperado);
    estilo.remove();
  });

  it("quem já escolheu mantém a escolha, já na paleta do Synapse", async () => {
    tema.atual = { corDestaquePadrao: "vermelho" };
    localStorage.setItem("synapse:aparencia:ana:cor", "verde");
    useAuthStore.setState({ usuarioId: "ana" });

    expect(await coresAplicadas()).toEqual(["verde"]);
  });

  it.each([
    ["sem escolha", null, "empresa"],
    ["com azul gravado antes", "azul", "empresa"],
    ["com verde gravado antes", "verde", "synapse"],
  ])("%s, o <html> recebe a paleta certa e o CSS das cores vai junto no shell", async (_nome, gravado, paleta) => {
    if (gravado) localStorage.setItem("synapse:aparencia:ana:cor", gravado);
    useAuthStore.setState({ usuarioId: "ana" });

    await coresAplicadas();

    expect(document.documentElement.dataset.paleta).toBe(paleta);
    expect([...document.querySelectorAll("style")].some((estilo) =>
      estilo.textContent?.includes('[data-paleta="synapse"]'))).toBe(true);
  });
});
