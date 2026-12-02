"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { formatarDuracaoDoAudio } from "@/components/atendimentos/player-audio";
import { IconeFrontendV2 } from "@/components/shell/icone-frontend-v2";
import type { Agora, Canal, LigacaoAoVivo } from "@/lib/telefonia/tipos";

import { estilos, ICONE_DO_CANAL, preencher, useTextosTelefonia } from "./apoio";

const ORDEM_DOS_CANAIS: readonly Canal[] = ["whatsapp", "fixo", "interno"];
const UM_SEGUNDO = 1000;

/** Relógio local de 1 s, só enquanto a faixa está montada. Nenhuma consulta ao servidor. */
function useRelogio(): number {
  const [agora, setAgora] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setAgora(Date.now()), UM_SEGUNDO);
    return () => window.clearInterval(id);
  }, []);
  return agora;
}

function cronometro(inicio: string, agora: number): string {
  return formatarDuracaoDoAudio((agora - new Date(inicio).getTime()) / UM_SEGUNDO);
}

export function FaixaAgora({ dados }: { dados: Agora }) {
  const textos = useTextosTelefonia().agora;
  const agora = useRelogio();
  const [aberto, setAberto] = useState<Canal | null>(null);
  const fechar = useCallback(() => setAberto(null), []);
  const grupos = ORDEM_DOS_CANAIS
    .map((canal) => ({ canal, ligacoes: dados.aoVivo.filter((l) => l.canal === canal) }))
    .filter((grupo) => grupo.ligacoes.length > 0);

  return (
    <section className={estilos.faixa} aria-label={textos.titulo}>
      <div className={estilos.faixaRotulo}>
        <span className={estilos.pulso} aria-hidden />
        {textos.titulo}
      </div>
      <span className={estilos.faixaDivisor} aria-hidden />
      <div className={estilos.faixaLigacoes}>
        {grupos.length === 0 && <span className={estilos.faixaVazia}>{textos.nenhuma}</span>}
        {grupos.map(({ canal, ligacoes }) => (
          <GrupoAoVivo
            key={canal}
            canal={canal}
            ligacoes={ligacoes}
            agora={agora}
            aberto={aberto === canal}
            onAlternar={() => setAberto((atual) => (atual === canal ? null : canal))}
            onFechar={fechar}
          />
        ))}
      </div>
      <div className={estilos.faixaStats}>
        <span className={estilos.faixaStat} title={textos.linhasFixoDica}>
          <IconeFrontendV2 nome="phone-line" />
          {textos.linhasFixo}
          <strong>{preencher(textos.emUso, { emUso: dados.linhasFixoEmUso, total: dados.linhasFixoTotal })}</strong>
        </span>
        <span className={estilos.faixaStat} title={textos.recadosDica}>
          <IconeFrontendV2 nome="mail-volume-line" />
          {textos.recados}
          <strong>{dados.recadosNovos}</strong>
        </span>
      </div>
    </section>
  );
}

const TITULO_DA_LISTA = { fixo: "tituloFixo", whatsapp: "tituloWhatsapp", interno: "tituloInterno" } as const;

function GrupoAoVivo({
  canal,
  ligacoes,
  agora,
  aberto,
  onAlternar,
  onFechar,
}: {
  canal: Canal;
  ligacoes: LigacaoAoVivo[];
  agora: number;
  aberto: boolean;
  onAlternar: () => void;
  onFechar: () => void;
}) {
  const textos = useTextosTelefonia().agora;
  const raiz = useRef<HTMLDivElement>(null);
  const [primeira] = ligacoes;
  const varias = ligacoes.length > 1;
  const subtitulo = canal === "fixo" ? textos.linhasEmUso : textos.emCurso;
  const tituloDaLista = textos[TITULO_DA_LISTA[canal]];

  useEffect(() => {
    if (!aberto) return;
    function fecharFora(evento: PointerEvent) {
      if (!raiz.current?.contains(evento.target as Node)) onFechar();
    }
    function fecharEsc(evento: KeyboardEvent) {
      if (evento.key === "Escape") onFechar();
    }
    document.addEventListener("pointerdown", fecharFora);
    document.addEventListener("keydown", fecharEsc);
    return () => {
      document.removeEventListener("pointerdown", fecharFora);
      document.removeEventListener("keydown", fecharEsc);
    };
  }, [aberto, onFechar]);

  return (
    <div className={estilos.aoVivo} ref={raiz}>
      <div className={estilos.aoVivoCaixa} data-varias={varias || undefined} data-aberto={aberto || undefined}>
        <span className={estilos.chipAoVivo} data-canal={canal}>
          <IconeFrontendV2 nome={ICONE_DO_CANAL[canal]} />
        </span>
        <span className={estilos.equalizador} aria-hidden>
          <span />
          <span />
          <span />
        </span>
        <span>{primeira.quem}</span>
        <span className={estilos.aoVivoSeta} aria-hidden>
          <IconeFrontendV2 nome="arrow-left-right-line" />
        </span>
        <span className={estilos.aoVivoOutro}>{primeira.outro}</span>
        <span className={estilos.cronometro}>{cronometro(primeira.inicio, agora)}</span>
        {varias && (
          <button
            type="button"
            className={estilos.botaoMais}
            aria-expanded={aberto}
            aria-label={aberto ? textos.fecharLista : textos.verTodas}
            onClick={onAlternar}
          >
            {preencher(textos.mais, { n: ligacoes.length - 1 })}
            <IconeFrontendV2 nome={aberto ? "arrow-up-s-line" : "arrow-down-s-line"} />
          </button>
        )}
      </div>
      {aberto && (
        <div className={estilos.listaAoVivo} role="dialog" aria-label={tituloDaLista}>
          <div className={estilos.listaAoVivoTopo}>
            <span className="flex-1">{tituloDaLista}</span>
            <span>{preencher(subtitulo, { n: ligacoes.length })}</span>
          </div>
          {ligacoes.map((ligacao) => (
            <div key={ligacao.id} className={estilos.listaAoVivoItem}>
              <span className={estilos.chipAoVivo} data-canal={canal}>
                <IconeFrontendV2 nome={ICONE_DO_CANAL[canal]} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="truncate">{preencher(textos.conversa, { quem: ligacao.quem, outro: ligacao.outro })}</div>
                <div className={estilos.listaAoVivoDetalhe}>{ligacao.detalhe}</div>
              </div>
              <span className={estilos.cronometro}>{cronometro(ligacao.inicio, agora)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
