/**
 * E256: a paleta que o usuário vê quando escolhe uma cor. É a paleta base do Synapse (cópia do
 * tema.json padrão, porque o build do frontend não enxerga o backend; um teste compara as duas) com
 * a cor escolhida na primária e na sidebar. O CSS sai da mesma função que gera o do tema da
 * instância, então todo token de cor que o tema define é coberto aqui também.
 *
 * "Padrão da empresa" não passa por aqui: continua sendo o tema da instância.
 */
import { cores, type CorDeDestaque } from "./cores-de-destaque";
import { declaracoesDoTema } from "./fetch-config";
import { TemaSchema, type Tema } from "./schema";
import base from "./tema-base-synapse.json";

export const modos = ["claro", "escuro"] as const;
export type Modo = (typeof modos)[number];

type Tons = {
  /** Preenchimento e texto no claro; o mesmo da amostra no globals.css. */
  claro: string;
  /** Preenchimento no escuro: branco por cima passa 4,5:1 e sobre o cartão passa 3:1. */
  escuro: string;
  /** Texto e ícone no escuro: nenhum tom único preenche o botão e ainda se lê sobre o cartão. */
  textoEscuro: string;
};

export const TONS: Record<CorDeDestaque, Tons> = {
  azul: { claro: "#1f5fd6", escuro: "#3a70dd", textoEscuro: "#8fb2f5" },
  indigo: { claro: "#4f46e5", escuro: "#6a62ec", textoEscuro: "#b3aefb" },
  petroleo: { claro: "#0f766e", escuro: "#118279", textoEscuro: "#4fd1c5" },
  verde: { claro: "#0f7550", escuro: "#12855a", textoEscuro: "#5fd39a" },
  ambar: { claro: "#98580b", escuro: "#ab630e", textoEscuro: "#f0b35b" },
  vermelho: { claro: "#8e0000", escuro: "#d83535", textoEscuro: "#ff8a80" },
};

const PRETO = "#000000";
const BRANCO = "#ffffff";

/** Texto de erro no escuro: o `corErro` do tema base dá de 2,99 a 3,33:1 sobre as superfícies escuras. */
const TEXTO_DE_ERRO_NO_ESCURO = "#ffb4ab";

/** Neutros do modo escuro: os `--crm-v2-*` do globals.css (um teste compara). */
const SUPERFICIES_ESCURAS = {
  fundoApp: "#0e1220",
  fundoCanvas: "#090c16",
  fundoSuperficie: "#171c2b",
  fundoSutil: "#20263a",
  textoForte: "#f2f4f8",
  textoPadrao: "#d8dde7",
  textoSuave: "#a4adbf",
  textoFraco: "#7f889b",
  borda: "#32394d",
  bordaForte: "#32394d",
  bordaSuave: "#262c3e",
};

/** `parte` da `cor` (0 a 1) e o restante de `outra`. */
function misturar(cor: string, outra: string, parte: number): string {
  const canais = [1, 3, 5].map((i) => {
    const valor = parseInt(cor.slice(i, i + 2), 16) * parte + parseInt(outra.slice(i, i + 2), 16) * (1 - parte);
    return Math.round(valor).toString(16).padStart(2, "0");
  });
  return `#${canais.join("")}`;
}

/** O Azul usa a sidebar do próprio Synapse; as outras cores ganham uma sidebar escura do mesmo tom. */
function sidebarDaCor(nome: CorDeDestaque) {
  const cor = TONS[nome].claro;
  // Título de grupo do tema base dá 3,46:1 sobre a sidebar; aqui ele sobe para passar de 4,5:1.
  if (nome === "azul") return { textoSidebarTitulo: "#8aa8c4", textoSidebarSub: "#8aa8c4" };
  return {
    fundoSidebar: misturar(cor, PRETO, 0.4),
    fundoSidebarBloco: misturar(cor, PRETO, 0.55),
    textoSidebarTitulo: misturar(cor, BRANCO, 0.34),
    textoSidebarSub: misturar(cor, BRANCO, 0.34),
    textoSidebarItem: misturar(cor, BRANCO, 0.16),
    sidebarItemTextoHover: BRANCO,
    sidebarItemIconeAtivo: misturar(cor, BRANCO, 0.3),
    sidebarItemOverlayHover: "rgba(255,255,255,.07)",
    sidebarItemOverlayAtivo: "rgba(255,255,255,.14)",
    sidebarItemOverlayAtivoHover: "rgba(255,255,255,.17)",
    sidebarItemAcentoAtivo: misturar(cor, BRANCO, 0.4),
    sidebarItemTextoPerigo: "#ffb59a",
    sidebarItemOverlayPerigo: "rgba(255,138,101,.16)",
  };
}

