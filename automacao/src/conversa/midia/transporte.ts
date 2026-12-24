export async function baixarLimitado(fetchFn: typeof fetch, url: URL, init: RequestInit,
  limite: number, timeout: number, etapa: string): Promise<Buffer> {
  let resposta: Response;
  try {
    resposta = await fetchFn(url,{...init,redirect:"error",signal:AbortSignal.timeout(timeout)});
  } catch (e) {
    throw falhaDeTransporte(e,etapa);
  }
  if (!resposta.ok || Number(resposta.headers.get("content-length")) > limite || !resposta.body) {
    await resposta.body?.cancel().catch(() => {});
    if (!resposta.ok) throw new Error(etapa+"_HTTP_"+resposta.status);
    if (!resposta.body) throw new Error(etapa+"_VAZIO");
    throw new Error("MIDIA_EXCEDE_LIMITE");
  }
  const partes: Uint8Array[] = [];
  const leitor = resposta.body.getReader();
  let tamanho = 0;
  try {
    for (;;) {
      const {done,value} = await leitor.read();
      if (done) break;
      tamanho += value.length;
      if (tamanho > limite) {
        await leitor.cancel().catch(() => {});
        throw new Error("MIDIA_EXCEDE_LIMITE");
      }
      partes.push(value);
    }
  } catch (e) {
    if (e instanceof Error && e.message === "MIDIA_EXCEDE_LIMITE") throw e;
    throw falhaDeTransporte(e,etapa);
  } finally { leitor.releaseLock(); }
  if (!tamanho) throw new Error(etapa+"_VAZIO");
  return Buffer.concat(partes,tamanho);
}

function falhaDeTransporte(e:unknown,etapa:string) {
  return new Error(etapa + (e instanceof Error && ["AbortError","TimeoutError"].includes(e.name)
    ? "_TIMEOUT" : "_INDISPONIVEL"));
}

export function lerJsonMidia(bytes:Buffer, etapa:string): Record<string,unknown> {
  try {
    const resultado:unknown = JSON.parse(bytes.toString("utf8"));
    if (resultado && typeof resultado === "object" && !Array.isArray(resultado))
      return resultado as Record<string,unknown>;
  } catch { /* Nao registrar o corpo: ele pode conter dados do cliente. */ }
  throw new Error(etapa+"_RESPOSTA_INVALIDA");
}
