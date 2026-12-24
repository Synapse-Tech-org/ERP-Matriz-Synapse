"use client";

import { createContext, useContext, type ReactNode } from "react";

import { COR_DE_DESTAQUE_PADRAO, type CorDeDestaque } from "./cores-de-destaque";

const CorDestaquePadraoContext = createContext<CorDeDestaque>(COR_DE_DESTAQUE_PADRAO);

type Props = { cor: CorDeDestaque | undefined; children: ReactNode };

/**
 * Entrega ao cliente o `corDestaquePadrao` que o layout do shell já leu no servidor, junto com o tema.
 * Chega na primeira renderização: não há busca no navegador nem troca de azul para a cor certa.
 */
export function ProvedorDeCorDestaquePadrao({ cor, children }: Props) {
  return (
    <CorDestaquePadraoContext.Provider value={cor ?? COR_DE_DESTAQUE_PADRAO}>
      {children}
    </CorDestaquePadraoContext.Provider>
  );
}

/** Cor de quem ainda não escolheu nenhuma. */
export function useCorDestaquePadrao(): CorDeDestaque {
  return useContext(CorDestaquePadraoContext);
}