export function temaDaCor(nome: CorDeDestaque, modo: Modo): Tema {
  const escuro = modo === "escuro";
  const cor = TONS[nome][modo];
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(cor.slice(i, i + 2), 16));
  const fundoDoRealce = escuro ? SUPERFICIES_ESCURAS.fundoSuperficie : BRANCO;

  return TemaSchema.parse({
    ...base,
    ...(escuro ? SUPERFICIES_ESCURAS : {}),
    ...sidebarDaCor(nome),
    corPrimaria: cor,
    corPrimariaHover: misturar(cor, PRETO, 0.84),
    corPrimariaSuave: misturar(cor, fundoDoRealce, escuro ? 0.2 : 0.09),
    corPrimariaBorda: misturar(cor, fundoDoRealce, escuro ? 0.45 : 0.24),
    corPrimariaTexto: BRANCO,
    marcaIconeGradienteInicio: misturar(cor, BRANCO, 0.86),
    marcaIconeGradienteFim: cor,
    // O vermelho de falha do tema base some sobre o balão na cor primária (1,82:1).
    mensagemFalhaTexto: escuro ? BRANCO : "#fff0ed",
    sombraPrimaria: `0 8px 18px -8px rgba(${r},${g},${b},.65)`,
  });
}

/** Fonte, tamanho e raio continuam os da instância: aqui só entra cor. */
const NAO_E_COR = /^--(fonte-|texto-(xs|sm|base|md|lg|xl|2xl):|raio-|radius:)/;

function declaracoesDaCor(nome: CorDeDestaque, modo: Modo): string[] {
  const tema = temaDaCor(nome, modo);
  const escuro = modo === "escuro";
  const texto = escuro ? TONS[nome].textoEscuro : TONS[nome].claro;
  const fundo = tema.fundoSuperficie;
  const declaracoes = [
    ...declaracoesDoTema(tema).filter((declaracao) => !NAO_E_COR.test(declaracao)),
    `--cor-destaque: ${tema.corPrimaria}`,
    // Os `--cor-enfase*` só existem com cor escolhida: os CSS modules que tinham azul fixo os leem com
    // o azul antigo como reserva, e assim o padrão da empresa não muda.
    `--cor-enfase: ${tema.corPrimaria}`,
    `--cor-enfase-hover: ${tema.corPrimariaHover}`,
    `--cor-enfase-texto: ${texto}`,
    `--cor-enfase-suave: ${tema.corPrimariaSuave}`,
    `--cor-enfase-borda: ${tema.corPrimariaBorda}`,
    `--cor-enfase-medio: ${misturar(tema.corPrimaria, fundo, 0.55)}`,
    `--cor-enfase-forte: ${misturar(tema.corPrimaria, PRETO, 0.65)}`,
  ];
  if (!escuro) return declaracoes;
  // Repetidas depois das do tema: no escuro, texto na cor precisa do tom claro.
  return [
    ...declaracoes,
    `--primary-texto: ${texto}`,
    `--accent-foreground: ${texto}`,
    `--secondary-foreground: ${tema.textoForte}`,
    `--destructive: ${TEXTO_DE_ERRO_NO_ESCURO}`,
    `--cor-erro: ${TEXTO_DE_ERRO_NO_ESCURO}`,
    // Quem preenche com texto claro por cima, ou usa fundo suave, lê estes em vez do tom de texto.
    `--cor-perigo-fundo: ${tema.corErro}`,
    `--cor-perigo-suave: ${misturar(tema.corErro, fundo, 0.16)}`,
  ];
}

