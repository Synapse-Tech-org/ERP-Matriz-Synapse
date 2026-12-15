import { IconeFrontendV2 } from "@/components/shell/icone-frontend-v2";

import estilos from "./elementos.module.css";
import { IDENTIDADE_DO_ASSUNTO, type AssuntoDaAutomacao } from "./identidade";

/** Círculo colorido que identifica o assunto de um cartão; decorativo, o título vem ao lado. */
export function SeloDeAssunto({ assunto }: { assunto: AssuntoDaAutomacao }) {
  const { icone, tom } = IDENTIDADE_DO_ASSUNTO[assunto];
  return <span className={`${estilos.tom} ${estilos.selo}`} data-tom={tom} data-slot="automacao-selo"><IconeFrontendV2 nome={icone} /></span>;
}
