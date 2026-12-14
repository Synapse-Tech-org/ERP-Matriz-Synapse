"use client";

import { useEffect, useRef, useState } from "react";
import { useMovimentoReduzido } from "@/hooks/use-movimento-reduzido";

/**
 * Texto com efeito de digitação (ANIM-05A): ao mudar, apaga de trás para frente e redigita.
 */
export function Digitando({ texto, velocidade = 14, onFim }: { texto: string; velocidade?: number; onFim?: () => void }) {
  const reduzido = useMovimentoReduzido();
  const [mostrado, setMostrado] = useState(reduzido ? texto : "");
  const atualRef = useRef(mostrado);
  const fim = useRef(onFim);
  useEffect(() => {
    fim.current = onFim;
  });

  useEffect(() => {
    if (reduzido) {
      atualRef.current = texto;
      setMostrado(texto);
      return;
    }
    let id: ReturnType<typeof setTimeout>;
    const passo = () => {
      let atual = atualRef.current;
      if (atual === texto) {
        fim.current?.();
        return;
      }
      let espera = velocidade + Math.random() * velocidade;
      // apaga até o prefixo comum, depois digita
      if (!texto.startsWith(atual)) {
        atual = atual.slice(0, Math.max(0, atual.length - 3));
        espera = 6;
      } else {
        atual = texto.slice(0, atual.length + 1);
      }
      atualRef.current = atual;
      setMostrado(atual);
      id = setTimeout(passo, espera);
    };
    id = setTimeout(passo, 120);
    return () => clearTimeout(id);
  }, [texto, reduzido, velocidade]);

  return (
    <span>
      {mostrado}
      {mostrado !== texto && <span className="ml-px inline-block h-[1em] w-[2px] translate-y-[2px] animate-pulse bg-current opacity-60" />}
    </span>
  );
}
