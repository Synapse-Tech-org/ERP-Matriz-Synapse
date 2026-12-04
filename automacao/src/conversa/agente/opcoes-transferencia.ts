import { createHmac, timingSafeEqual } from "node:crypto";

export interface Atendente { usuarioId:string; nome:string }
export const prefixoOpcaoAtendente = "ia-atendente:";
export const prefixoOpcaoSetor = "ia-setor:";
const uuid = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;

export function atendentesListaveis(equipe: ReadonlyArray<Atendente>) {
  const unicos = new Map(equipe.filter(a=>uuid.test(a.usuarioId) && a.nome.trim()).map(a=>[a.usuarioId,a]));
  return [...unicos.values()].slice(0,10);
}

export function opcoesTransferencia(segredo:string, escopo:readonly string[], agora = Date.now(),
  prefixo: typeof prefixoOpcaoAtendente | typeof prefixoOpcaoSetor = prefixoOpcaoAtendente) {
  const assinar = (valor:string) => createHmac("sha256",segredo)
    .update(JSON.stringify([...escopo,valor])).digest("base64url");
  return {
    listar(equipe:ReadonlyArray<Atendente>) {
      const validade = agora+30*60_000;
      return atendentesListaveis(equipe).map(a=>{
        const valor = prefixo+a.usuarioId+":"+validade;
        return {id:valor+":"+assinar(valor),titulo:[...a.nome.trim()].slice(0,24).join("")};
      });
    },
    resolver(id:string) {
      if (!id.startsWith(prefixo)) return null;
      const match = /^([a-f\d-]{36}):(\d{13}):([\w-]{43})$/i.exec(id.slice(prefixo.length));
      if (!match || !uuid.test(match[1]!) || Number(match[2])<agora) return null;
      const esperado = assinar(id.slice(0,id.lastIndexOf(":")));
      return timingSafeEqual(Buffer.from(match[3]!),Buffer.from(esperado)) ? match[1]! : null;
    },
  };
}
