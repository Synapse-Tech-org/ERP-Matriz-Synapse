const categorias = ["DUVIDA_INSTITUCIONAL", "TRIAGEM_OU_TRANSFERENCIA"] as const;
const rotulos = [...categorias, "OUTRO"] as const;
type Intencao = typeof rotulos[number];

export const formatoIntencao = {
  type:"json_schema",
  json_schema:{name:"intencao_atendimento",strict:true,schema:{
    type:"object",properties:{intencao:{type:"string",enum:rotulos}},
    required:["intencao"],additionalProperties:false,
  }},
} as const;

function rotulo(valor: unknown): Intencao | undefined {
  return typeof valor === "string"
    ? rotulos.find(categoria => categoria === valor.trim().toUpperCase())
    : undefined;
}

export function lerIntencao(resposta: string | null): Intencao {
  const texto = resposta?.trim() ?? "";
  const direto = rotulo(texto);
  if (direto) return direto;

  // Aceita classificacao estruturada inequivoca, nunca rotulos no meio de prosa.
  const json = /^\x60\x60\x60(?:json)?\s*([\s\S]*?)\s*\x60\x60\x60$/i.exec(texto)?.[1] ?? texto;
  let valor: unknown;
  try { valor = JSON.parse(json); }
  catch { throw new Error("INTENCAO_NAO_RECONHECIDA"); }
  if (valor && typeof valor === "object" && !Array.isArray(valor)) {
    const dados = valor as Record<string, unknown>;
    const chaves = Object.keys(dados);
    const unica = chaves.length === 1 && rotulo(dados.intencao);
    if (unica) return unica;
    if (chaves.length === categorias.length && categorias.every(c => typeof dados[c] === "boolean")) {
      const escolhidas = categorias.filter(c => dados[c] === true);
      if (escolhidas.length === 1) return escolhidas[0]!;
      if (escolhidas.length === 0) return "OUTRO";
    }
  }
  throw new Error("INTENCAO_NAO_RECONHECIDA");
}
