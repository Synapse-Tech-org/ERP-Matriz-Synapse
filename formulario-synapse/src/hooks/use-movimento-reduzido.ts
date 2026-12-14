"use client";

import { useReducedMotion } from "framer-motion";

/** true quando o sistema pede menos movimento (RNF: toda animação tem versão estática). */
export function useMovimentoReduzido() {
  return useReducedMotion() ?? false;
}
