"use client";

import type { ReactNode } from "react";

import { IconeFrontendV2, type NomeIconeFrontendV2 } from "@/components/shell/icone-frontend-v2";

import estilos from "./distribuicao.module.css";

export interface OpcaoDeEscolha {
  valor: string;
  titulo: string;
  ajuda: string;
  icone: NomeIconeFrontendV2;
  complemento?: ReactNode;
}

/** Rádios em forma de cartão: a opção inteira é clicável. */
export function CartoesDeEscolha({ nome, legenda, opcoes, valor, desabilitado, onEscolher }: {
  nome: string;
  legenda: string;
  opcoes: readonly OpcaoDeEscolha[];
  valor: string;
  desabilitado: boolean;
  onEscolher: (valor: string) => void;
}) {
  return (
    <fieldset className={estilos.escolhas} data-colunas={opcoes.length} disabled={desabilitado}>
      <legend className="sr-only">{legenda}</legend>
      {opcoes.map((opcao) => (
        <div key={opcao.valor} className={estilos.escolha}>
          <label>
            <span className={estilos.icone}><IconeFrontendV2 nome={opcao.icone} /></span>
            <strong>{opcao.titulo}</strong>
            <input
              type="radio"
              name={nome}
              checked={valor === opcao.valor}
              aria-describedby={`${nome}-${opcao.valor}`}
              onChange={() => onEscolher(opcao.valor)}
            />
            <span id={`${nome}-${opcao.valor}`} className={estilos.ajuda}>{opcao.ajuda}</span>
          </label>
          {opcao.complemento}
        </div>
      ))}
    </fieldset>
  );
}
