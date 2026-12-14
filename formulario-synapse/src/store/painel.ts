"use client";

import { create } from "zustand";
import type { DemoId } from "@/dados/tipos";

/** Estado da coluna da direita: prévia viva ou demonstração da opção em foco. */
interface EstadoPainel {
  /** Demo da opção em foco (mouse em cima ou recém-selecionada). */
  demoFoco: DemoId | null;
  /** Valor da opção em foco, para demos que mudam por opção (ex.: tom). */
  valorFoco: string | null;
  modo: "auto" | "crm";
  folhaAberta: boolean;
  focar: (demo: DemoId | null, valor?: string | null) => void;
  verCRM: () => void;
  verDemo: () => void;
  abrirFolha: (aberta: boolean) => void;
}

export const usePainel = create<EstadoPainel>((set) => ({
  demoFoco: null,
  valorFoco: null,
  modo: "auto",
  folhaAberta: false,
  focar: (demo, valor = null) => set({ demoFoco: demo, valorFoco: valor, modo: "auto" }),
  verCRM: () => set({ modo: "crm" }),
  verDemo: () => set({ modo: "auto" }),
  abrirFolha: (folhaAberta) => set({ folhaAberta }),
}));
