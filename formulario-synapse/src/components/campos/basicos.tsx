"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useId, useRef, useState } from "react";
import type { Campo, Respostas } from "@/dados/tipos";
import { texto } from "@/dados/fluxo";
import type { Arquivos } from "@/dados/padroes";
import { cn } from "@/lib/utils";
import { Icone } from "@/components/ui/icone";
import { Interruptor } from "@/components/ui/interruptor";
import { Avatar } from "@/components/ui/avatar";

type Props<T extends Campo["tipo"]> = {
  campo: Extract<Campo, { tipo: T }>;
  valor: unknown;
  definir: (v: unknown) => void;
  r: Respostas;
};

export const classeEntrada =
  "w-full rounded-2xl border border-linha bg-superficie px-4 py-3.5 text-base text-texto placeholder:text-texto-fraco shadow-[inset_0_1px_2px_rgb(20_33_61/0.03)] outline-none transition-all duration-200 hover:border-linha-forte focus:border-[var(--acento)] focus:shadow-[0_0_0_4px_color-mix(in_srgb,var(--acento)_14%,transparent)]";

export function Rotulo({ rotulo, ajuda, htmlFor, opcional }: { rotulo?: string; ajuda?: string; htmlFor?: string; opcional?: boolean }) {
  if (!rotulo) return null;
  return (
    <div className="mb-2.5">
      <label htmlFor={htmlFor} className="text-[15px] font-semibold text-texto">
        {rotulo}
        {opcional && <span className="ml-2 text-[13px] font-normal text-texto-fraco">opcional</span>}
      </label>
      {ajuda && <p className="mt-0.5 text-sm text-texto-suave">{ajuda}</p>}
    </div>
  );
}

function mascararTelefone(v: string) {
  const d = v.replace(/\D/g, "").slice(0, 11);
  if (d.length <= 2) return d.length ? `(${d}` : "";
  if (d.length <= 3) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 7) return `(${d.slice(0, 2)}) ${d.slice(2, 3)} ${d.slice(3)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 3)} ${d.slice(3, 7)}-${d.slice(7)}`;
}

export function CampoTexto({ campo, valor, definir, r }: Props<"texto">) {
  const id = useId();
  const v = (valor as string | undefined) ?? "";
  const comum = {
    id,
    value: v,
    placeholder: texto(campo.placeholder, r),
    maxLength: campo.max,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      definir(campo.mascara === "telefone" ? mascararTelefone(e.target.value) : e.target.value),
  };
  return (
    <div>
      <Rotulo rotulo={texto(campo.rotulo, r)} ajuda={texto(campo.ajuda, r)} htmlFor={id} opcional={campo.opcional} />
      {campo.inicios && (
        <div className="mb-3 flex flex-wrap gap-2">
          {campo.inicios.map((inicio) => (
            <button
              key={inicio}
              type="button"
              onClick={() => definir(inicio.replace(/…$/, " "))}
              className="rounded-full border border-dashed border-linha-forte bg-superficie/60 px-3.5 py-2 text-left text-sm text-texto-suave transition hover:border-[var(--acento)] hover:text-[var(--acento)]"
            >
              {inicio}
            </button>
          ))}
        </div>
      )}
      {campo.multilinha ? (
        <textarea {...comum} rows={4} className={cn(classeEntrada, "min-h-28 resize-y leading-relaxed")} />
      ) : (
        <input {...comum} inputMode={campo.mascara === "telefone" ? "tel" : undefined} className={classeEntrada} />
      )}
      <div className="mt-2 flex items-center justify-between gap-3">
        {campo.respostaRapida ? (
          <button
            type="button"
            onClick={() => definir(campo.respostaRapida)}
            className={cn(
              "rounded-full px-3.5 py-1.5 text-sm font-medium ring-1 transition",
              v === campo.respostaRapida ? "bg-[var(--acento)] text-white ring-transparent" : "text-texto-suave ring-linha hover:ring-linha-forte",
            )}
          >
            {campo.respostaRapida}
          </button>
        ) : (
          <span />
        )}
        {campo.max && <span className="text-xs tabular-nums text-texto-fraco">{v.length}/{campo.max}</span>}
      </div>
    </div>
  );
}

