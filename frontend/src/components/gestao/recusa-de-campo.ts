import { ErroDeApi } from "@/lib/api/errors";

import type { TextosGestao } from "./apoio";

type Textos = TextosGestao["configuracoesGerais"]["camposDaFicha"];

/** O backend manda o motivo em `codigo`; o texto vem do catálogo. */
export function mensagemDaRecusa(falha: unknown, textos: Textos): string {
  const codigo = falha instanceof ErroDeApi ? falha.problema?.codigo : undefined;
  return codigo && codigo in textos.erros ? textos.erros[codigo as keyof Textos["erros"]] : textos.erroSalvar;
}
