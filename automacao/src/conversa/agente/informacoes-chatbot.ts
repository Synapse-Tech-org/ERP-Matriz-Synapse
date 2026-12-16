const cpfFormato = /^(?:\d{11}|\d{3}\.\d{3}\.\d{3}-\d{2})$/;
const cpfsNoTexto = /(?<!\d)(?<!\d[./-])(?:\d{3}\.\d{3}\.\d{3}-\d{2}|\d{11})(?!\d|[./-]\d)/g;
const digitos = (s: string) => s.replace(/\D/g, "");

// O card e montado por separarInformacoes, depois de conferir a fala do lead.
export function cpfDoCard(conteudo: string): string | undefined {
  const cpf = /^CPF informado: (\d{11})$/m.exec(conteudo)?.[1];
  if (!cpf || /^(\d)\1{10}$/.test(cpf)) return;
  for (const tamanho of [9,10]) {
    let soma = 0;
    for (let i = 0; i < tamanho; i++) soma += Number(cpf[i]) * (tamanho + 1 - i);
    if ((soma * 10 % 11) % 10 !== Number(cpf[tamanho])) return;
  }
  return cpf;
}

const campos = {
  solicitacao: {type:["string","null"]},
  cpfInformado: {type:["string","null"]},
} as const;

export function ferramentaComInformacoes<F extends { function: {
  parameters: {properties: Record<string,unknown>; required: readonly string[]};
} }>(f: F) {
  const p = f.function.parameters;
  return {...f,function:{...f.function,parameters:{...p,
    properties:{...p.properties,informacoes:{type:"object",properties:campos,
      required:["solicitacao","cpfInformado"],additionalProperties:false}},
    required:[...p.required,"informacoes"],
  }}};
}

export function separarInformacoes(argumentos: unknown, habilitado: boolean, falasCliente: string[]):
  {argumentos: unknown; conteudo?: string} {
  if (!habilitado || typeof argumentos !== "string") return {argumentos};
  let dados: unknown;
  try { dados = JSON.parse(argumentos); }
  catch { return {argumentos}; }
  if (!dados || typeof dados !== "object" || Array.isArray(dados) || !("informacoes" in dados)) return {argumentos};
  const {informacoes,...destino} = dados;
  const resto = {argumentos:JSON.stringify(destino)};
  if (!informacoes || typeof informacoes !== "object") return resto;
  const solicitacao = "solicitacao" in informacoes && typeof informacoes.solicitacao === "string"
    ? informacoes.solicitacao.replace(cpfsNoTexto,"").replace(/\s+/g," ").trim() : "";
  const informado = "cpfInformado" in informacoes && typeof informacoes.cpfInformado === "string"
    ? informacoes.cpfInformado.trim() : "";
  const cpf = cpfFormato.test(informado) && falasCliente.some(fala =>
    [...fala.matchAll(cpfsNoTexto)].some(m => digitos(m[0]) === digitos(informado))) ? digitos(informado) : "";
  const linhas = [solicitacao && solicitacao.length <= 450 && !solicitacao.includes("\0")
    ? "Solicita\u00e7\u00e3o: " + solicitacao : "", cpf ? "CPF informado: " + cpf : ""].filter(Boolean);
  return linhas.length ? {...resto,conteudo:linhas.join("\n")} : resto;
}
