import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import {
  calcularContraste,
  compor,
  parseCor,
  razao,
  type Cor,
} from "../../../../docker/provisionamento/marca/contraste-tema.mjs";
import { cores } from "./cores-de-destaque";
import { temaParaCssVariaveis } from "./fetch-config";
import { cssDeAparencia, modos, temaDaCor, TONS } from "./paleta-synapse";
import { TemaSchema } from "./schema";
import base from "./tema-base-synapse.json";

const ler = (caminho: string) => readFileSync(resolve(process.cwd(), caminho), "utf8");
const globals = ler("src/app/globals.css").replace(/\/\*[\s\S]*?\*\//g, "");
const temaDisbrel = TemaSchema.parse(
  JSON.parse(ler("../docker/provisionamento/instancias/disbrel/tema-c-vermelho-8e0000.json")),
);
const temaPadrao = TemaSchema.parse(base);
const cor = (texto: string) => parseCor(texto) as Cor;
const combinacoes = cores.flatMap((nome) => modos.map((modo) => [nome, modo] as const));

/** Valor de uma variável num bloco do globals.css (o primeiro bloco cujo seletor é exatamente `seletor`). */
function doGlobals(seletor: string, variavel: string): string {
  const inicio = globals.indexOf(`\n${seletor} {`);
  const bloco = globals.slice(inicio, globals.indexOf("\n}", inicio));
  return new RegExp(`${variavel}:\\s*([^;]+);`).exec(bloco)![1].trim();
}

describe("cópia da paleta base do Synapse", () => {
  it("é igual ao tema.json padrão do backend (o build do frontend não enxerga o backend)", () => {
    expect(base).toEqual(JSON.parse(ler("../backend/crm-app/src/main/resources/tema.json")));
  });

  it("as superfícies do escuro são as mesmas do globals.css", () => {
    const tema = temaDaCor("verde", "escuro");
    const esperado = {
      fundoApp: "--crm-v2-fundo", fundoCanvas: "--crm-v2-canvas", fundoSuperficie: "--crm-v2-cartao",
      fundoSutil: "--crm-v2-suave", textoForte: "--crm-v2-texto", textoPadrao: "--crm-v2-texto-padrao",
      textoSuave: "--crm-v2-texto-suave", textoFraco: "--crm-v2-texto-fraco", borda: "--crm-v2-borda",
      bordaSuave: "--crm-v2-borda-suave",
    } as const;
    for (const [chave, variavel] of Object.entries(esperado)) {
      expect(tema[chave as keyof typeof esperado], chave).toBe(doGlobals("html.dark", variavel));
    }
  });

  it("as amostras do globals.css têm o tom que a cor aplica", () => {
    for (const nome of cores) {
      const amostra = new RegExp(`\\n\\[data-cor-destaque="${nome}"\\] \\{ --cor-destaque: (#[0-9a-f]+); \\}`, "i")
        .exec(globals)![1];
      expect(amostra.toLowerCase(), nome).toBe(TONS[nome].claro);
    }
  });
});

describe("contraste de cada cor na paleta do Synapse", () => {
  it.each(combinacoes)("%s no %s: texto 4,5:1 e ícones/foco 3:1 nas superfícies reais", (nome, modo) => {
    const tema = temaDaCor(nome, modo);
    const preenchimento = cor(tema.corPrimaria);
    const texto = cor(modo === "claro" ? TONS[nome].claro : TONS[nome].textoEscuro);
    const superficies = {
      app: cor(tema.fundoApp), canvas: cor(tema.fundoCanvas), cartao: cor(tema.fundoSuperficie),
      sutil: cor(tema.fundoSutil), realce: cor(tema.corPrimariaSuave),
    };

    for (const [superficie, fundo] of Object.entries(superficies)) {
      expect(razao(texto, fundo), `texto sobre ${superficie}`).toBeGreaterThanOrEqual(4.5);
      // O realce já é a própria cor diluída: ali o que precisa de 3:1 é o ícone, escrito no tom de texto.
      const componente = superficie === "realce" ? texto : preenchimento;
      expect(razao(componente, fundo), `ícone/foco sobre ${superficie}`).toBeGreaterThanOrEqual(3);
    }
    expect(razao(cor(tema.corPrimariaTexto), preenchimento), "texto do botão").toBeGreaterThanOrEqual(4.5);
    expect(razao(cor(tema.corPrimariaTexto), cor(tema.corPrimariaHover)), "texto do botão em hover")
      .toBeGreaterThanOrEqual(4.5);
    // O anel de foco também aparece sobre a sidebar.
    const anelNaSidebar = cor(tema.sidebarItemAcentoAtivo);
    expect(razao(anelNaSidebar, cor(tema.fundoSidebar)), "barra do item ativo").toBeGreaterThanOrEqual(3);
  });

  it.each(combinacoes)("%s no %s: sidebar e balão de saída passam em todos os pares", (nome, modo) => {
    // O script valida o JSON do tema; o Tema tem também objetos (paletaV2), que ele não lê.
    const reprovados = calcularContraste(temaDaCor(nome, modo) as unknown as Record<string, string>)
      .filter((linha) => ["Sidebar", "Balão de saída"].includes(linha.grupo) && !linha.ok)
      .map((linha) => `${linha.id} ${linha.razao?.toFixed(2)}`);

    expect(reprovados).toEqual([]);
  });

  it("a conta reprova um tom fraco (o teste não é decoração)", () => {
    const tema = temaDaCor("verde", "claro");

    expect(razao(cor("#12855a"), cor(tema.fundoCanvas))).toBeLessThan(4.5);
    expect(razao(cor("#1f5fd6"), cor("#171c2b"))).toBeLessThan(3);
    const realce = compor({ ...cor("#ff0000"), a: 0.2 }, cor("#ffffff"));
    expect(razao(cor("#ff0000"), realce)).toBeLessThan(4.5);
  });
});

describe("CSS das paletas aplicado sobre o tema da instância", () => {
  const raiz = document.documentElement;
  const estilos: HTMLStyleElement[] = [];

  function aplicar(tema: typeof temaDisbrel, paleta: string, destaque: string, escuro = false) {
    for (const css of [cssDeAparencia(tema), temaParaCssVariaveis(tema)]) {
      // O CSS das cores entra ANTES do da instância de propósito: vence por especificidade, não por ordem.
      const estilo = document.createElement("style");
      estilo.textContent = css;
      document.head.append(estilo);
      estilos.push(estilo);
    }
    raiz.dataset.paleta = paleta;
    raiz.dataset.corDestaque = destaque;
    raiz.classList.toggle("dark", escuro);
  }

  const valor = (variavel: string) => getComputedStyle(raiz).getPropertyValue(variavel).trim().toLowerCase();

  afterEach(() => {
    estilos.splice(0).forEach((estilo) => estilo.remove());
    delete raiz.dataset.paleta;
    delete raiz.dataset.corDestaque;
    raiz.classList.remove("dark");
  });

  it.each([["claro", false], ["escuro", true]])("padrão da empresa mantém o tema da instância (%s)", (_m, escuro) => {
    aplicar(temaDisbrel, "empresa", "vermelho", escuro);

    expect(valor("--fundo-sidebar")).toBe("#4a0000");
    expect(valor("--cor-primaria")).toBe("#8e0000");
    expect(valor("--cor-enfase")).toBe("");
  });

  it.each(combinacoes)("%s no %s: primária e sidebar são da cor escolhida numa instância vermelha", (nome, modo) => {
    aplicar(temaDisbrel, "synapse", nome, modo === "escuro");
    const tema = temaDaCor(nome, modo);

    expect(valor("--cor-primaria")).toBe(tema.corPrimaria.toLowerCase());
    expect(valor("--primary")).toBe(tema.corPrimaria.toLowerCase());
    expect(valor("--fundo-sidebar")).toBe(tema.fundoSidebar.toLowerCase());
    expect(valor("--sidebar")).toBe(tema.fundoSidebar.toLowerCase());
    expect(valor("--fundo-app")).toBe(tema.fundoApp.toLowerCase());
    expect(valor("--cor-enfase")).toBe(tema.corPrimaria.toLowerCase());
    expect(valor("--cor-enfase-texto")).toBe(modo === "claro" ? TONS[nome].claro : TONS[nome].textoEscuro);
  });

  it("instância sem tema: Azul usa a sidebar do Synapse e o azul escolhido", () => {
    aplicar(temaPadrao, "synapse", "azul");

    expect(valor("--fundo-sidebar")).toBe(base.fundoSidebar.toLowerCase());
    expect(valor("--cor-primaria")).toBe("#1f5fd6");
  });

  it("a paleta do Synapse não mexe em fonte nem raio da instância", () => {
    expect(cssDeAparencia(temaDisbrel)).not.toMatch(/--(fonte-base|fonte-mono|raio-|radius|texto-base:)/);
  });

  it.each([
    ["sem corDestaquePadrao", temaPadrao, "#1f74e0"],
    ["com corDestaquePadrao vermelho", temaDisbrel, "#8e0000"],
  ])("a cor da empresa fica disponível para a amostra %s, com outra cor ativa", (_nome, tema, esperado) => {
    aplicar(tema, "synapse", "verde");

    expect(valor("--cor-empresa")).toBe(esperado);
  });
});

describe("azul fixo nos componentes não vaza para quem escolheu outra cor", () => {
  const AZUL_DE_PRIMARIA = /#1f5fd6|#edf2fd|#1a50b8|rgb\(31 95 214/i;
  // Reserva de um var(--cor-enfase*, ...): é o valor do padrão da empresa, e pode ficar.
  const RESERVA = /var\(--cor-enfase(-[a-z]+)?,\s*(#[0-9a-f]{3,8}|rgb\([^()]*\))\)/gi;
  // Sobrescrito pela regra `html[data-cor-destaque] .canvas` do mesmo arquivo.
  const PERMITIDO = /--sidebar-item-icone-ativo: #1f5fd6;/;

  const soltos = (texto: string) => AZUL_DE_PRIMARIA.test(texto.replace(RESERVA, "").replace(PERMITIDO, ""));

  it("nenhum CSS module nem componente usa o azul da primária fora de um var(--cor-enfase)", () => {
    const pasta = resolve(process.cwd(), "src/components");
    const comAzulSolto = readdirSync(pasta, { recursive: true, encoding: "utf8" })
      .filter((arquivo) => /(\.module\.css|(?<!\.test)\.tsx)$/.test(arquivo))
      .filter((arquivo) => soltos(readFileSync(resolve(pasta, arquivo), "utf8")));

    expect(comAzulSolto).toEqual([]);
  });

  it("a guarda reprova o azul solto e aceita a reserva", () => {
    expect(soltos(".a { color: #1f5fd6; }")).toBe(true);
    expect(soltos(".a { box-shadow: 0 0 0 1px rgb(31 95 214 / 15%); }")).toBe(true);
    expect(soltos(".a { color: var(--cor-enfase-texto, #1f5fd6); }")).toBe(false);
    expect(soltos(".a { color: color-mix(in srgb, var(--cor-enfase, rgb(31 95 214)) 80%, transparent); }")).toBe(false);
  });
});

describe("superfície que continua clara no modo escuro (detalhe da pessoa na Gestão)", () => {
  const css = ler("src/components/gestao/gestao-v2.module.css");
  const bloco = /^\.detalhePessoa:global\(\[data-slot="dialog-content"\]\) \{([^}]*--primary-texto: initial;[^}]*)\}/m.exec(css)![1];

  it("redefine a partir do preenchimento todos os tons de ênfase que no escuro mudam", () => {
    // Sem cor escolhida, var(--cor-enfase) não existe, a declaração é inválida e vale a reserva antiga.
    expect(bloco).toContain("--cor-enfase-texto: var(--cor-enfase);");
    for (const tom of ["suave", "borda", "medio"]) {
      expect(bloco, tom).toMatch(new RegExp(`--cor-enfase-${tom}: color-mix\\(in srgb, var\\(--cor-enfase\\) \\d+%, #fff\\);`));
    }
  });
});
