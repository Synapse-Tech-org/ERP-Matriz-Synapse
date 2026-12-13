const cpfFormato = /^(?:\d{11}|\d{3}\.\d{3}\.\d{3}-\d{2})$/;
const cpfsNoTexto = /(?<!\d)(?<!\d[./-])(?:\d{3}\.\d{3}\.\d{3}-\d{2}|\d{11})(?!\d|[./-]\d)/g;
const digitos = (s: string) => s.replace(/\D/g, "");

const campos = {
  solicitacao: {type:["string","null"],description:"Sintetize o pedido concreto informado pelo cliente. Nao inclua CPF ou outros dados pessoais. Use null se nao foi informado."},
  cpfInformado: {type:["string","null"],description:"Copie apenas o CPF que o cliente informou nesta conversa. Nao infira pelo telefone nem repita dados da empresa. Use null se nao foi informado."},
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
