"use client";

import { useMemo } from "react";
import { useFormulario } from "@/store/formulario";
import { comPadroes } from "@/dados/padroes";

/** Respostas com os padrões recomendados aplicados (o que a prévia e as condições enxergam). */
export function useRespostas() {
  const respostas = useFormulario((s) => s.respostas);
  return useMemo(() => comPadroes(respostas), [respostas]);
}
