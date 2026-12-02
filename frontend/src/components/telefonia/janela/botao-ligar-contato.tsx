"use client";

import type { MouseEvent } from "react";
import { Phone } from "lucide-react";

import { Button } from "@/components/ui/button";
import { preencher } from "@/components/telefonia/apoio";
import { useTextos } from "@/lib/config/textos-provider";
import { useAberturaDeLigacao, type AbrirLigacao } from "@/lib/telefonia/use-telefonia";
import { cn } from "@/lib/utils";

export interface ContatoParaLigar {
  id: string;
  nome: string;
  telefone: string | null;
  empresa?: string | null;
}

/**
 * "Ligar" de um contato da Agenda (linha da tabela, linha do celular e ficha). Abre a janela de
 * ligação com o contato selecionado. Sem a flag `telefonia` ou sem telefone não renderiza nada —
 * a tela fica idêntica à de antes.
 */
export function BotaoLigarContato({
  contato,
  comTexto = false,
  className,
}: {
  contato: ContatoParaLigar;
  comTexto?: boolean;
  className?: string;
}) {
  const abrir = useAberturaDeLigacao();
  // Sem a flag não lê nem o catálogo: a tela não passa a depender de nada novo.
  if (!abrir || !contato.telefone) return null;
  return <BotaoComJanela contato={contato} comTexto={comTexto} className={className} abrir={abrir} />;
}

function BotaoComJanela({
  contato,
  comTexto,
  className,
  abrir,
}: {
  contato: ContatoParaLigar;
  comTexto: boolean;
  className?: string;
  abrir: AbrirLigacao;
}) {
  const t = useTextos().telefonia.janela.entrada;
  const rotulo = preencher(t.ligarContato, { nome: contato.nome });
  function ligar(evento: MouseEvent<HTMLButtonElement>) {
    // Dentro de linhas clicáveis: ligar não abre a ficha nem o atendimento.
    evento.stopPropagation();
    abrir({
      nome: contato.nome,
      numero: contato.telefone,
      canal: "fixo",
      ramal: null,
      ehLead: true,
      leadId: contato.id,
      descricao: contato.empresa ?? null,
    });
  }
  return (
    <Button
      type="button"
      variant="outline"
      size={comTexto ? "sm" : "icon-sm"}
      data-slot="agenda-ligar"
      className={cn(!comTexto && "min-h-8 min-w-8", className)}
      aria-label={rotulo}
      title={rotulo}
      onClick={ligar}
      onDoubleClick={(evento) => evento.stopPropagation()}
    >
      <Phone className={cn("size-(--tamanho-icone-interface)", comTexto && "mr-1.5")} aria-hidden />
      {comTexto && t.ligar}
    </Button>
  );
}
