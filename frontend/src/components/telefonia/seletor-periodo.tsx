"use client";

import { useState } from "react";
import { ptBR } from "date-fns/locale";
import type { DateRange } from "react-day-picker";

import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { IconeFrontendV2 } from "@/components/shell/icone-frontend-v2";
import { useTelaEstreita } from "@/lib/navegacao/tela-estreita";
import { isoLocal, paraDataLocal, PERIODOS_PREDEFINIDOS, type PeriodoDaTela, type PeriodoPredefinido } from "@/lib/telefonia/periodo";

import { estilos, preencher, useTextosTelefonia } from "./apoio";

const DATA_CURTA = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short" });

export function formatarDataCurta(iso: string): string {
  return DATA_CURTA.format(paraDataLocal(iso)).replace(".", "");
}

type Props = { periodo: PeriodoDaTela; hoje: Date; onChange: (periodo: PeriodoDaTela) => void };

export function SeletorDePeriodo({ periodo, hoje, onChange }: Props) {
  const textos = useTextosTelefonia().periodo;
  const rotulos: Record<PeriodoPredefinido, string> = {
    hoje: textos.hoje,
    "7d": textos.seteDias,
    "30d": textos.trintaDias,
    ano: textos.ano,
  };

  return (
    <div className={estilos.controles}>
      <div className={estilos.segmentado} role="group" aria-label={textos.rotulo}>
        {PERIODOS_PREDEFINIDOS.map((tipo) => (
          <button key={tipo} type="button" aria-pressed={periodo.tipo === tipo} onClick={() => onChange({ tipo })}>
            {rotulos[tipo]}
          </button>
        ))}
      </div>
      <IntervaloPersonalizado periodo={periodo} hoje={hoje} onChange={onChange} />
    </div>
  );
}

function IntervaloPersonalizado({ periodo, hoje, onChange }: Props) {
  const textos = useTextosTelefonia().periodo;
  const telaEstreita = useTelaEstreita();
  const [aberto, setAberto] = useState(false);
  const [rascunho, setRascunho] = useState<DateRange | undefined>(undefined);
  const ativo = periodo.tipo === "intervalo";
  const rotulo = ativo
    ? preencher(textos.intervalo, { de: formatarDataCurta(periodo.de), ate: formatarDataCurta(periodo.ate) })
    : textos.personalizado;

  function alternar(abrir: boolean) {
    if (abrir) {
      setRascunho(ativo ? { from: paraDataLocal(periodo.de), to: paraDataLocal(periodo.ate) } : undefined);
    }
    setAberto(abrir);
  }

  function aplicar() {
    if (!rascunho?.from || !rascunho.to) return;
    onChange({ tipo: "intervalo", de: isoLocal(rascunho.from), ate: isoLocal(rascunho.to) });
    setAberto(false);
  }

  return (
    <Popover open={aberto} onOpenChange={alternar}>
      <PopoverTrigger render={<button type="button" className={estilos.botaoContorno} data-ativo={ativo || undefined} />}>
        <IconeFrontendV2 nome="calendar-line" />
        <span>{rotulo}</span>
        <IconeFrontendV2 nome="arrow-down-s-line" />
      </PopoverTrigger>
      <PopoverContent align="end" className="w-auto p-0">
        <Calendar
          mode="range"
          numberOfMonths={telaEstreita ? 1 : 2}
          locale={ptBR}
          weekStartsOn={0}
          defaultMonth={rascunho?.from ?? (telaEstreita ? hoje : new Date(hoje.getFullYear(), hoje.getMonth() - 1, 1))}
          disabled={{ after: hoje }}
          selected={rascunho}
          onSelect={setRascunho}
        />
        <div className="flex items-center justify-between gap-2 border-t p-3">
          <button type="button" className={estilos.botaoContorno} onClick={() => setRascunho(undefined)}>
            {textos.limpar}
          </button>
          <button type="button" className={estilos.botaoPrimario} disabled={!rascunho?.from || !rascunho.to} onClick={aplicar}>
            {textos.aplicar}
          </button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
