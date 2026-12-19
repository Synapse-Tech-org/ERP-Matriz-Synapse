import { AlignLeft, CircleDollarSign, Hash, Link2, List, ToggleLeft, Type, type LucideIcon } from "lucide-react";

import type { TipoDeColuna } from "@/lib/produtos/types";

const ICONES: Record<TipoDeColuna, LucideIcon> = {
  TEXTO: Type,
  TEXTO_LONGO: AlignLeft,
  NUMERO: Hash,
  MOEDA: CircleDollarSign,
  SIM_NAO: ToggleLeft,
  LISTA: List,
  URL: Link2,
};

/** Ícone decorativo do tipo; o nome do tipo vai em texto ao lado ou no rótulo acessível. */
export function IconeDoTipo({ tipo }: { tipo: TipoDeColuna }) {
  const Icone = ICONES[tipo];
  return <Icone aria-hidden data-tipo={tipo} />;
}
