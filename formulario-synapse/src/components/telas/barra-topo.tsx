"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useState } from "react";
import type { Capitulo } from "@/dados/tipos";
import { capitulosVisiveis } from "@/dados/fluxo";
import { useFormulario } from "@/store/formulario";
import { useRespostas } from "@/hooks/use-respostas";
import { cn } from "@/lib/utils";
import { Icone } from "@/components/ui/icone";
import { Botao } from "@/components/ui/botao";

/** Barra de capítulos (01, §6): progresso em capítulos, clicável só nos já visitados. */
export function BarraTopo({ capituloAtual, revisao }: { capituloAtual?: Capitulo; revisao?: boolean }) {
  const r = useRespostas();
  const visitados = useFormulario((s) => s.visitados);
  const irPara = useFormulario((s) => s.irPara);
  const caps = capitulosVisiveis(r);
  const idx = revisao ? caps.length : caps.findIndex((c) => c.id === capituloAtual?.id);
  const [salvar, setSalvar] = useState(false);
  const progresso = (Math.max(idx, 0) + (revisao ? 0 : 0.5)) / caps.length;

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-linha/70 bg-fundo/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-[1500px] items-center gap-4 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="logo-synapse.jpg" alt="Synapse" className="size-9 shrink-0 rounded-xl object-cover shadow-cartao" />
            {/* anel de progresso no celular */}
            <div className="relative size-9 shrink-0 lg:hidden" aria-hidden>
              <svg viewBox="0 0 36 36" className="size-9 -rotate-90">
                <circle cx="18" cy="18" r="15" fill="none" stroke="var(--color-linha)" strokeWidth="3.5" />
                <motion.circle cx="18" cy="18" r="15" fill="none" stroke="var(--acento)" strokeWidth="3.5" strokeLinecap="round" animate={{ pathLength: progresso }} transition={{ duration: 0.6, ease: [0.2, 0.8, 0.2, 1] }} />
              </svg>
              <span className="absolute inset-0 flex items-center justify-center text-[10px] font-bold tabular-nums">{Math.min(idx + 1, caps.length)}</span>
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-texto-fraco">{revisao ? "Quase lá" : `Capítulo ${idx + 1} de ${caps.length}`}</p>
              <AnimatePresence mode="wait">
                <motion.p key={capituloAtual?.id ?? "rev"} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} className="truncate text-[14.5px] font-semibold">
                  {revisao ? "Revisão: esse é o seu CRM" : capituloAtual?.titulo}
                </motion.p>
              </AnimatePresence>
            </div>
          </div>

          <nav className="mx-auto hidden items-center gap-1.5 lg:flex" aria-label="Capítulos">
            {caps.map((c, i) => {
              const visitado = visitados.includes(`capa:${c.id}`);
              const atual = i === idx;
              const feito = i < idx || revisao;
              return (
                <button
                  key={c.id}
                  type="button"
                  disabled={!visitado || atual}
                  onClick={() => irPara(`capa:${c.id}`)}
                  title={c.titulo}
                  className={cn("group relative flex h-8 items-center justify-center rounded-full transition-all duration-300", atual ? "w-auto px-3" : "w-8", visitado && !atual && "hover:bg-fundo-2")}
                >
                  {atual && <motion.span layoutId="cap-atual" className="absolute inset-0 rounded-full bg-[var(--acento-suave)] ring-1 ring-[var(--acento-borda)]" transition={{ type: "spring", stiffness: 400, damping: 35 }} />}
                  <span
                    className={cn(
                      "relative flex size-5 items-center justify-center rounded-full text-[10px] font-bold transition-colors",
                      feito ? "bg-[var(--acento)] text-white" : atual ? "text-[var(--acento)]" : "bg-linha text-texto-fraco",
                    )}
                  >
                    {feito ? <Icone nome="RiCheckLine" size={12} /> : <Icone nome={c.icone} size={atual ? 15 : 11} />}
                  </span>
                  {atual && <span className="relative ml-1.5 text-xs font-semibold text-[var(--acento)]">{c.titulo}</span>}
                  {!atual && (
                    <span className="pointer-events-none absolute top-10 z-10 hidden whitespace-nowrap rounded-lg bg-azul-profundo px-2 py-1 text-[11px] text-white group-hover:block">{c.titulo}</span>
                  )}
                </button>
              );
            })}
          </nav>

          <Botao variante="fantasma" tamanho="p" className="ml-auto shrink-0 lg:ml-0" onClick={() => setSalvar(true)}>
            <Icone nome="RiBookmarkLine" />
            <span className="hidden sm:inline">Salvar e continuar depois</span>
            <span className="sm:hidden">Salvar</span>
          </Botao>
        </div>
        <div className="h-0.5 bg-transparent lg:hidden">
          <motion.div className="h-full bg-[var(--acento)]" animate={{ width: `${progresso * 100}%` }} />
        </div>
      </header>
      <ModalSalvar aberto={salvar} fechar={() => setSalvar(false)} />
    </>
  );
}

export function ModalSalvar({ aberto, fechar }: { aberto: boolean; fechar: () => void }) {
  return (
    <AnimatePresence>
      {aberto && (
        <motion.div className="fixed inset-0 z-50 flex items-end justify-center bg-azul-profundo/30 p-4 backdrop-blur-[2px] sm:items-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={fechar}>
          <motion.div
            role="dialog"
            aria-modal
            aria-labelledby="titulo-salvar"
            initial={{ y: 30, scale: 0.97, opacity: 0 }}
            animate={{ y: 0, scale: 1, opacity: 1 }}
            exit={{ y: 20, opacity: 0 }}
            transition={{ type: "spring", stiffness: 380, damping: 32 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-[26px] bg-superficie p-6 shadow-elevado"
          >
            <motion.div initial={{ scale: 0.5, rotate: -20 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 300, damping: 15, delay: 0.1 }} className="mb-4 flex size-14 items-center justify-center rounded-2xl bg-sucesso-suave text-sucesso">
              <Icone nome="RiLinksLine" size={28} />
            </motion.div>
            <h2 id="titulo-salvar" className="text-xl font-semibold">Link copiado</h2>
            <p className="mt-1.5 text-texto-suave">Suas respostas ficam salvas por 30 dias. Abra o link quando quiser e continue de onde parou.</p>
            <div className="mt-4 flex items-center gap-2 rounded-xl bg-fundo px-3 py-2.5 text-sm text-texto-suave ring-1 ring-linha">
              <Icone nome="RiLink" size={16} />
              <span className="truncate">synapse.app/formulario/a7k2-p9xq</span>
            </div>
            <p className="mt-2 text-xs text-texto-fraco">Link de exemplo: no mockup nada é enviado, as respostas ficam neste navegador.</p>
            <Botao className="mt-5 w-full" onClick={fechar}>Entendi</Botao>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
