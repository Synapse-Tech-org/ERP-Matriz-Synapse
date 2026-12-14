import type { Respostas } from "@/dados/tipos";
import { mix } from "@/components/campos/especiais-b";
import { tomLegivel } from "@/dados/textos";

/** Tema do CRM do cliente (cap. 09). A prévia nunca usa o roxo/azul do formulário como tema. */
export interface TemaCRM {
  cor: string;
  corSuave: string;
  sidebarEscura: boolean;
  sidebarFundo: string;
  sidebarTexto: string;
  sidebarTextoFraco: string;
  marcaPropria: boolean;
}

export function temaDe(r: Respostas): TemaCRM {
  const marcaPropria = r["FS-09.01"] === "marca";
  const bruta = marcaPropria ? ((r["FS-09.02"] as string) ?? "#B4232F") : "#1F74E0";
  const cor = /^#[0-9a-f]{6}$/i.test(bruta) ? tomLegivel(bruta) : "#1F74E0";
  // Barra lateral sempre clara (decisão do Lucas, 2026-12-14): a pergunta FS-09.03 foi removida.
  const sidebarEscura = false;
  return {
    cor,
    corSuave: `${cor}1a`,
    sidebarEscura,
    sidebarFundo: sidebarEscura ? (marcaPropria ? mix(cor) : "#0C2A43") : "#FFFFFF",
    sidebarTexto: sidebarEscura ? "#E6EEF6" : "#0F2438",
    sidebarTextoFraco: sidebarEscura ? "rgba(230,238,246,.55)" : "#8A9BAD",
    marcaPropria,
  };
}
