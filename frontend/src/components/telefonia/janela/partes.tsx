"use client";

import { IconeFrontendV2, type NomeIconeFrontendV2 } from "@/components/shell/icone-frontend-v2";
import { useTextosTelefonia } from "@/components/telefonia/apoio";
import type { TextosTelefonia } from "@/lib/config/schema-telefonia";
import { ehRamal } from "@/lib/telefonia/janela-de-ligacao";
import type { AlvoDaLigacao, SituacaoDoRamal } from "@/lib/telefonia/tipos";
import { iniciaisDoNome } from "@/lib/utils";

import estilos from "./janela.module.css";

export { estilos };

export type TextosDaJanela = TextosTelefonia["janela"];

export function useTextosDaJanela(): TextosDaJanela {
  return useTextosTelefonia().janela;
}

const SEGUNDOS_POR_MINUTO = 60;
const SEGUNDOS_POR_HORA = 3_600;

/** Relógio da ligação: "mm:ss", ou "h:mm:ss" depois de uma hora. */
export function formatarRelogio(segundosBrutos: number): string {
  const segundos = Math.max(0, Math.floor(segundosBrutos));
  const horas = Math.floor(segundos / SEGUNDOS_POR_HORA);
  const minutos = Math.floor((segundos % SEGUNDOS_POR_HORA) / SEGUNDOS_POR_MINUTO);
  const resto = segundos % SEGUNDOS_POR_MINUTO;
  const mmss = `${String(minutos).padStart(2, "0")}:${String(resto).padStart(2, "0")}`;
  return horas > 0 ? `${horas}:${mmss}` : mmss;
}

/** Avatar com as iniciais; colega tem os tons do canal interno, lead os da linha fixa. */
export function Avatar({ alvo, grande = false }: { alvo: AlvoDaLigacao; grande?: boolean }) {
  const tipo = ehRamal(alvo) ? "ramal" : alvo.ehLead ? "lead" : "contato";
  return (
    <span className={grande ? estilos.avatarGrande : estilos.avatar} data-tipo={tipo} aria-hidden>
      {iniciaisDoNome(alvo.nome) || <IconeFrontendV2 nome="phone-line" />}
    </span>
  );
}

export function SeloRamal({ ramal }: { ramal: string }) {
  return <span className={estilos.ramal}>{ramal}</span>;
}

export const TOM_DA_SITUACAO: Record<SituacaoDoRamal, "verde" | "ambar" | "azul" | undefined> = {
  disponivel: "verde",
  em_ligacao: "ambar",
  grupo: "azul",
  offline: undefined,
};

export function BotaoIcone({
  icone,
  rotulo,
  onClick,
}: {
  icone: NomeIconeFrontendV2;
  rotulo: string;
  onClick: () => void;
}) {
  return (
    <button type="button" className={estilos.botaoIcone} aria-label={rotulo} title={rotulo} onClick={onClick}>
      <IconeFrontendV2 nome={icone} />
    </button>
  );
}

/** Teclas de 0–9, * e # sem modificador: o que o teclado físico manda para a janela. */
export function ehTeclaDeDiscagem(evento: { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean }): boolean {
  return /^[0-9*#]$/.test(evento.key) && !evento.ctrlKey && !evento.metaKey && !evento.altKey;
}