export function CampoChips({ campo, valor, definir, r }: Props<"chips">) {
  const marcados = (valor as string[] | undefined) ?? [];
  const [outroAberto, setOutroAberto] = useState(false);
  const [outro, setOutro] = useState("");
  const extras = marcados.filter((m) => !campo.opcoes.some((o) => o.valor === m));
  const alternar = (v: string) => {
    if (campo.unica) definir(marcados.includes(v) ? [] : [v]);
    else definir(marcados.includes(v) ? marcados.filter((m) => m !== v) : [...marcados, v]);
  };
  const adicionarOutro = () => {
    const t = outro.trim();
    if (t) definir(campo.unica ? [t] : [...marcados, t]);
    setOutro("");
    setOutroAberto(false);
  };
  return (
    <div>
      <Rotulo rotulo={texto(campo.rotulo, r)} ajuda={texto(campo.ajuda, r)} opcional={campo.opcional} />
      <div className="flex flex-wrap gap-2.5">
        {[...campo.opcoes, ...extras.map((valor) => ({ valor, icone: undefined }))].map((o, i) => {
          const ativo = marcados.includes(o.valor);
          return (
            <motion.button
              key={o.valor}
              type="button"
              layout
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.025, duration: 0.3, ease: [0.2, 0.8, 0.2, 1] }}
              whileTap={{ scale: 0.96 }}
              onClick={() => alternar(o.valor)}
              aria-pressed={ativo}
              className={cn(
                "group inline-flex min-h-11 items-center gap-2 rounded-full border px-4 py-2 text-left text-[15px] transition-colors duration-200",
                ativo
                  ? "border-[var(--acento)] bg-[var(--acento-suave)] font-medium text-texto"
                  : "border-linha bg-superficie text-texto-suave hover:border-linha-forte hover:text-texto",
              )}
            >
              <span
                className={cn(
                  "flex size-5 items-center justify-center rounded-full transition-all duration-200",
                  ativo ? "bg-[var(--acento)] text-white" : "bg-fundo-2 text-texto-fraco",
                )}
              >
                {ativo ? <Check /> : o.icone ? <Icone nome={o.icone} size={13} /> : <span className="size-1.5 rounded-full bg-current" />}
              </span>
              {o.valor}
            </motion.button>
          );
        })}
        {campo.outro &&
          (outroAberto ? (
            <div className="flex items-center gap-1 rounded-full border border-[var(--acento)] bg-superficie py-1 pl-4 pr-1">
              <input
                autoFocus
                value={outro}
                onChange={(e) => setOutro(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    e.stopPropagation();
                    adicionarOutro();
                  }
                  if (e.key === "Escape") setOutroAberto(false);
                }}
                placeholder="Escreva aqui"
                className="w-40 bg-transparent text-base outline-none"
              />
              <button type="button" onClick={adicionarOutro} className="rounded-full bg-[var(--acento)] px-3 py-1.5 text-sm font-semibold text-white">
                Adicionar
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setOutroAberto(true)}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-dashed border-linha-forte px-4 text-[15px] text-texto-suave transition hover:border-[var(--acento)] hover:text-[var(--acento)]"
            >
              <Icone nome="RiAddLine" size={16} /> Outro
            </button>
          ))}
      </div>
    </div>
  );
}

export function Check({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={cn("size-3", className)} fill="none" aria-hidden>
      <motion.path
        d="M3.5 8.5l3 3 6-7"
        stroke="currentColor"
        strokeWidth={2.2}
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={{ pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 0.18, ease: "easeOut" }}
      />
    </svg>
  );
}

