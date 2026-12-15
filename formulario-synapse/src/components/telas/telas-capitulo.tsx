"use client";

import { motion } from "framer-motion";
import { useEffect } from "react";
import type { Capitulo, Pergunta } from "@/dados/tipos";
import { camposVisiveis, capitulosVisiveis, texto } from "@/dados/fluxo";
import { useRespostas } from "@/hooks/use-respostas";
import { useFormulario } from "@/store/formulario";
import { useMovimentoReduzido } from "@/hooks/use-movimento-reduzido";
import { Icone } from "@/components/ui/icone";
import { RenderCampo } from "@/components/campos/render-campo";

const EASE = [0.2, 0.8, 0.2, 1] as const;

/** TelaDeCapitulo (01, §8): faixa fina com o gradiente da marca, título, 1 frase, ilustração e tempo. */
export function TelaCapa({ capitulo }: { capitulo: Capitulo }) {
  const r = useRespostas();
  const caps = capitulosVisiveis(r);
  const n = caps.findIndex((c) => c.id === capitulo.id) + 1;
  return (
    <div className="flex min-h-[60vh] flex-col justify-center">
      <motion.div initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: 0.8, ease: EASE }} className="mb-8 h-1.5 w-28 origin-left rounded-full" style={{ background: "var(--gradiente-marca)" }} />
      <div className="relative mb-7 size-24">
        <motion.div
          initial={{ scale: 0.6, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: "spring", stiffness: 200, damping: 16, delay: 0.1 }}
          className="absolute inset-0 rounded-[30px] bg-[var(--acento-suave)] ring-1 ring-[var(--acento-borda)]"
        />
        <motion.div
          initial={{ rotate: -12, opacity: 0 }}
          animate={{ rotate: 6, opacity: 1 }}
          transition={{ type: "spring", stiffness: 160, damping: 12, delay: 0.25 }}
          className="absolute -right-3 -top-3 size-10 rounded-2xl"
          style={{ background: "var(--gradiente-marca)", opacity: 0.9 }}
        />
        <motion.span initial={{ y: 8, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.3 }} className="absolute inset-0 flex items-center justify-center text-[var(--acento)]">
          <Icone nome={capitulo.icone} size={42} />
        </motion.span>
      </div>
      <motion.p initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }} className="text-sm font-semibold text-[var(--acento)]">
        Capítulo {n} de {caps.length}
      </motion.p>
      <motion.h1 initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.28, ease: EASE }} className="mt-2 text-[34px] font-semibold leading-[1.08] tracking-[-0.02em] sm:text-[44px]">
        {capitulo.titulo}
      </motion.h1>
      <motion.p initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.36, ease: EASE }} className="mt-4 max-w-[34ch] text-lg leading-relaxed text-texto-suave">
        {texto(capitulo.capa, r)}
      </motion.p>
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.5 }} className="mt-6 flex flex-wrap gap-2 text-sm text-texto-suave">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-superficie px-3 py-1.5 ring-1 ring-linha">
          <Icone nome="RiTimeLine" size={15} /> cerca de {capitulo.tempo}
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-superficie px-3 py-1.5 ring-1 ring-linha">
          <Icone nome="RiQuestionLine" size={15} /> {capitulo.perguntas.filter((p) => !p.quando || p.quando(r)).length} perguntas
        </span>
        {capitulo.ia && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-roxo-suave px-3 py-1.5 font-medium text-roxo-escuro ring-1 ring-roxo-borda">
            <Icone nome="RiSparkling2Fill" size={15} /> Roxo é a assistente trabalhando
          </span>
        )}
      </motion.div>
    </div>
  );
}

