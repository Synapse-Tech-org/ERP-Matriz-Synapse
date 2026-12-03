import type { VisaoGeralDashboard } from "@/lib/dashboard/types";

import { isoLocal, type Periodo } from "./periodo";

export type FiltroDoDashboard = VisaoGeralDashboard["periodo"];

/**
 * Traduz o período do Dashboard para o da Telefonia, na mesma ordem do backend
 * (FiltroTemporalDashboard.deEntrada): o recorte por dias vence; sem ele valem os meses marcados,
 * um a um. O atalho "Hoje" vira o `hoje` da Telefonia para as duas telas mostrarem o mesmo número.
 */
export function periodoDoDashboard({ ano, meses, inicio, fim }: FiltroDoDashboard, hoje: Date): Periodo {
  if (!inicio || !fim) return { tipo: "meses", ano, meses };
  const hojeIso = isoLocal(hoje);
  if (inicio === hojeIso && fim === hojeIso) return { tipo: "hoje" };
  return { tipo: "intervalo", de: inicio, ate: fim };
}