export function CampoInterruptor({ campo, valor, definir, r }: Props<"interruptor">) {
  const ligado = valor !== false;
  const id = useId();
  return (
    <div className="rounded-[var(--radius-cartao)] border border-linha bg-superficie p-5 shadow-cartao">
      <div className="flex items-start justify-between gap-4">
        <label htmlFor={id} className="cursor-pointer pt-0.5 text-[16px] font-semibold leading-snug text-texto">
          {texto(campo.rotulo, r)}
        </label>
        <Interruptor id={id} checked={ligado} onCheckedChange={(c) => definir(c)} />
      </div>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {[
          { lado: true, t: texto(campo.ligado, r), rot: "Ligado" },
          { lado: false, t: texto(campo.desligado, r), rot: "Desligado" },
        ].map(({ lado, t, rot }) => (
          <button
            type="button"
            key={rot}
            onClick={() => definir(lado)}
            className={cn(
              "rounded-xl px-3.5 py-3 text-left text-sm leading-snug transition-all duration-300",
              ligado === lado ? "bg-[var(--acento-suave)] text-texto ring-1 ring-[var(--acento-borda)]" : "bg-fundo/70 text-texto-fraco hover:text-texto-suave",
            )}
          >
            <span className={cn("mb-1 block text-xs font-semibold", ligado === lado ? "text-[var(--acento)]" : "")}>{rot}</span>
            {t}
          </button>
        ))}
      </div>
    </div>
  );
}

export function CampoDeslizante({ campo, valor, definir, r }: Props<"deslizante">) {
  const v = (valor as number | undefined) ?? campo.padrao;
  const pct = ((v - campo.min) / (campo.max - campo.min)) * 100;
  const id = useId();
  return (
    <div className="rounded-[var(--radius-cartao)] border border-linha bg-superficie p-5 shadow-cartao">
      <Rotulo rotulo={texto(campo.rotulo, r)} htmlFor={id} />
      <div className="flex items-baseline justify-between gap-3">
        <motion.span key={v} initial={{ y: 6, opacity: 0.4 }} animate={{ y: 0, opacity: 1 }} className="text-3xl font-semibold tracking-tight tabular-nums">
          {campo.formatar(v)}
        </motion.span>
        {campo.humano && <span className="text-right text-sm text-texto-suave">{campo.humano(v)}</span>}
      </div>
      {campo.avatares && (
        <div className="mt-4 flex min-h-9 flex-wrap items-center">
          <AnimatePresence initial={false}>
            {Array.from({ length: Math.min(v, 30) }).map((_, i) => (
              <motion.span
                key={i}
                initial={{ scale: 0, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0, opacity: 0 }}
                transition={{ type: "spring", stiffness: 500, damping: 25 }}
                className="-ml-1.5 first:ml-0"
              >
                <Avatar nome={"ABCDEFGHIJLMNOPRSTUVZ"[i % 21]} cor={["#e07a5f", "#3d9a8b", "#d4a03b", "#6d8ec9", "#b5838d", "#7d8b6a"][i % 6]} tamanho={30} />
              </motion.span>
            ))}
          </AnimatePresence>
          {v > 30 && <span className="ml-2 text-sm font-medium text-texto-suave">+ muitos</span>}
        </div>
      )}
      <div className="relative mt-5 h-11">
        <div className="absolute inset-x-0 top-1/2 h-2 -translate-y-1/2 rounded-full bg-fundo-2" />
        <div className="absolute left-0 top-1/2 h-2 -translate-y-1/2 rounded-full bg-[var(--acento)]" style={{ width: `${pct}%` }} />
        <div
          className="pointer-events-none absolute top-1/2 size-7 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-[var(--acento)] bg-white shadow-[0_3px_10px_rgb(20_33_61/0.2)]"
          style={{ left: `${pct}%` }}
        />
        <input
          id={id}
          type="range"
          min={campo.min}
          max={campo.max}
          step={campo.passo ?? 1}
          value={v}
          onChange={(e) => definir(Number(e.target.value))}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        />
      </div>
      <div className="mt-1 flex justify-between text-xs text-texto-fraco tabular-nums">
        <span>{campo.formatar(campo.min)}</span>
        <span>{campo.formatar(campo.max)}</span>
      </div>
    </div>
  );
}

