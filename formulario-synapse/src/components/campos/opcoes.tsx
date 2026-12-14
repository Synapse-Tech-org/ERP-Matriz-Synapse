"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useState } from "react";
import type { Campo, Respostas } from "@/dados/tipos";
import { texto } from "@/dados/fluxo";
import { cn } from "@/lib/utils";
import { Icone } from "@/components/ui/icone";
import { usePainel } from "@/store/painel";
import { useDesktop } from "@/hooks/use-midia";
import { Demo } from "@/components/demos";
import { Check, Rotulo } from "./basicos";

type Props = {
  campo: Extract<Campo, { tipo: "opcoes" }>;
  valor: unknown;
  definir: (v: unknown) => void;
  r: Respostas;
};

/** CartaoOpcao (01, §8): ícone, título, explicação, selo "Recomendado", "Ver como funciona". */
export function CampoOpcoes({ campo, valor, definir, r }: Props) {
  const focar = usePainel((s) => s.focar);
  const desktop = useDesktop();
  const [demoAberta, setDemoAberta] = useState<string | null>(null);
  const colunas = campo.colunas ?? 1;

  return (
    <div>
      <Rotulo rotulo={texto(campo.rotulo, r)} ajuda={texto(campo.ajuda, r)} />
      <div
        role="radiogroup"
        className={cn("grid gap-3", colunas === 2 && "sm:grid-cols-2", colunas === 3 && "sm:grid-cols-3")}
        onMouseLeave={() => {
          const sel = campo.opcoes.find((o) => o.valor === valor);
          focar(sel?.demo ?? null, sel?.valor ?? null);
        }}
      >
        {campo.opcoes.map((o, i) => {
          const ativo = valor === o.valor;
          const compacto = colunas > 1 && !o.exemplo;
          const vertical = colunas === 3;
          return (
            <motion.div
              key={o.valor}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.05 + i * 0.05, duration: 0.35, ease: [0.2, 0.8, 0.2, 1] }}
              className={cn(
                "group relative rounded-[var(--radius-cartao)] border bg-superficie transition-[border-color,box-shadow,background] duration-200",
                ativo
                  ? "border-[var(--acento)] shadow-[0_0_0_4px_color-mix(in_srgb,var(--acento)_12%,transparent),var(--shadow-cartao)]"
                  : "border-linha shadow-cartao hover:border-linha-forte hover:shadow-elevado",
              )}
              onMouseEnter={() => desktop && focar(o.demo ?? null, o.valor)}
            >
              <button
                type="button"
                role="radio"
                aria-checked={ativo}
                onClick={() => {
                  definir(o.valor);
                  focar(o.demo ?? null, o.valor);
                }}
                className={cn("flex w-full gap-4 text-left", vertical ? "items-center p-4 sm:flex-col sm:items-start sm:gap-3" : compacto ? "items-center p-4" : "items-start p-5")}
              >
                {o.icone && (
                  <span
                    className={cn(
                      "flex shrink-0 items-center justify-center rounded-2xl transition-colors duration-300",
                      compacto ? "size-11" : "size-12",
                      ativo ? "bg-[var(--acento)] text-white" : "bg-fundo text-texto-suave group-hover:text-texto",
                    )}
                  >
                    <Icone nome={o.icone} size={compacto ? 21 : 23} />
                  </span>
                )}
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="text-[16.5px] font-semibold leading-snug">{texto(o.titulo, r)}</span>
                    {((o.recomendado && !o.semSelo) || (o.seloRecomendado && !o.recomendado)) && (
                      <span
                        className={cn(
                          "rounded-full px-2 py-0.5 text-[11.5px] font-semibold",
                          o.recomendado ? "bg-[var(--acento-suave)] text-[var(--acento)]" : "bg-fundo-2 text-texto-suave",
                        )}
                      >
                        {o.seloRecomendado ?? "Recomendado"}
                      </span>
                    )}
                  </span>
                  {o.descricao && <span className="mt-1 block text-[14.5px] leading-snug text-texto-suave">{texto(o.descricao, r)}</span>}
                  {o.exemplo && (
                    <span className="mt-3 block rounded-2xl rounded-tl-md bg-roxo-suave px-3.5 py-2.5 text-[14px] leading-snug text-[#2b2266]">
                      {texto(o.exemplo, r)}
                    </span>
                  )}
                </span>
                <span
                  className={cn(
                    "mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full border-2 transition-all duration-200",
                    vertical && "sm:absolute sm:right-4 sm:top-4 sm:mt-0",
                    ativo ? "border-[var(--acento)] bg-[var(--acento)] text-white" : "border-linha-forte bg-white",
                  )}
                >
                  {ativo && <Check />}
                </span>
                {desktop && i < 9 && (
                  <kbd className="absolute -left-2.5 top-1/2 hidden -translate-y-1/2 rounded-md bg-superficie px-1.5 text-[11px] font-medium text-texto-fraco ring-1 ring-linha group-hover:block">
                    {i + 1}
                  </kbd>
                )}
              </button>
              {o.demo && !desktop && (
                <div className="px-5 pb-4">
                  <button
                    type="button"
                    onClick={() => setDemoAberta(demoAberta === o.valor ? null : o.valor)}
                    className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-[var(--acento)]"
                  >
                    <Icone nome={demoAberta === o.valor ? "RiCloseCircleLine" : "RiPlayCircleLine"} size={18} />
                    {demoAberta === o.valor ? "Fechar demonstração" : "Ver como funciona"}
                  </button>
                  <AnimatePresence>
                    {demoAberta === o.valor && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: "auto", opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.3, ease: [0.2, 0.8, 0.2, 1] }}
                        className="overflow-hidden"
                      >
                        <div className="mt-2 overflow-hidden rounded-2xl bg-fundo">
                          <Demo id={o.demo} valor={o.valor} compacta />
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              )}
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}
