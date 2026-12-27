import type { MensagemRecebida } from "../entrada.js";

type Canal = Pick<MensagemRecebida,"provedor"|"instancia">;
type Opcao = {id:string; titulo:string};
export interface EstadoMenu {
  ler(atendimento:string, canal:Canal):Promise<string|null>;
  guardar(atendimento:string, canal:Canal, valor:string):Promise<void>;
  consumir(atendimento:string, canal:Canal, valor:string):Promise<boolean>;
}

export function textoNumerado(aviso:string, opcoes:readonly Opcao[]) {
  return aviso.trim()+"\n\n"+opcoes.map((o,i)=>`${i+1}. ${o.titulo}`).join("\n");
}

// A posicao pertence ao menu exibido, nunca a uma nova consulta ao catalogo.
export function interpretarEscolha(valor:string, resposta:string) {
  const opcoes:Opcao[] = JSON.parse(valor);
  const numero = resposta.trim();
  const opcao = /^[1-9]\d?$/.test(numero) ? opcoes[Number(numero)-1] : undefined;
  return {opcoes,opcao};
}
