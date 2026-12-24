"use client";

import { useId } from "react";

import estilos from "./elementos.module.css";

/** Escolha única em uma linha. São rádios de verdade: setas do teclado e leitor de tela funcionam. */
export function ControleSegmentado({ rotuladoPor, opcoes, valor, desabilitado, onEscolher }: {
  rotuladoPor: string;
  opcoes: readonly { valor: string; rotulo: string }[];
  valor: string;
  desabilitado: boolean;
  onEscolher: (valor: string) => void;
}) {
  const nome = useId();
  return (
    <fieldset className={estilos.segmentado} disabled={desabilitado} role="radiogroup" aria-labelledby={rotuladoPor}>
      {opcoes.map((opcao) => (
        <label key={opcao.valor}>
          <input type="radio" name={nome} checked={valor === opcao.valor} onChange={() => onEscolher(opcao.valor)} />
          {opcao.rotulo}
        </label>
      ))}
    </fieldset>
  );
}
