"use client";

import { lerFaq } from "@/lib/automacao/conteudo-faq";
import type { ParametroAutomacao } from "@/lib/automacao/types";
import { useTextos } from "@/lib/config/textos-provider";

import { ConteudoInvalido, Vazio } from "./cartao";
import { PlanilhaDaBase } from "./planilha-da-base";

export function EditorDeFaq({ parametro, podeEditar, onAbrirAvancado }: {
  parametro: ParametroAutomacao | undefined;
  podeEditar: boolean;
  onAbrirAvancado?: () => void;
}) {
  const t = useTextos().automacao.v2.faq;
  if (!parametro) return <Vazio texto={t.semChave} />;
  const leitura = lerFaq(parametro.valor);
  if (!leitura.valido) {
    return <ConteudoInvalido motivo={leitura.motivo} posicao={leitura.posicao} onAbrirAvancado={onAbrirAvancado} />;
  }
  return <PlanilhaDaBase parametro={parametro} itens={leitura.itens} podeEditar={podeEditar} />;
}
