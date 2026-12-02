"use client";

import type { ReactNode } from "react";
import dynamic from "next/dynamic";

import { useJanelaDeLigacao } from "@/lib/telefonia/janela-de-ligacao";
import { AberturaDeLigacaoContext } from "@/lib/telefonia/use-telefonia";

// A janela inteira (e o controle de demonstração) só é baixada depois do primeiro "Ligar".
const JanelaDeLigacao = dynamic(() => import("./janela-de-ligacao").then((modulo) => modulo.JanelaDeLigacao), {
  ssr: false,
});

/**
 * Montado no shell (E236 §5): fica acima das rotas, então a ligação não cai ao trocar de página.
 * Com a flag `telefonia` desligada não publica a abertura (os botões "Ligar" nem aparecem) e não
 * renderiza nada — Atendimentos, Agenda e header ficam idênticos.
 */
export function ProvedorDeLigacao({ ligada, children }: { ligada: boolean; children: ReactNode }) {
  const abrir = useJanelaDeLigacao((estado) => estado.abrir);
  const aberta = useJanelaDeLigacao((estado) => estado.aberta);
  return (
    <AberturaDeLigacaoContext.Provider value={ligada ? abrir : null}>
      {children}
      {ligada && aberta && <JanelaDeLigacao />}
    </AberturaDeLigacaoContext.Provider>
  );
}
