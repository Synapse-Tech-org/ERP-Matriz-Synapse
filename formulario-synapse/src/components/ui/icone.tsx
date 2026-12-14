import type { RemixiconComponentType } from "@remixicon/react";
import { ICONES } from "./icones-mapa";

/** Ícones Remix Icon (os mesmos do CRM), resolvidos pelo nome usado em `perguntas.ts`. */
export function Icone({ nome, className, size }: { nome?: string; className?: string; size?: number | string }) {
  const C = (nome ? ICONES[nome] : undefined) as RemixiconComponentType | undefined;
  if (!C) return null;
  return <C className={className} size={size} aria-hidden />;
}
