"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { Pergunta, Respostas } from "@/dados/tipos";
import { camposVisiveis, montarPassos } from "@/dados/fluxo";
import { comPadroes, padraoDoCampo } from "@/dados/padroes";

/**
 * Estado local do mockup. Nada é enviado: as respostas ficam no navegador
 * só para a prévia reagir e para "parar e voltar" funcionar.
 */
interface EstadoFormulario {
  respostas: Respostas;
  /** Perguntas em que o cliente tocou "Não sei, escolham por mim". */
  delegadas: Record<string, true>;
  passo: string;
  /** Direção da última navegação, para a animação de entrada/saída (UI-02). */
  direcao: 1 | -1;
  visitados: string[];
  definir: (id: string, valor: unknown) => void;
  delegar: (p: Pergunta) => void;
  irPara: (chave: string) => void;
  avancar: () => void;
  voltar: () => void;
  recomecar: () => void;
}

export const useFormulario = create<EstadoFormulario>()(
  persist(
    (set, get) => ({
      respostas: {},
      delegadas: {},
      passo: "abertura",
      direcao: 1,
      visitados: [],
      definir: (id, valor) =>
        set((s) => {
          const delegadas = { ...s.delegadas };
          // responder de novo desfaz o "escolham por mim" daquela pergunta
          const codigo = id.split(".").slice(0, 2).join(".");
          delete delegadas[codigo];
          return { respostas: { ...s.respostas, [id]: valor }, delegadas };
        }),
      delegar: (p) => {
        const r = comPadroes(get().respostas);
        const novas: Respostas = {};
        for (const campo of camposVisiveis(p, r)) {
          if (campo.tipo === "opcoes" || campo.tipo === "segmentado" || campo.tipo === "interruptor" || campo.tipo === "especial") {
            const padrao = padraoDoCampo(campo, r);
            if (padrao !== undefined) novas[campo.id] = padrao;
          }
        }
        set((s) => ({ respostas: { ...s.respostas, ...novas }, delegadas: { ...s.delegadas, [p.codigo]: true } }));
        get().avancar();
      },
      irPara: (chave) => {
        const passos = montarPassos(comPadroes(get().respostas)).map((p) => p.chave);
        const atual = passos.indexOf(get().passo);
        const alvo = passos.indexOf(chave);
        set((s) => ({
          passo: chave,
          direcao: alvo >= atual ? 1 : -1,
          visitados: s.visitados.includes(chave) ? s.visitados : [...s.visitados, chave],
        }));
      },
      avancar: () => {
        const passos = montarPassos(comPadroes(get().respostas)).map((p) => p.chave);
        const i = passos.indexOf(get().passo);
        const proximo = passos[Math.min(i + 1, passos.length - 1)];
        set((s) => ({ passo: proximo, direcao: 1, visitados: s.visitados.includes(proximo) ? s.visitados : [...s.visitados, proximo] }));
        if (typeof window !== "undefined") window.scrollTo({ top: 0 });
      },
      voltar: () => {
        const passos = montarPassos(comPadroes(get().respostas)).map((p) => p.chave);
        let i = passos.indexOf(get().passo) - 1;
        // voltar pula as telas de fechamento de capítulo
        while (i > 0 && passos[i].startsWith("fim:")) i--;
        set({ passo: passos[Math.max(i, 0)], direcao: -1 });
      },
      recomecar: () => set({ respostas: {}, delegadas: {}, passo: "abertura", direcao: 1, visitados: [] }),
    }),
    { name: "formulario-synapse-v1" },
  ),
);
