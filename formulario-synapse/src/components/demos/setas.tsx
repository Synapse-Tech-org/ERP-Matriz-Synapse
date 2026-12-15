"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Icone } from "@/components/ui/icone";
import { cn } from "@/lib/utils";

const ROXO = "#6e56f8";

/** Frase que explica, em linguagem simples, o que está acontecendo no quadro atual. */
export function Narracao({ texto, className }: { texto: string; className?: string }) {
  return (
    <div className={cn("flex min-h-[52px] items-center gap-2.5 rounded-2xl bg-white px-3 py-2 ring-1 ring-[#ece6dc]", className)}>
      <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-roxo-suave text-roxo">
        <Icone nome="RiInformationLine" size={14} />
      </span>
      <AnimatePresence mode="wait" initial={false}>
        <motion.p
          key={texto}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4, transition: { duration: 0.2 } }}
          transition={{ duration: 0.5, ease: [0.2, 0.8, 0.2, 1] }}
          className="text-[13px] leading-snug text-texto"
        >
          {texto}
        </motion.p>
      </AnimatePresence>
    </div>
  );
}

/** Curva pontilhada que "anda" de um ponto do topo (de) até um ponto da base (para). Valores de 0 a 1 na largura. */
export function Conexao({ de = 0.5, para, ativa, altura = 40, cor = ROXO, className }: { de?: number; para: number; ativa: boolean; altura?: number; cor?: string; className?: string }) {
  const a = de * 100;
  const b = para * 100;
  return (
    <div className={cn("pointer-events-none relative w-full shrink-0", className)} style={{ height: altura }} aria-hidden>
      <motion.svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible" initial={false} animate={{ opacity: ativa ? 1 : 0 }} transition={{ duration: 0.7, ease: "easeInOut" }}>
        <motion.path
          d={`M ${a} 0 C ${a} 65, ${b} 35, ${b} 100`}
          fill="none"
          stroke={cor}
          strokeWidth={2.5}
          strokeLinecap="round"
          strokeDasharray="1 8"
          vectorEffect="non-scaling-stroke"
          animate={{ strokeDashoffset: [0, -36] }}
          transition={{ duration: 2.2, ease: "linear", repeat: Infinity }}
        />
      </motion.svg>
      <motion.span
        className="absolute bottom-[-3px] -translate-x-1/2"
        style={{ left: `${b}%`, color: cor }}
        initial={false}
        animate={ativa ? { opacity: 1, y: [0, 3, 0] } : { opacity: 0, y: 0 }}
        transition={ativa ? { opacity: { duration: 0.5, delay: 0.35 }, y: { duration: 1.6, repeat: Infinity, ease: "easeInOut" } } : { duration: 0.4 }}
      >
        <Icone nome="RiArrowDownSLine" size={22} />
      </motion.span>
    </div>
  );
}

/** Seta horizontal pontilhada, da esquerda para a direita. */
export function SetaH({ ativa, largura = 56, cor = ROXO, className }: { ativa: boolean; largura?: number; cor?: string; className?: string }) {
  return (
    <motion.div className={cn("pointer-events-none relative h-6 shrink-0", className)} style={{ width: largura }} initial={false} animate={{ opacity: ativa ? 1 : 0 }} transition={{ duration: 0.7, ease: "easeInOut" }} aria-hidden>
      <svg viewBox="0 0 100 24" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
        <motion.path d="M 0 12 L 88 12" fill="none" stroke={cor} strokeWidth={2.5} strokeLinecap="round" strokeDasharray="1 8" vectorEffect="non-scaling-stroke" animate={{ strokeDashoffset: ativa ? [0, -36] : 0 }} transition={{ duration: 2.2, ease: "linear", repeat: Infinity }} />
      </svg>
      <motion.span className="absolute right-[-4px] top-1/2 -translate-y-1/2" style={{ color: cor }} animate={ativa ? { x: [0, 3, 0] } : { x: 0 }} transition={{ duration: 1.6, repeat: Infinity, ease: "easeInOut" }}>
        <Icone nome="RiArrowRightSLine" size={22} />
      </motion.span>
    </motion.div>
  );
}
