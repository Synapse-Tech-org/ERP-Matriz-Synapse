"use client";

import { useEffect } from "react";

import { FILTROS_RAPIDOS_VAZIOS, type LeadDaAgenda } from "@/lib/agenda/types";
import { useLeadsDaAgenda } from "@/lib/agenda/use-agenda";
import { soDigitos, useJanelaDeLigacao } from "@/lib/telefonia/janela-de-ligacao";

/** Celular sem DDI/DDD tem 8 ou 9 dígitos: compara pelo final para aceitar "+55", "0" de operadora e DDD. */
const DIGITOS_COMPARADOS = 8;

export function leadDoNumero(leads: LeadDaAgenda[], numero: string): LeadDaAgenda | null {
  const final = soDigitos(numero).slice(-DIGITOS_COMPARADOS);
  if (final.length < DIGITOS_COMPARADOS) return null;
  return leads.find((lead) => soDigitos(lead.telefone).endsWith(final)) ?? null;
}

/**
 * Quem está ligando (E239): a mesma busca de leads da janela (Agenda, por nome, telefone e CPF) com o
 * número que a central mandou. Achou, a tela mostra o lead; não achou, fica o número.
 */
export function IdentificarChamador({ numero }: { numero: string }) {
  const identificar = useJanelaDeLigacao((estado) => estado.identificarChamador);
  const consulta = useLeadsDaAgenda({ ...FILTROS_RAPIDOS_VAZIOS, busca: soDigitos(numero) }, [], [], 0);
  const lead = consulta.data ? leadDoNumero(consulta.data.leads, numero) : null;

  useEffect(() => {
    if (!lead) return;
    identificar({
      nome: lead.nome,
      numero: lead.telefone ?? numero,
      canal: "fixo",
      ramal: null,
      ehLead: true,
      leadId: lead.id,
      descricao: lead.empresa,
    });
  }, [lead, numero, identificar]);
  return null;
}