export function CampoSegmentado({ campo, valor, definir, r }: Props<"segmentado">) {
  return (
    <div>
      <Rotulo rotulo={texto(campo.rotulo, r)} ajuda={texto(campo.ajuda, r)} opcional={campo.opcional} />
      <div className="inline-flex max-w-full flex-wrap gap-1 rounded-[18px] bg-fundo-2 p-1.5">
        {campo.opcoes.map((o) => {
          const ativo = valor === o.valor;
          return (
            <button
              key={o.valor}
              type="button"
              onClick={() => definir(o.valor)}
              aria-pressed={ativo}
              className={cn("relative min-h-11 rounded-xl px-4 text-[15px] font-medium transition-colors", ativo ? "text-texto" : "text-texto-suave hover:text-texto")}
            >
              {ativo && (
                <motion.span
                  layoutId={`seg-${campo.id}`}
                  className="absolute inset-0 rounded-xl bg-superficie shadow-cartao ring-1 ring-[var(--acento-borda)]"
                  transition={{ type: "spring", stiffness: 500, damping: 38 }}
                />
              )}
              <span className="relative flex items-center gap-1.5">
                {texto(o.titulo, r)}
                {o.recomendado && <span className="size-1.5 rounded-full bg-[var(--acento)]" title="Recomendado" />}
              </span>
            </button>
          );
        })}
      </div>
      {campo.opcoes.some((o) => o.recomendado) && (
        <p className="mt-2 flex items-center gap-1.5 text-xs text-texto-fraco">
          <span className="size-1.5 rounded-full bg-[var(--acento)]" /> Recomendado para a maioria
        </p>
      )}
    </div>
  );
}

export function CampoNota({ campo, r }: Props<"nota">) {
  const tons = {
    info: "bg-azul-suave text-azul-profundo ring-azul-borda",
    ia: "bg-roxo-suave text-[#3b2a9e] ring-roxo-borda",
    atencao: "bg-atencao-suave text-[#7a5408] ring-[#f1dca6]",
  };
  return (
    <motion.div
      initial={{ opacity: 0, y: -4 }}
      animate={{ opacity: 1, y: 0 }}
      className={cn("flex items-start gap-3 rounded-2xl px-4 py-3 text-sm leading-snug ring-1", tons[campo.tom ?? "info"])}
    >
      <Icone nome={campo.icone ?? "RiInformationLine"} size={18} className="mt-px shrink-0" />
      {texto(campo.texto, r)}
    </motion.div>
  );
}

const NOMES_ARQUIVOS = ["atendimento-maria.png", "conversa-orcamento.jpg", "venda-fechada.mp4", "print-whatsapp-04.png", "print-whatsapp-05.png"];

