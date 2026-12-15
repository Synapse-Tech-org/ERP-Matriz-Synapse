"use client";

import type { DemoId } from "@/dados/tipos";
import { useRespostas } from "@/hooks/use-respostas";
import { Demo03A, Demo05A, Demo05B, Demo05C, Demo05D, type PropsDemo } from "./demos-a";
import { Demo05E, Demo05F, Demo05G } from "./demos-b";
import { Demo02A, Demo02B, Demo06A, Demo06B, Demo06C, Demo06D, Demo06E } from "./demos-fluxo";
import { Demo06G, Demo07A, Demo08A, Demo08B, Demo08C, Demo09A, Demo12A } from "./demos-c";

/** Registro das demonstrações (03-animacoes-e-demonstracoes.md). */
const DEMOS: Record<DemoId, (p: PropsDemo) => React.ReactNode> = {
  "ANIM-02A": Demo02A,
  "ANIM-02B": Demo02B,
  "ANIM-03A": Demo03A,
  "ANIM-05A": Demo05A,
  "ANIM-05B": Demo05B,
  "ANIM-05C": Demo05C,
  "ANIM-05D": Demo05D,
  "ANIM-05E": Demo05E,
  "ANIM-05F": Demo05F,
  "ANIM-05G": Demo05G,
  "ANIM-06A": Demo06A,
  "ANIM-06B": Demo06B,
  "ANIM-06C-FILA": (p) => <Demo06C {...p} modo="fila" />,
  "ANIM-06C-EQUILIBRIO": (p) => <Demo06C {...p} modo="equilibrio" />,
  "ANIM-06D": Demo06D,
  "ANIM-06E": Demo06E,
  "ANIM-06G": Demo06G,
  "ANIM-07A": Demo07A,
  "ANIM-08A": Demo08A,
  "ANIM-08B": Demo08B,
  "ANIM-08C": Demo08C,
  "ANIM-09A": Demo09A,
  "ANIM-12A": Demo12A,
};

export function Demo({ id, valor, compacta }: { id: DemoId; valor?: string | null; compacta?: boolean }) {
  const r = useRespostas();
  const C = DEMOS[id];
  return C ? <C r={r} valor={valor} compacta={compacta} /> : null;
}
