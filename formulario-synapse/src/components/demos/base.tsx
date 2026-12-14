"use client";

import { motion } from "framer-motion";
import { useCallback, useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { Icone } from "@/components/ui/icone";
import { Avatar, PERSONAGENS } from "@/components/ui/avatar";
import { useMovimentoReduzido } from "@/hooks/use-movimento-reduzido";

export const EASE = [0.2, 0.8, 0.2, 1] as const;
export const MOLA = { type: "spring", stiffness: 260, damping: 26 } as const;

/**
 * Avança pelos quadros de uma demonstração (03, regras gerais):
 * cada quadro dura o tempo indicado; o último fica 1,5 s parado e o ciclo recomeça.
 * Com movimento reduzido, fica parado no quadro final.
 */
export function useQuadros(duracoes: number[], chave: unknown = null) {
  const reduzido = useMovimentoReduzido();
  const total = duracoes.length;
  const [quadro, setQuadro] = useState(reduzido ? total - 1 : 0);
  const [ciclo, setCiclo] = useState(0);
  const reiniciar = useCallback(() => {
    setQuadro(0);
    setCiclo((c) => c + 1);
  }, []);

  useEffect(() => {
    if (reduzido) {
      setQuadro(total - 1);
      return;
    }
    setQuadro(0);
  }, [chave, reduzido, total]);

  useEffect(() => {
    if (reduzido) return;
    const ultimo = quadro === total - 1;
    const id = setTimeout(() => setQuadro((q) => (ultimo ? 0 : q + 1)), duracoes[quadro] + (ultimo ? 1500 : 0));
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quadro, ciclo, reduzido, total]);

  return { quadro, reiniciar, reduzido, ciclo };
}

export function MolduraDemo({
  titulo,
  legenda,
  quadro,
  reiniciar,
  compacta,
  children,
  altura = 330,
  fundo,
}: {
  titulo?: string;
  legenda?: string[] | string;
  quadro?: number;
  reiniciar?: () => void;
  compacta?: boolean;
  children: React.ReactNode;
  altura?: number;
  fundo?: string;
}) {
  const passos = Array.isArray(legenda) ? legenda : null;
  return (
    <div className={cn("flex flex-col", compacta ? "gap-2 p-3" : "gap-3")}>
      {!compacta && titulo && (
        <div className="flex items-center justify-between gap-3">
          <p className="flex items-center gap-2 text-sm font-semibold text-texto">
            <span className="flex size-6 items-center justify-center rounded-full bg-roxo-suave text-roxo">
              <Icone nome="RiPlayFill" size={13} />
            </span>
            {titulo}
          </p>
          {reiniciar && (
            <button type="button" onClick={reiniciar} className="flex size-8 items-center justify-center rounded-full text-texto-suave transition hover:rotate-[-90deg] hover:bg-fundo-2 hover:text-texto" aria-label="Repetir demonstração">
              <Icone nome="RiRestartLine" size={17} />
            </button>
          )}
        </div>
      )}
      <div
        className={cn("relative overflow-hidden rounded-[18px] ring-1 ring-[#e8e2d8]", fundo ?? "bg-[#fbfaf7]")}
        style={{ height: compacta ? Math.round(altura * 0.86) : altura }}
      >
        <div className={cn("absolute inset-0", compacta && "origin-top-left")}>{children}</div>
      </div>
      {passos ? (
        <ol className={cn("flex flex-wrap gap-x-3 gap-y-1 text-[13px] leading-snug", compacta && "text-xs")}>
          {passos.map((p, i) => (
            <li key={p} className={cn("flex items-center gap-1.5 transition-colors duration-300", quadro !== undefined && i <= quadro ? "text-texto" : "text-texto-fraco")}>
              <span className={cn("flex size-4.5 items-center justify-center rounded-full text-[10px] font-bold transition-colors duration-300", quadro !== undefined && i <= quadro ? "bg-roxo text-white" : "bg-fundo-2 text-texto-fraco")}>
                {i + 1}
              </span>
              {p}
            </li>
          ))}
        </ol>
      ) : legenda ? (
        <p className={cn("text-[13px] text-texto-suave", compacta && "text-xs")}>{legenda}</p>
      ) : null}
    </div>
  );
}

type Quem = keyof typeof PERSONAGENS;

export function Pessoa({ quem, tamanho = 40, rotulo, className, apagado }: { quem: Quem; tamanho?: number; rotulo?: React.ReactNode; className?: string; apagado?: boolean }) {
  const p = PERSONAGENS[quem];
  return (
    <div className={cn("flex flex-col items-center gap-1", className)}>
      <div className={cn("transition-[filter,opacity] duration-500", apagado && "opacity-40 grayscale")}>
        <Avatar nome={p.nome} cor={p.cor} tamanho={tamanho} />
      </div>
      <span className="text-xs font-semibold text-texto">{p.nome}</span>
      {rotulo && <span className="text-[11px] text-texto-suave">{rotulo}</span>}
    </div>
  );
}

export function Assistente({ tamanho = 36, nome = "Assistente" }: { tamanho?: number; nome?: string }) {
  return <Avatar nome={nome} ia tamanho={tamanho} />;
}

export function Bolha({
  lado,
  children,
  className,
  layoutId,
  atraso = 0,
}: {
  lado: "cliente" | "ia" | "atendente";
  children: React.ReactNode;
  className?: string;
  layoutId?: string;
  atraso?: number;
}) {
  return (
    <motion.div
      layout
      layoutId={layoutId}
      initial={{ opacity: 0, y: 10, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, scale: 0.96 }}
      transition={{ duration: 0.35, ease: EASE, delay: atraso }}
      className={cn(
        "max-w-[85%] rounded-2xl px-3 py-2 text-[13px] leading-snug shadow-[0_1px_2px_rgb(20_33_61/0.06)]",
        lado === "cliente" && "self-start rounded-bl-md bg-white text-texto",
        lado === "ia" && "self-end rounded-br-md bg-roxo-suave text-[#2b2266]",
        lado === "atendente" && "self-end rounded-br-md bg-azul-suave text-azul-profundo",
        className,
      )}
    >
      {children}
    </motion.div>
  );
}

export function Digitando({ className }: { className?: string }) {
  return (
    <div className={cn("flex items-center gap-1 rounded-2xl rounded-br-md bg-roxo-suave px-3 py-2.5", className)}>
      <span className="pontinho size-1.5 rounded-full bg-roxo" />
      <span className="pontinho size-1.5 rounded-full bg-roxo" />
      <span className="pontinho size-1.5 rounded-full bg-roxo" />
    </div>
  );
}

/** Cartão de conversa (Maria, Seu João…) que viaja entre caixas com layoutId. */
export function CartaoConversa({ quem, layoutId, texto, className, selo }: { quem: Quem; layoutId?: string; texto?: string; className?: string; selo?: React.ReactNode }) {
  const p = PERSONAGENS[quem];
  return (
    <motion.div
      layout
      layoutId={layoutId}
      transition={MOLA}
      className={cn("flex items-center gap-2 rounded-xl bg-white px-2.5 py-2 shadow-[0_4px_14px_-6px_rgb(20_33_61/0.25)] ring-1 ring-[#ece6dc]", className)}
    >
      <Avatar nome={p.nome} cor={p.cor} tamanho={24} className="ring-0" />
      <div className="min-w-0">
        <p className="text-[12px] font-semibold leading-tight">{p.nome}</p>
        {texto && <p className="truncate text-[10.5px] text-texto-suave">{texto}</p>}
      </div>
      {selo}
    </motion.div>
  );
}

export function Relogio({ hora, className, escuro }: { hora: string; className?: string; escuro?: boolean }) {
  return (
    <div className={cn("flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold tabular-nums shadow-cartao", escuro ? "bg-azul-profundo text-white" : "bg-white text-texto", className)}>
      <Icone nome="RiTimeLine" size={15} />
      <motion.span key={hora} initial={{ y: -8, opacity: 0 }} animate={{ y: 0, opacity: 1 }}>
        {hora}
      </motion.span>
    </div>
  );
}

export function Dedo({ x, y, tocando }: { x: number | string; y: number | string; tocando?: boolean }) {
  return (
    <motion.div className="pointer-events-none absolute z-20" initial={false} animate={{ left: x, top: y }} transition={{ duration: 0.6, ease: EASE }}>
      <motion.div animate={{ scale: tocando ? 0.85 : 1 }} className="relative">
        {tocando && <motion.span className="absolute -left-3 -top-3 size-10 rounded-full bg-roxo/25" initial={{ scale: 0.3, opacity: 1 }} animate={{ scale: 1.4, opacity: 0 }} transition={{ duration: 0.6 }} />}
        <Icone nome="RiHand" size={30} className="text-azul-profundo drop-shadow-[0_2px_4px_rgb(0_0_0/0.25)]" />
      </motion.div>
    </motion.div>
  );
}
