import { calendario } from "../../sistematicas/regras.js";
import type { ParametrosConversa } from "./comandos.js";

export function saudacaoInicial(agora: Date, fuso: string, parametros: ParametrosConversa) {
  const habilitada = parametros.find(p => p.chave === "ia.saudacao.habilitada")?.valor;
  if (habilitada === "false") return undefined;
  // Faixas fixas do EV-01 publicado, independentes do expediente humano.
  const hora = calendario(agora, fuso).hora;
  if (hora >= "05:00" && hora < "12:00") return "Bom dia";
  if (hora >= "12:00" && hora < "18:00") return "Boa tarde";
  return "Boa noite";
}
