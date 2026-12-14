"use client";

import { AnimatePresence, motion } from "framer-motion";
import type { DemoId, FocoPrevia, Pergunta } from "@/dados/tipos";
import { useRespostas } from "@/hooks/use-respostas";
import { usePainel } from "@/store/painel";
import { cn } from "@/lib/utils";
import { Icone } from "@/components/ui/icone";
import { Demo } from "@/components/demos";
import { PreviaCRM } from "@/components/previa/previa-crm";

/**
 * Coluna da direita (01, §3): alterna entre prévia viva e demonstração.
 * Crossfade + leve escala (200–300 ms).
 */
export function PainelDireito({ pergunta, foco, pulso }: { pergunta?: Pergunta; foco: FocoPrevia; pulso?: FocoPrevia }) {
  const r = useRespostas();
  const { demoFoco, valorFoco, modo, verCRM, verDemo } = usePainel();
  const demo: DemoId | null = demoFoco ?? pergunta?.demo ?? null;
  const mostrandoDemo = !!demo && modo === "auto";

  return (
    <div className="flex h-full flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <div className="inline-flex rounded-full bg-fundo-2 p-1 text-[13px] font-semibold">
          {[
            { k: "crm", t: "Meu CRM", ic: "RiLayoutMasonryLine", ativo: !mostrandoDemo, on: verCRM, ok: true },
            { k: "demo", t: "Como funciona", ic: "RiPlayCircleLine", ativo: mostrandoDemo, on: verDemo, ok: !!demo },
          ].map((b) => (
            <button
              key={b.k}
              type="button"
              disabled={!b.ok}
              onClick={b.on}
              className={cn("relative flex items-center gap-1.5 rounded-full px-3.5 py-1.5 transition-colors disabled:opacity-40", b.ativo ? "text-texto" : "text-texto-suave hover:text-texto")}
            >
              {b.ativo && <motion.span layoutId="aba-painel" className="absolute inset-0 rounded-full bg-superficie shadow-cartao" transition={{ type: "spring", stiffness: 450, damping: 35 }} />}
              <Icone nome={b.ic} size={15} className="relative" />
              <span className="relative">{b.t}</span>
            </button>
          ))}
        </div>
        <span className="flex items-center gap-1.5 text-xs text-texto-fraco">
          <span className="relative flex size-2">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-sucesso opacity-50" />
            <span className="relative inline-flex size-2 rounded-full bg-sucesso" />
          </span>
          Atualiza enquanto você responde
        </span>
      </div>
      <div className="relative min-h-0 flex-1">
        <AnimatePresence mode="wait" initial={false}>
          {mostrandoDemo ? (
            <motion.div
              key={`demo-${demo}`}
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.98 }}
              transition={{ duration: 0.25, ease: [0.2, 0.8, 0.2, 1] }}
              className="rounded-[22px] bg-superficie p-4 shadow-elevado ring-1 ring-[#e3ddd2]"
            >
              <Demo id={demo} valor={valorFoco} />
            </motion.div>
          ) : (
            <motion.div key="crm" initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.98 }} transition={{ duration: 0.25, ease: [0.2, 0.8, 0.2, 1] }}>
              <PreviaCRM r={r} foco={foco} codigo={pergunta?.codigo} pulso={pulso} />
              <p className="mt-2.5 text-center text-xs text-texto-fraco">Prévia ilustrativa. Conversas e nomes de clientes são exemplos.</p>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