const SELETOR: Record<Modo, string> = {
  claro: 'html:not(.dark)[data-paleta="synapse"]',
  escuro: 'html.dark[data-paleta="synapse"]',
};

/** O que é igual nas seis cores sai uma vez; cada cor repete só o que muda. */
function cssDoModo(modo: Modo): string {
  const porCor = cores.map((nome) => [nome, declaracoesDaCor(nome, modo)] as const);
  const comuns = new Set(porCor[0][1].filter((d) => porCor.every(([, lista]) => lista.includes(d))));
  const blocos = porCor.map(([nome, lista]) =>
    `${SELETOR[modo]}[data-cor-destaque="${nome}"]{${lista.filter((d) => !comuns.has(d)).join(";")}}`);
  return [`${SELETOR[modo]}{${[...comuns].join(";")}}`, ...blocos].join("");
}

const CSS_DAS_PALETAS = modos.map(cssDoModo).join("");

/** No padrão da empresa, Verde e Âmbar continuam no tom antigo (mesma regra do globals.css). */
const TOM_DA_EMPRESA: Partial<Record<CorDeDestaque, string>> = { verde: "#12855a", ambar: "#a35e0d", vermelho: "#8E0000" };
/** O mesmo vermelho do escuro que o globals.css usa. */
const VERMELHO_DA_EMPRESA_NO_ESCURO = "#D83535";

/**
 * Cor da empresa nas telas V2 no "Padrão da empresa": os CSS modules têm azul fixo como reserva de
 * `--cor-enfase`, e sem isto uma instância vermelha fica azul nessas telas. Instância com a primária
 * do Synapse e sem `corDestaquePadrao` próprio não ganha nada: continua como era.
 */
function cssDaEmpresa(tema: Tema): string {
  // "azul" é o valor de quem não tem destaque próprio: manda a primária do tema.
  const destaque = tema.corDestaquePadrao === "azul" ? undefined : tema.corDestaquePadrao;
  if (!destaque && tema.corPrimaria.toLowerCase() === base.corPrimaria.toLowerCase()) return "";
  const claro = destaque ? TOM_DA_EMPRESA[destaque] ?? TONS[destaque].claro : tema.corPrimaria;

  return modos.map((modo) => {
    const escuro = modo === "escuro";
    // No escuro só o vermelho troca o preenchimento (globals.css); o texto precisa de um tom claro.
    const preenchimento = escuro && destaque === "vermelho" ? VERMELHO_DA_EMPRESA_NO_ESCURO : claro;
    const textoNoEscuro = destaque ? TONS[destaque].textoEscuro : `color-mix(in srgb, ${claro} 50%, ${BRANCO})`;
    const fundo = escuro ? SUPERFICIES_ESCURAS.fundoSuperficie : BRANCO;
    const diluir = (parte: number) => `color-mix(in srgb, ${preenchimento} ${parte}%, ${fundo})`;
    const declaracoes = [
      `--cor-destaque: ${preenchimento}`,
      `--cor-enfase: ${preenchimento}`,
      `--cor-enfase-hover: color-mix(in srgb, ${preenchimento} 84%, ${PRETO})`,
      `--cor-enfase-texto: ${escuro ? textoNoEscuro : claro}`,
      `--cor-enfase-suave: ${diluir(escuro ? 20 : 9)}`,
      `--cor-enfase-borda: ${diluir(escuro ? 45 : 24)}`,
      `--cor-enfase-medio: ${diluir(55)}`,
      `--cor-enfase-forte: color-mix(in srgb, ${preenchimento} 65%, ${PRETO})`,
      ...(escuro ? [`--primary-texto: ${textoNoEscuro}`] : []),
    ];
    return `${SELETOR[modo].replace('"synapse"', '"empresa"')}{${declaracoes.join(";")}}`;
  }).join("");
}

/**
 * CSS que o layout do shell põe ao lado do CSS do tema da instância. `--cor-empresa` não é
 * sobrescrita por paleta nenhuma: é a cor da amostra "Padrão da empresa".
 */
export function cssDeAparencia(tema: Tema): string {
  return `:root{--cor-empresa: ${tema.corPrimaria}}${cssDaEmpresa(tema)}${CSS_DAS_PALETAS}`;
}
