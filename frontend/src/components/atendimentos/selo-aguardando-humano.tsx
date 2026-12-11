"use client";

import { useEffect, useState } from "react";
import { useTextos } from "@/lib/config/textos-provider";

const UM_MINUTO_MS = 60_000;
const INTERVALO_DO_RELOGIO_MS = 30_000;

/** Um relógio só para a lista inteira, e apenas enquanto houver alguém na fila para contar o tempo. */
export function useRelogioDaEspera(ativo: boolean): Date {
  const [agora, setAgora] = useState(() => new Date());
  useEffect(() => {
    if (!ativo) return;
    const atualizar = () => setAgora(new Date());
    // A hora guardada pode ser a de quando a tela abriu: atualiza já, sem esperar o primeiro intervalo.
    const imediato = window.setTimeout(atualizar, 0);
    const relogio = window.setInterval(atualizar, INTERVALO_DO_RELOGIO_MS);
    return () => {
      window.clearTimeout(imediato);
      window.clearInterval(relogio);
    };
  }, [ativo]);
  return agora;
}

/** Atendimento com a IA guardado na fila "aguardando humano": diz há quanto tempo o cliente espera. */
export function SeloAguardandoHumano({ desde, agora }: { desde: string; agora: Date }) {
  const textos = useTextos().atendimentos.cartao;
  const minutos = Math.max(0, Math.floor((agora.getTime() - Date.parse(desde)) / UM_MINUTO_MS));
  return (
    <span
      data-slot="selo-aguardando-humano"
      className="inline-block max-w-full truncate rounded-full bg-cor-atencao/15 px-2 py-0.5 text-[0.65rem] font-semibold text-operacional-pendente"
    >
      {textos.aguardandoHumano.replace("{minutos}", String(minutos))}
    </span>
  );
}