export function CampoArquivo({ campo, valor, definir, r }: Props<"arquivo">) {
  const v = (valor as Arquivos | undefined) ?? { arquivos: [], depois: false };
  const entrada = useRef<HTMLInputElement>(null);
  const [arrastando, setArrastando] = useState(false);
  const adicionar = (nomes: string[]) => definir({ ...v, arquivos: [...v.arquivos, ...nomes], depois: false });
  const simular = () => adicionar([NOMES_ARQUIVOS[v.arquivos.length % NOMES_ARQUIVOS.length]]);
  return (
    <div>
      <Rotulo rotulo={texto(campo.rotulo, r)} ajuda={campo.dica && campo.rotulo ? campo.dica : undefined} opcional={campo.opcional} />
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setArrastando(true);
        }}
        onDragLeave={() => setArrastando(false)}
        onDrop={(e) => {
          e.preventDefault();
          setArrastando(false);
          adicionar(Array.from(e.dataTransfer.files).map((f) => f.name));
        }}
        className={cn(
          "relative rounded-[var(--radius-cartao)] border-2 border-dashed bg-superficie/70 p-5 transition-all",
          arrastando ? "border-[var(--acento)] bg-[var(--acento-suave)]" : "border-linha-forte",
          v.depois && "opacity-60",
        )}
      >
        <input
          ref={entrada}
          type="file"
          multiple
          className="hidden"
          onChange={(e) => adicionar(Array.from(e.target.files ?? []).map((f) => f.name))}
        />
        <div className="flex flex-wrap items-center gap-4">
          <span className="flex size-12 items-center justify-center rounded-2xl bg-[var(--acento-suave)] text-[var(--acento)]">
            <Icone nome="RiUploadCloud2Line" size={24} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-semibold">
              Arraste aqui ou{" "}
              <button type="button" onClick={() => entrada.current?.click()} className="text-[var(--acento)] underline-offset-4 hover:underline">
                toque para escolher
              </button>
            </p>
            <p className="text-sm text-texto-suave">{campo.dica}</p>
          </div>
          {campo.meta && (
            <div className="flex items-center gap-2">
              {Array.from({ length: campo.meta }).map((_, i) => (
                <motion.span
                  key={i}
                  animate={{ scale: i < v.arquivos.length ? [1, 1.25, 1] : 1 }}
                  className={cn("size-3 rounded-full", i < v.arquivos.length ? "bg-sucesso" : "bg-fundo-2 ring-1 ring-linha-forte")}
                />
              ))}
              <span className="text-sm font-semibold tabular-nums">
                {Math.min(v.arquivos.length, campo.meta)}/{campo.meta}
              </span>
            </div>
          )}
        </div>
        <AnimatePresence initial={false}>
          {v.arquivos.length > 0 && (
            <motion.ul initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} className="mt-4 grid gap-2 overflow-hidden">
              {v.arquivos.map((a, i) => (
                <motion.li
                  key={`${a}-${i}`}
                  initial={{ opacity: 0, x: -8 }}
                  animate={{ opacity: 1, x: 0 }}
                  className="flex items-center gap-3 rounded-xl bg-fundo px-3 py-2 text-sm"
                >
                  <Icone nome={a.endsWith(".mp4") ? "RiVideoLine" : "RiImageLine"} size={16} className="text-texto-suave" />
                  <span className="min-w-0 flex-1 truncate">{a}</span>
                  <Icone nome="RiCheckboxCircleFill" size={16} className="text-sucesso" />
                  <button
                    type="button"
                    aria-label={`Remover ${a}`}
                    onClick={() => definir({ ...v, arquivos: v.arquivos.filter((_, j) => j !== i) })}
                    className="text-texto-fraco hover:text-texto"
                  >
                    <Icone nome="RiCloseLine" size={16} />
                  </button>
                </motion.li>
              ))}
            </motion.ul>
          )}
        </AnimatePresence>
        <button type="button" onClick={simular} className="mt-3 text-xs text-texto-fraco underline-offset-4 hover:underline">
          Simular envio de um arquivo (mockup)
        </button>
      </div>
      {campo.aviso && (
        <p className="mt-2.5 flex items-center gap-2 text-sm text-texto-suave">
          <Icone nome="RiShieldCheckLine" size={16} className="text-sucesso" /> {campo.aviso}
        </p>
      )}
      {campo.mandoDepois && (
        <button
          type="button"
          onClick={() => definir({ ...v, depois: !v.depois })}
          aria-pressed={v.depois}
          className={cn(
            "mt-3 inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-[15px] ring-1 transition",
            v.depois ? "bg-sucesso-suave font-medium text-sucesso ring-[#bfe3cf]" : "text-texto-suave ring-linha hover:ring-linha-forte",
          )}
        >
          <Icone nome={campo.mandoDepois.includes("WhatsApp") ? "RiWhatsappLine" : "RiTimeLine"} size={17} />
          {campo.mandoDepois}
          {v.depois && <Check className="size-3.5" />}
        </button>
      )}
    </div>
  );
}
