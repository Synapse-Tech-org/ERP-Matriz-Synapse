"use client";

import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { formatarDuracaoDoAudio } from "@/components/atendimentos/player-audio";
import { IconeFrontendV2 } from "@/components/shell/icone-frontend-v2";
import type { FonteDeTelefonia } from "@/lib/telefonia/porta";
import type { Canal } from "@/lib/telefonia/tipos";

import { estilos, preencher, useTextosTelefonia } from "./apoio";

/** Só uma gravação toca por vez na tela inteira (log, drawer e recados). */
interface Reproducao {
  atual: string | null;
  definir: (id: string | null) => void;
}

const ReproducaoContext = createContext<Reproducao | null>(null);

export function ProvedorDeReproducao({ children }: { children: ReactNode }) {
  const [atual, definir] = useState<string | null>(null);
  const valor = useMemo(() => ({ atual, definir }), [atual]);
  return <ReproducaoContext.Provider value={valor}>{children}</ReproducaoContext.Provider>;
}

function useReproducaoCompartilhada(): Reproducao {
  const contexto = useContext(ReproducaoContext);
  const [atualLocal, definirLocal] = useState<string | null>(null);
  return contexto ?? { atual: atualLocal, definir: definirLocal };
}

/** Passo da animação da demonstração; o áudio real usa o `timeupdate` do elemento. */
const PASSO_DA_DEMONSTRACAO_MS = 250;

/**
 * Estado de uma gravação. A cada play pede uma URL nova à fonte (o link do FS PBX expira em
 * 10 minutos) — a URL nunca é reaproveitada no play seguinte.
 */
function useGravacao(gravacaoId: string, duracaoSegundos: number, fonte: FonteDeTelefonia) {
  const { atual, definir } = useReproducaoCompartilhada();
  const tocando = atual === gravacaoId;
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState(false);
  const [posicao, setPosicao] = useState(0);
  const [url, setUrl] = useState<string | null>(null);
  const posicaoSimulada = useRef(0);
  const audio = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    if (!tocando || !fonte.simulaReproducao) return;
    const intervalo = window.setInterval(() => {
      posicaoSimulada.current += PASSO_DA_DEMONSTRACAO_MS / 1000;
      if (posicaoSimulada.current >= duracaoSegundos) {
        posicaoSimulada.current = 0;
        definir(null);
      }
      setPosicao(posicaoSimulada.current);
    }, PASSO_DA_DEMONSTRACAO_MS);
    return () => window.clearInterval(intervalo);
  }, [tocando, fonte.simulaReproducao, duracaoSegundos, definir]);

  useEffect(() => {
    const elemento = audio.current;
    if (!elemento || fonte.simulaReproducao) return;
    if (!tocando || !url) {
      elemento.pause();
      return;
    }
    elemento.play().catch(() => {
      setErro(true);
      definir(null);
    });
  }, [tocando, url, fonte.simulaReproducao, definir]);

  async function alternar() {
    if (tocando) {
      definir(null);
      return;
    }
    setCarregando(true);
    setErro(false);
    try {
      setUrl(await fonte.obterUrlDaGravacao(gravacaoId));
      definir(gravacaoId);
    } catch {
      setErro(true);
    } finally {
      setCarregando(false);
    }
  }

  const elementoDeAudio = fonte.simulaReproducao ? null : (
    <audio
      ref={audio}
      src={url ?? undefined}
      preload="none"
      onTimeUpdate={(evento) => setPosicao(evento.currentTarget.currentTime)}
      onEnded={() => {
        definir(null);
        setPosicao(0);
      }}
      onError={() => {
        setErro(true);
        definir(null);
      }}
    />
  );

  return { tocando, carregando, erro, posicao, alternar, elementoDeAudio };
}

/** Ondas fixas por gravação (derivadas do id), só decorativas. */
export function alturasDaOnda(id: string, barras: number): number[] {
  let semente = 0;
  for (const letra of id) semente = (semente * 31 + letra.charCodeAt(0)) >>> 0;
  return Array.from({ length: barras }, (_, i) => Math.round((0.35 + 0.65 * Math.abs(Math.sin(i * 0.55 + (semente % 7)))) * 100));
}

type Variante = "compacto" | "grande" | "recado";

const BARRAS: Record<Variante, number> = { compacto: 18, grande: 64, recado: 26 };

type Props = {
  gravacaoId: string;
  duracaoSegundos: number;
  fonte: FonteDeTelefonia;
  canal?: Canal;
  variante?: Variante;
  rotuloOuvir?: string;
  rotuloPausar?: string;
};

export function PlayerDeGravacao({
  gravacaoId,
  duracaoSegundos,
  fonte,
  canal = "fixo",
  variante = "compacto",
  rotuloOuvir,
  rotuloPausar,
}: Props) {
  const textos = useTextosTelefonia().player;
  const { tocando, carregando, erro, posicao, alternar, elementoDeAudio } = useGravacao(gravacaoId, duracaoSegundos, fonte);
  const ondas = alturasDaOnda(gravacaoId, BARRAS[variante]);
  const progresso = duracaoSegundos > 0 ? posicao / duracaoSegundos : 0;
  const tocadas = Math.round(progresso * ondas.length);
  const duracao = formatarDuracaoDoAudio(duracaoSegundos);
  const tempo = tocando || posicao > 0
    ? preencher(textos.progresso, { posicao: formatarDuracaoDoAudio(posicao), duracao })
    : duracao;
  const mensagemDeErro = erro && <p className={estilos.erroPlayer} role="alert">{textos.erro}</p>;

  const player = (
    <div className={estilos.player}>
      <button
        type="button"
        className={estilos.botaoPlay}
        data-tocando={tocando || undefined}
        disabled={carregando}
        aria-label={tocando ? rotuloPausar ?? textos.pausar : rotuloOuvir ?? textos.ouvir}
        aria-pressed={tocando}
        onClick={(evento) => {
          evento.stopPropagation();
          void alternar();
        }}
      >
        <IconeFrontendV2 nome={tocando ? "pause-fill" : "play-fill"} />
      </button>
      <div className={estilos.onda} data-canal={canal} aria-hidden>
        {ondas.map((altura, i) => (
          <span key={i} data-tocado={i < tocadas || undefined} style={{ height: `${altura}%` }} />
        ))}
      </div>
      {variante !== "grande" && <span className={estilos.tempoGravacao}>{tempo}</span>}
      {elementoDeAudio}
    </div>
  );

  if (variante !== "grande") {
    return (
      <div className="min-w-0">
        {player}
        {mensagemDeErro}
      </div>
    );
  }
  return (
    <div className={estilos.playerGrande}>
      {player}
      <div className={estilos.playerGrandeRodape}>
        <span>{formatarDuracaoDoAudio(posicao)}</span>
        <span>{duracao}</span>
      </div>
      {mensagemDeErro}
    </div>
  );
}
