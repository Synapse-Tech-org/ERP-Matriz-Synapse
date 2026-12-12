const fases = {
  FILA: ["retryCount", "retryLimit"],
  REEXECUCAO_BLOQUEADA: [],
  LOTE: ["itens", "idsRepetidos", "textosRepetidos"],
  CRM_BUSCA_RETRY: ["tentativa", "http"],
  MEMORIA_LIDA: ["mensagens"],
  MEMORIA_GRAVADA: ["mensagens"],
  MODELO_PEDIDO: ["mensagens", "historicoCliente", "historicoIa", "historicoIgualEntrada",
    "caracteresEntrada", "caracteresSistema", "caracteresContexto", "ferramentas"],
  MODELO_HTTP: ["tentativas", "http", "duracaoMs", "partesJson"],
  MODELO_RETORNO: ["alternativas", "caracteres", "linhas", "perguntas", "frasesRepetidas", "iniciosRepetidos", "ferramenta"],
  ENVIO: ["tentativa", "caracteres", "igualAoModelo"],
  ENVIO_HTTP: ["tentativas", "http", "duracaoMs"],
} as const;
const caminhos = ["OPENAI_ROUTER", "OPENAI_TRIAGEM", "OPENAI_INSTITUCIONAL"] as const;
export type CaminhoModelo = typeof caminhos[number];
type Fase = keyof typeof fases;
type Medidas<F extends Fase> = Partial<Record<typeof fases[F][number], number>>;
export interface EventoDiagnosticoTurno {
  fase: Fase;
  desdeInicioMs: number;
  medidas: Record<string, number>;
  caminho?: CaminhoModelo;
  requisicaoOpenAi?: string;
  conclusaoOpenAi?: string;
}

// A mesma lista fechada vale ao gravar e ao expor o JSON do banco.
export function lerDiagnosticoTurno(valor: unknown): EventoDiagnosticoTurno[] {
  if (!Array.isArray(valor)) return [];
  return valor.slice(0, 32).flatMap(bruto => {
    if (!bruto || typeof bruto !== "object" || typeof bruto.fase !== "string" || !Object.hasOwn(fases, bruto.fase)) return [];
    const fase = bruto.fase as Fase;
    const inteiro = (n: unknown): n is number =>
      typeof n === "number" && Number.isSafeInteger(n) && n >= 0 && n <= 1_048_576;
    if (!inteiro(bruto.desdeInicioMs)) return [];
    const medidas = Object.fromEntries(fases[fase]
      .filter(chave => inteiro(bruto.medidas?.[chave])).map(chave => [chave, bruto.medidas[chave]]));
    const e: EventoDiagnosticoTurno = { fase, desdeInicioMs: bruto.desdeInicioMs, medidas };
    if (caminhos.some(c => c === bruto.caminho)) e.caminho = bruto.caminho;
    if (fase === "MODELO_HTTP" && typeof bruto.requisicaoOpenAi === "string" &&
        /^req_[a-f0-9]{16,64}$/i.test(bruto.requisicaoOpenAi)) e.requisicaoOpenAi = bruto.requisicaoOpenAi;
    if (fase === "MODELO_RETORNO" && typeof bruto.conclusaoOpenAi === "string" &&
        /^chatcmpl-[a-z0-9]{8,80}$/i.test(bruto.conclusaoOpenAi)) e.conclusaoOpenAi = bruto.conclusaoOpenAi;
    return [e];
  });
}

export const repeticoes = (itens: string[]) => itens.length - new Set(itens).size;
export const normalizarFala = (s: string) => s.toLowerCase().normalize("NFD")
  .replace(/\p{M}/gu, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

export function medirRespostaModelo(texto: string): Medidas<"MODELO_RETORNO"> {
  const frases = texto.split(/[.!?\n]+/u).map(normalizarFala).filter(s => s.split(" ").length >= 3);
  const inicios = frases.map(s => s.split(" ").slice(0, 5).join(" "));
  return {
    caracteres: texto.length, linhas: texto.split(/\r?\n/u).filter(s => s.trim()).length,
    perguntas: (texto.match(/\?/gu) ?? []).length,
    frasesRepetidas: repeticoes(frases), iniciosRepetidos: repeticoes(inicios),
  };
}

export class DiagnosticoTurno {
  readonly #inicio = performance.now();
  readonly #eventos: EventoDiagnosticoTurno[] = [];
  #saidaModelo: string | undefined;
  #envios = 0;

  registrar<F extends Fase>(fase: F, medidas: Medidas<F>,
    origem?: Pick<EventoDiagnosticoTurno, "caminho" | "requisicaoOpenAi" | "conclusaoOpenAi">) {
    if (this.#eventos.length >= 32) return;
    const [e] = lerDiagnosticoTurno([{ fase, medidas, ...origem,
      desdeInicioMs: Math.round(performance.now() - this.#inicio) }]);
    if (e) this.#eventos.push(e);
  }

  resultadoModelo(caminho: CaminhoModelo, alternativas: number, ferramenta: boolean, texto: string | null, id: unknown) {
    if (caminho !== "OPENAI_ROUTER" && texto !== null) this.#saidaModelo = texto;
    this.registrar("MODELO_RETORNO", { alternativas, ferramenta: Number(ferramenta),
      ...(texto === null ? {} : medirRespostaModelo(texto)) },
      { caminho, ...(typeof id === "string" ? { conclusaoOpenAi: id } : {}) });
  }

  envio(texto: string) {
    this.registrar("ENVIO", { tentativa: ++this.#envios, caracteres: texto.length,
      ...(this.#saidaModelo === undefined ? {} : { igualAoModelo: Number(texto === this.#saidaModelo) }) });
  }

  eventos(): EventoDiagnosticoTurno[] { return this.#eventos.slice(); }
}