/** Uma decisão por tela (regra 4). */
export function TelaPergunta({ pergunta, capitulo, indice, total, erro }: { pergunta: Pergunta; capitulo: Capitulo; indice: number; total: number; erro: string | null }) {
  const r = useRespostas();
  const delegar = useFormulario((s) => s.delegar);
  const delegada = useFormulario((s) => !!s.delegadas[pergunta.codigo]);
  const definir = useFormulario((s) => s.definir);
  const depois = pergunta.enviarDepois ? r[`${pergunta.codigo}.depois`] === true : false;
  const campos = camposVisiveis(pergunta, r);
  return (
    <div>
      <div className="mb-5 flex items-center gap-3">
        <div className="flex gap-1">
          {Array.from({ length: total }).map((_, i) => (
            <motion.span key={i} className="h-1.5 rounded-full" animate={{ width: i === indice ? 22 : 6, backgroundColor: i <= indice ? "var(--acento)" : "var(--color-linha-forte)" }} transition={{ duration: 0.35, ease: EASE }} />
          ))}
        </div>
        <span className="text-xs font-medium text-texto-fraco">
          {capitulo.titulo} · {indice + 1} de {total}
        </span>
        {!pergunta.obrigatoria && <span className="rounded-full bg-fundo-2 px-2 py-0.5 text-[11px] font-medium text-texto-suave">Opcional</span>}
      </div>
      <h1 className="text-balance text-[25px] font-semibold leading-[1.15] tracking-[-0.015em] sm:text-[31px]">{texto(pergunta.titulo, r)}</h1>
      {pergunta.explicacao && <p className="mt-3 max-w-[56ch] text-[16.5px] leading-relaxed text-texto-suave">{texto(pergunta.explicacao, r)}</p>}
      <div className="mt-7 space-y-6">
        {campos.map((c, i) => (
          <motion.div key={c.id + i} layout="position" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.04 * i, duration: 0.35, ease: EASE }}>
            <RenderCampo campo={c} r={r} />
          </motion.div>
        ))}
      </div>
      {pergunta.enviarDepois && (
        <button
          type="button"
          role="checkbox"
          aria-checked={depois}
          onClick={() => definir(`${pergunta.codigo}.depois`, !depois)}
          className={`mt-5 flex w-full items-center gap-3 rounded-2xl px-4 py-3 text-left text-[15px] ring-1 transition-colors duration-300 ${depois ? "bg-[var(--acento-suave)] text-texto ring-[var(--acento)]" : "bg-superficie/70 text-texto-suave ring-linha-forte hover:text-texto"}`}
        >
          <span className={`flex size-5 shrink-0 items-center justify-center rounded-md ring-1 transition-colors ${depois ? "bg-[var(--acento)] text-white ring-[var(--acento)]" : "bg-white ring-linha-forte"}`}>
            {depois && <Icone nome="RiCheckLine" size={14} />}
          </span>
          <Icone nome="RiWhatsappLine" size={18} className="shrink-0" />
          {texto(pergunta.enviarDepois, r)}
        </button>
      )}
      {pergunta.rodape && (
        <p className="mt-5 flex items-start gap-2 rounded-2xl bg-roxo-suave/70 px-4 py-3 text-sm text-[#3b2a9e] ring-1 ring-roxo-borda">
          <Icone nome="RiShieldCheckLine" size={17} className="mt-px shrink-0" /> {texto(pergunta.rodape, r)}
        </p>
      )}
      {pergunta.delegavel && (
        <button type="button" onClick={() => delegar(pergunta)} className="group mt-5 inline-flex items-center gap-2 text-[15px] text-texto-suave transition hover:text-[var(--acento)]">
          <Icone nome="RiQuestionLine" size={18} />
          <span className="underline decoration-linha-forte underline-offset-4 group-hover:decoration-[var(--acento)]">Não sei, escolham por mim</span>
          {delegada && <span className="rounded-full bg-[var(--acento-suave)] px-2 py-0.5 text-xs font-semibold text-[var(--acento)]">A Synapse decide</span>}
        </button>
      )}
      <div aria-live="polite" className="min-h-6">
        {erro && (
          <motion.p initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} className="mt-4 text-[15px] font-medium text-[#9a6510]">
            {erro}
          </motion.p>
        )}
      </div>
    </div>
  );
}

/** UI-04: peça do CRM "encaixa" + microfrase (1,5 s). */
export function TelaFim({ capitulo }: { capitulo: Capitulo }) {
  const avancar = useFormulario((s) => s.avancar);
  const reduzido = useMovimentoReduzido();
  useEffect(() => {
    const id = setTimeout(avancar, reduzido ? 2600 : 1900);
    return () => clearTimeout(id);
  }, [avancar, reduzido]);
  return (
    <div className="flex min-h-[60vh] flex-col items-start justify-center">
      <motion.div initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", stiffness: 260, damping: 14 }} className="mb-6 flex size-20 items-center justify-center rounded-[26px] bg-[var(--acento)] text-white shadow-[0_16px_40px_-12px_var(--acento)]">
        <svg viewBox="0 0 24 24" className="size-10" fill="none">
          <motion.path d="M5 12.5l4.5 4.5L19 7.5" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay: 0.25, duration: 0.45 }} />
        </svg>
      </motion.div>
      <motion.p initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3, ease: EASE }} className="max-w-[20ch] text-[32px] font-semibold leading-tight tracking-[-0.02em] sm:text-[40px]">
        {capitulo.microfrase}
      </motion.p>
      <motion.button type="button" onClick={avancar} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.8 }} className="mt-6 text-sm font-medium text-texto-suave hover:text-texto">
        Continuar →
      </motion.button>
    </div>
  );
}
