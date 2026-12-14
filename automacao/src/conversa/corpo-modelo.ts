const maxTexto = 120_000;
const maxCorpo = 256_000;

export function ocultarDados(texto: string, limite = 16_000) {
  const limpo = texto.replace(/data:[^\s"']+;base64,[\w+/=-]+/gi,"[midia omitida]")
    .replace(/https?:\/\/[^\s<>"]+/gi,"[url omitida]")
    .replace(/[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/g,"[email omitido]")
    .replace(/\b(?:Bearer\s+[^\s]+|(?:sk|sess|ghp|ghs)[_-][\w-]{12,})/gi,"[credencial omitida]")
    .replace(/\beyJ[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+\b/g,"[credencial omitida]")
    .replace(/\b[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}\b/gi,"[id omitido]")
    .replace(/(?<!\d)(?:\+?\d[().\s-]*){10,18}(?!\d)/g,"[numero omitido]");
  return limpo.length > limite ? limpo.slice(0,limite) + "\n[texto truncado]" : limpo;
}

function limparJson(valor: unknown, profundidade = 0): unknown {
  if (profundidade > 20) return undefined;
  if (typeof valor === "string") return ocultarDados(valor,2_000);
  if (valor === null || typeof valor === "number" || typeof valor === "boolean") return valor;
  if (Array.isArray(valor)) return valor.slice(0,120).map(item=>limparJson(item,profundidade+1));
  if (valor && typeof valor === "object")
    return Object.fromEntries(Object.entries(valor).slice(0,100)
      .map(([chave,item])=>[chave,limparJson(item,profundidade+1)]));
}

export function corpoModeloMascarado(valor: unknown, origens: readonly {origem:string}[]):
  Record<string,unknown> | undefined {
  if (!valor || typeof valor !== "object" || !("model" in valor) || typeof valor.model !== "string") return undefined;
  const campo = "input" in valor ? "input" : "messages";
  const entrada = (valor as Record<string,unknown>)[campo];
  if (!Array.isArray(entrada)) return undefined;
  const mensagens = entrada.slice(0,103).flatMap((m,i) => {
    if (!m || !["system","user","assistant"].includes(m.role)) return [];
    const publica = (i === 0 && m.role === "system" && origens[i]?.origem === "sistema") ||
      (m.role === "user" && origens[i]?.origem === "contexto_crm");
    const conteudo = publica && typeof m.content === "string" ? ocultarDados(m.content,maxTexto) :
      Array.isArray(m.content) ? m.content.slice(0,8).map((p:unknown) => p && typeof p === "object" &&
          "type" in p && p.type === "image_url"
        ? {type:"image_url",image_url:{url:"[midia omitida]"}}
        : {type:"text",text:"[conteudo da conversa omitido]"}) : "[conteudo da conversa omitido]";
    return [{role:m.role, content:conteudo}];
  });
  const corpo = {
    model:ocultarDados(valor.model,100), [campo]:mensagens,
    ...Object.fromEntries(Object.entries(valor).filter(([chave]) =>
      ["tools","parallel_tool_calls","reasoning_effort","response_format","max_completion_tokens","reasoning","store","tool_choice"].includes(chave))
      .map(([chave,item])=>[chave,limparJson(item)])),
  };
  if (JSON.stringify(corpo).length > maxCorpo)
    return {...corpo,[campo]:mensagens.map(m => ({
      ...m,content:typeof m.content === "string" ? ocultarDados(m.content,32_000) : m.content,
    }))};
  return corpo;
}
