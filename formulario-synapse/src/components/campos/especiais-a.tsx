"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useState } from "react";
import type { Campo, Respostas } from "@/dados/tipos";
import { texto } from "@/dados/fluxo";
import { ramoDe } from "@/dados/ramos";
import { SETORES_SUGERIDOS, type Gestao, type Horario, type Pessoa, type Setor } from "@/dados/padroes";
import { cn } from "@/lib/utils";
import { Icone } from "@/components/ui/icone";
import { Interruptor } from "@/components/ui/interruptor";
import { Avatar } from "@/components/ui/avatar";
import { Check, Rotulo, classeEntrada } from "./basicos";

export type PropsEspecial = {
  campo: Extract<Campo, { tipo: "especial" }>;
  valor: unknown;
  definir: (v: unknown) => void;
  r: Respostas;
};

const entradaPequena =
  "w-full rounded-xl border border-linha bg-superficie px-3 py-2.5 text-base outline-none transition focus:border-[var(--acento)] focus:shadow-[0_0_0_3px_color-mix(in_srgb,var(--acento)_14%,transparent)]";

function Contador({ valor, definir, min = 0, max = 99, rotulo }: { valor: number; definir: (v: number) => void; min?: number; max?: number; rotulo: string }) {
  return (
    <div className="inline-flex items-center gap-1 rounded-full bg-fundo p-1 ring-1 ring-linha" aria-label={rotulo}>
      <button type="button" aria-label="Menos" onClick={() => definir(Math.max(min, valor - 1))} className="flex size-9 items-center justify-center rounded-full text-texto-suave hover:bg-superficie">
        <Icone nome="RiSubtractLine" size={16} />
      </button>
      <span className="w-7 text-center font-semibold tabular-nums">{valor}</span>
      <button type="button" aria-label="Mais" onClick={() => definir(Math.min(max, valor + 1))} className="flex size-9 items-center justify-center rounded-full text-texto-suave hover:bg-superficie">
        <Icone nome="RiAddLine" size={16} />
      </button>
    </div>
  );
}

/* ───────────────────────── GradeSemana (FS-03.01) */
const HORAS = Array.from({ length: 33 }, (_, i) => {
  const m = 6 * 60 + i * 30;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
});
const pos = (h: string) => {
  const [hh, mm] = h.split(":").map(Number);
  return ((hh * 60 + mm - 360) / (22 * 60 - 360)) * 100;
};

export function GradeSemana({ valor, definir }: PropsEspecial) {
  const h = valor as Horario;
  const mudarDia = (i: number, d: Partial<Horario["dias"][number]>) => definir({ ...h, dias: h.dias.map((x, j) => (j === i ? { ...x, ...d } : x)) });
  const copiar = () => {
    const seg = h.dias[0];
    definir({ ...h, dias: h.dias.map((x, j) => (j < 5 ? { ...x, aberto: seg.aberto, inicio: seg.inicio, fim: seg.fim } : x)) });
  };
  return (
    <div className="space-y-4">
      <div className="rounded-[var(--radius-cartao)] border border-linha bg-superficie p-2 shadow-cartao sm:p-3">
        {h.dias.map((d, i) => (
          <div key={d.dia} className={cn("grid grid-cols-[52px_1fr] items-center gap-3 rounded-xl px-2 py-2 sm:grid-cols-[64px_48px_1fr]", i % 2 && "bg-fundo/60")}>
            <span className="text-sm font-semibold">{d.curto}</span>
            <div className="hidden sm:block">
              <Interruptor checked={d.aberto} onCheckedChange={(c) => mudarDia(i, { aberto: c })} aria-label={`${d.dia} aberto`} />
            </div>
            <div className="min-w-0">
              {d.aberto ? (
                <div className="flex flex-col gap-2">
                  <div className="relative hidden h-2 w-full rounded-full bg-fundo-2 md:block">
                    <motion.div
                      layout
                      className="absolute inset-y-0 rounded-full bg-[var(--acento)]"
                      style={{ left: `${pos(d.inicio)}%`, width: `${pos(d.fim) - pos(d.inicio)}%` }}
                    />
                    {h.almoco && (
                      <div className="absolute inset-y-0 bg-white/80" style={{ left: `${pos(h.almocoInicio)}%`, width: `${pos(h.almocoFim) - pos(h.almocoInicio)}%` }} />
                    )}
                  </div>
                  <div className="flex flex-nowrap items-center gap-2">
                  <select value={d.inicio} onChange={(e) => mudarDia(i, { inicio: e.target.value })} className="rounded-lg border border-linha bg-superficie px-2 py-1.5 text-[15px] tabular-nums" aria-label={`${d.dia} abre`}>
                    {HORAS.map((x) => <option key={x}>{x}</option>)}
                  </select>
                  <span className="text-texto-fraco">às</span>
                  <select value={d.fim} onChange={(e) => mudarDia(i, { fim: e.target.value })} className="rounded-lg border border-linha bg-superficie px-2 py-1.5 text-[15px] tabular-nums" aria-label={`${d.dia} fecha`}>
                    {HORAS.map((x) => <option key={x}>{x}</option>)}
                  </select>
                  <button type="button" onClick={() => mudarDia(i, { aberto: false })} className="text-xs text-texto-fraco underline-offset-2 hover:underline sm:hidden">
                    fechar
                  </button>
                  </div>
                </div>
              ) : (
                <button type="button" onClick={() => mudarDia(i, { aberto: true })} className="text-sm text-texto-fraco hover:text-texto">
                  Fechado <span className="sm:hidden">· toque para abrir</span>
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
      <button type="button" onClick={copiar} className="inline-flex items-center gap-2 text-sm font-semibold text-[var(--acento)]">
        <Icone nome="RiFileCopyLine" size={16} /> Copiar segunda para todos os dias úteis
      </button>
      <div className="rounded-[var(--radius-cartao)] border border-linha bg-superficie p-4 shadow-cartao">
        <div className="flex items-center justify-between gap-3">
          <span className="font-semibold">Tem intervalo de almoço?</span>
          <Interruptor checked={h.almoco} onCheckedChange={(c) => definir({ ...h, almoco: c })} />
        </div>
        <AnimatePresence>
          {h.almoco && (
            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
              <div className="flex items-center gap-2 pt-3">
                <select value={h.almocoInicio} onChange={(e) => definir({ ...h, almocoInicio: e.target.value })} className="rounded-lg border border-linha px-2 py-1.5 tabular-nums">
                  {HORAS.map((x) => <option key={x}>{x}</option>)}
                </select>
                <span className="text-texto-fraco">às</span>
                <select value={h.almocoFim} onChange={(e) => definir({ ...h, almocoFim: e.target.value })} className="rounded-lg border border-linha px-2 py-1.5 tabular-nums">
                  {HORAS.map((x) => <option key={x}>{x}</option>)}
                </select>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

/* ───────────────────────── ConstrutorDeSetores (FS-02.03) */
export function ConstrutorSetores({ valor, definir }: PropsEspecial) {
  const setores = valor as Setor[];
  const [novo, setNovo] = useState("");
  const mudar = (i: number, d: Partial<Setor>) => definir(setores.map((s, j) => (j === i ? { ...s, ...d } : s)));
  return (
    <div className="space-y-3">
      <div className="grid gap-2.5 sm:grid-cols-2">
        {setores.map((s, i) => (
          <motion.div
            key={s.nome}
            layout
            transition={{ layout: { duration: 0.3, ease: [0.2, 0.8, 0.2, 1] } }}
            className={cn(
              "rounded-[18px] border bg-superficie transition-colors",
              s.ativo ? "border-[var(--acento)] shadow-[0_0_0_3px_color-mix(in_srgb,var(--acento)_10%,transparent)] sm:col-span-2" : "border-linha",
            )}
          >
            <button type="button" onClick={() => mudar(i, { ativo: !s.ativo })} className="flex w-full items-center gap-3 p-3.5 text-left" aria-pressed={s.ativo}>
              <span className={cn("flex size-10 items-center justify-center rounded-xl transition-colors", s.ativo ? "bg-[var(--acento)] text-white" : "bg-fundo text-texto-suave")}>
                <Icone nome={s.icone} size={20} />
              </span>
              <span className="flex-1 font-semibold">{s.nome}</span>
              <span className={cn("flex size-6 items-center justify-center rounded-full border-2", s.ativo ? "border-[var(--acento)] bg-[var(--acento)] text-white" : "border-linha-forte")}>
                {s.ativo && <Check />}
              </span>
            </button>
            <AnimatePresence initial={false}>
              {s.ativo && (
                <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                  <div className="grid gap-3 border-t border-linha px-3.5 pb-3.5 pt-3 sm:grid-cols-[auto_1fr] sm:items-end">
                    <div>
                      <span className="mb-1.5 block text-xs font-semibold text-texto-suave">Pessoas nesse setor</span>
                      <Contador valor={s.pessoas} definir={(v) => mudar(i, { pessoas: v })} min={1} rotulo="Pessoas nesse setor" />
                    </div>
                    <label className="block">
                      <span className="mb-1.5 block text-xs font-semibold text-texto-suave">O que os clientes procuram aqui?</span>
                      <input value={s.procuram} onChange={(e) => mudar(i, { procuram: e.target.value })} placeholder={`Ex.: ${s.sugestao}`} className={entradaPequena} />
                    </label>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        ))}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const n = novo.trim();
          if (!n) return;
          definir([...setores, { nome: n, icone: "RiFolder3Line", ativo: true, pessoas: 1, procuram: "", sugestao: "o assunto principal desse setor" }]);
          setNovo("");
        }}
        className="flex gap-2"
      >
        <input value={novo} onChange={(e) => setNovo(e.target.value)} placeholder="Criar setor (ex.: Instalação)" className={cn(entradaPequena, "flex-1")} />
        <button type="submit" className="inline-flex items-center gap-1.5 rounded-xl bg-fundo-2 px-4 text-sm font-semibold text-texto hover:bg-linha">
          <Icone nome="RiAddLine" size={16} /> Criar setor
        </button>
      </form>
    </div>
  );
}

/* ───────────────────────── Gestor / subgestor / atendentes (FS-02.05) */
export function ListaPessoas({ valor, definir, r }: PropsEspecial) {
  const g = valor as Gestao;
  const setores = ((r["FS-02.03"] as Setor[] | undefined) ?? []).filter((s) => s.ativo && r["FS-02.02"] === "sim");
  const [verEquipe, setVerEquipe] = useState(g.atendentes.length > 0);
  const linha = (p: Pessoa, mudar: (p: Pessoa) => void, papel: string, cor: string, remover?: () => void) => (
    <div className="grid grid-cols-[auto_1fr] items-center gap-3 sm:grid-cols-[auto_1fr_1fr_auto]">
      <Avatar nome={p.nome || papel} cor={cor} tamanho={36} />
      <input value={p.nome} onChange={(e) => mudar({ ...p, nome: e.target.value })} placeholder={`Nome do(a) ${papel.toLowerCase()}`} className={entradaPequena} aria-label={`Nome ${papel}`} />
      <input value={p.whatsapp} onChange={(e) => mudar({ ...p, whatsapp: e.target.value })} placeholder="WhatsApp" inputMode="tel" className={cn(entradaPequena, "col-start-2 sm:col-start-auto")} aria-label={`WhatsApp ${papel}`} />
      {remover ? (
        <button type="button" onClick={remover} aria-label="Remover" className="col-start-2 justify-self-start text-texto-fraco hover:text-texto sm:col-start-auto">
          <Icone nome="RiDeleteBin6Line" size={18} />
        </button>
      ) : (
        <span className="hidden sm:block sm:w-[18px]" />
      )}
    </div>
  );
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2 text-center text-[13px] leading-snug text-texto-suave">
        {[
          ["RiVipCrown2Line", "Gestor(a)", "vê tudo, configura tudo"],
          ["RiShieldUserLine", "Subgestor(a)", "ajuda a acompanhar o time"],
          ["RiUser3Line", "Atendente", "vê só os clientes dele"],
        ].map(([ic, t, d]) => (
          <div key={t} className="rounded-2xl bg-superficie p-3 ring-1 ring-linha">
            <Icone nome={ic} size={20} className="mx-auto mb-1 text-[var(--acento)]" />
            <b className="block text-texto">{t}</b>
            {d}
          </div>
        ))}
      </div>
      <div className="space-y-3 rounded-[var(--radius-cartao)] border border-linha bg-superficie p-4 shadow-cartao">
        <p className="text-sm font-semibold">Gestor(a)</p>
        {linha(g.gestor, (p) => definir({ ...g, gestor: p }), "Gestor", "#1f74e0")}
        {g.subgestor ? (
          <>
            <p className="pt-2 text-sm font-semibold">Subgestor(a)</p>
            {linha(g.subgestor, (p) => definir({ ...g, subgestor: p }), "Subgestor", "#0c2a43", () => definir({ ...g, subgestor: null }))}
          </>
        ) : (
          <button type="button" onClick={() => definir({ ...g, subgestor: { nome: "", whatsapp: "" } })} className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--acento)]">
            <Icone nome="RiAddLine" size={16} /> Adicionar subgestor(a)
          </button>
        )}
      </div>
      <div className="rounded-[var(--radius-cartao)] border border-dashed border-linha-forte bg-superficie/60 p-4">
        <div className="flex items-center justify-between gap-3">
          <span className="text-[15px] font-semibold">Quer já listar o nome de cada atendente?</span>
          <Interruptor checked={verEquipe} onCheckedChange={setVerEquipe} />
        </div>
        {!verEquipe && <p className="mt-1 text-sm text-texto-suave">Pode pular. Mando depois.</p>}
        <AnimatePresence>
          {verEquipe && (
            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
              <div className="space-y-2.5 pt-4">
                {g.atendentes.map((a, i) => (
                  <div key={i} className="grid grid-cols-[1fr_1fr] gap-2 sm:grid-cols-[1fr_1fr_1fr_auto]">
                    <input value={a.nome} onChange={(e) => definir({ ...g, atendentes: g.atendentes.map((x, j) => (j === i ? { ...x, nome: e.target.value } : x)) })} placeholder="Nome" className={entradaPequena} />
                    {setores.length > 0 ? (
                      <select value={a.setor ?? ""} onChange={(e) => definir({ ...g, atendentes: g.atendentes.map((x, j) => (j === i ? { ...x, setor: e.target.value } : x)) })} className={entradaPequena}>
                        <option value="">Setor</option>
                        {setores.map((s) => <option key={s.nome}>{s.nome}</option>)}
                      </select>
                    ) : (
                      <span className="hidden sm:block" />
                    )}
                    <input value={a.whatsapp} onChange={(e) => definir({ ...g, atendentes: g.atendentes.map((x, j) => (j === i ? { ...x, whatsapp: e.target.value } : x)) })} placeholder="WhatsApp" className={entradaPequena} />
                    <button type="button" onClick={() => definir({ ...g, atendentes: g.atendentes.filter((_, j) => j !== i) })} aria-label="Remover" className="justify-self-start text-texto-fraco hover:text-texto">
                      <Icone nome="RiDeleteBin6Line" size={18} />
                    </button>
                  </div>
                ))}
                <button type="button" onClick={() => definir({ ...g, atendentes: [...g.atendentes, { nome: "", whatsapp: "", setor: "" }] })} className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--acento)]">
                  <Icone nome="RiUserAddLine" size={16} /> Adicionar atendente
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

/* ───────────────────────── Volume no WhatsApp (FS-04.02) */
const FAIXAS: [string, number][] = [["até 5", 5], ["6–20", 15], ["21–50", 35], ["51–100", 75], ["mais de 100", 120]];
export function Volume({ valor, definir }: PropsEspecial) {
  const v = valor as { dia: number; mes: number };
  return (
    <div className="space-y-4">
      <div>
        <Rotulo rotulo="Por dia" />
        <div className="flex flex-wrap gap-2">
          {FAIXAS.map(([t, n]) => (
            <button
              key={t}
              type="button"
              onClick={() => definir({ dia: n, mes: n * 22 })}
              className={cn("min-h-11 rounded-full px-4 text-[15px] ring-1 transition", v.dia === n ? "bg-[var(--acento)] font-semibold text-white ring-transparent" : "bg-superficie text-texto-suave ring-linha hover:ring-linha-forte")}
            >
              {t}
            </button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <label className="rounded-[var(--radius-cartao)] border border-linha bg-superficie p-4 shadow-cartao">
          <span className="text-sm text-texto-suave">Clientes por dia</span>
          <input type="number" min={0} value={v.dia} onChange={(e) => definir({ dia: Number(e.target.value), mes: Number(e.target.value) * 22 })} className="mt-1 block w-full bg-transparent text-3xl font-semibold tabular-nums outline-none" />
        </label>
        <label className="rounded-[var(--radius-cartao)] border border-linha bg-superficie p-4 shadow-cartao">
          <span className="text-sm text-texto-suave">Por mês (calculado)</span>
          <input type="number" min={0} value={v.mes} onChange={(e) => definir({ ...v, mes: Number(e.target.value) })} className="mt-1 block w-full bg-transparent text-3xl font-semibold tabular-nums outline-none" />
        </label>
      </div>
      <p className="text-sm text-texto-fraco">Calculamos o mês com 22 dias úteis. Pode corrigir.</p>
    </div>
  );
}

/* ───────────────────────── 5 bolhas estilo WhatsApp (FS-04.03) */
export function Bolhas({ valor, definir, r }: PropsEspecial) {
  const bolhas = valor as string[];
  const ramo = ramoDe(r);
  const fantasmas = [ramo.primeiraMensagem, ...ramo.outrasMensagens];
  const preenchidas = bolhas.filter((b) => b.trim()).length;
  return (
    <div className="rounded-[var(--radius-cartao)] bg-[#efe7dd] p-4 shadow-cartao ring-1 ring-[#e4d9cb] sm:p-5" style={{ backgroundImage: "radial-gradient(rgb(0 0 0 / 0.035) 1px, transparent 1px)", backgroundSize: "14px 14px" }}>
      <div className="mb-3 flex items-center justify-between text-xs font-semibold text-[#6b5d4f]">
        <span className="flex items-center gap-1.5"><Icone nome="RiWhatsappLine" size={15} /> Como o cliente escreve</span>
        <span className="tabular-nums">{preenchidas}/5</span>
      </div>
      <div className="space-y-2.5">
        {bolhas.map((b, i) => (
          <motion.div key={i} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.06 }} className="flex">
            <div className="relative max-w-[92%] rounded-2xl rounded-tl-sm bg-white px-3.5 py-2 shadow-[0_1px_1px_rgb(0_0_0/0.08)]">
              <textarea
                value={b}
                rows={1}
                onChange={(e) => definir(bolhas.map((x, j) => (j === i ? e.target.value : x)))}
                placeholder={`Ex.: ${fantasmas[i]}`}
                aria-label={`Exemplo ${i + 1}`}
                className="field-sizing-content block min-w-56 max-w-full resize-none bg-transparent text-[15px] leading-snug outline-none placeholder:text-[#a89a8a]"
              />
              <span className="mt-0.5 block text-right text-[10.5px] text-[#a89a8a]">{`0${9 + i}`.slice(-2)}:{i * 7 + 12}</span>
            </div>
          </motion.div>
        ))}
      </div>
    </div>
  );
}

/* ───────────────────────── Lista de textos (passos, sempre/nunca, mensagens rápidas, nome da assistente) */
export function ListaTexto({ campo, valor, definir, r }: PropsEspecial) {
  const p = (campo.props ?? {}) as { exemplos?: string[]; numerada?: boolean; rotuloItem?: string; adicionar?: string; max?: number; icone?: string; cor?: string; multilinha?: boolean; modo?: string };
  if (p.modo === "nome-assistente") return <NomeAssistente valor={valor} definir={definir} />;
  const itens = (valor as string[]).length ? (valor as string[]) : [""];
  const cor = p.cor === "sucesso" ? "text-sucesso" : p.cor === "atencao" ? "text-atencao" : "text-[var(--acento)]";
  return (
    <div>
      <Rotulo rotulo={texto(campo.rotulo, r)} opcional={campo.opcional} />
      <div className="space-y-2">
        <AnimatePresence initial={false}>
          {itens.map((item, i) => (
            <motion.div key={i} initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="flex items-start gap-2.5">
              <span className={cn("mt-3 flex size-7 shrink-0 items-center justify-center rounded-full bg-superficie text-xs font-semibold ring-1 ring-linha", cor)}>
                {p.numerada ? i + 1 : <Icone nome={p.icone ?? "RiChat1Line"} size={15} />}
              </span>
              {p.multilinha ? (
                <textarea
                  value={item}
                  rows={2}
                  onChange={(e) => definir(itens.map((x, j) => (j === i ? e.target.value : x)))}
                  placeholder={p.exemplos?.[i] ? `Ex.: ${p.exemplos[i]}` : p.rotuloItem ? `${p.rotuloItem} ${i + 1}` : "Escreva aqui"}
                  className={cn(classeEntrada, "py-3")}
                />
              ) : (
                <input
                  value={item}
                  onChange={(e) => definir(itens.map((x, j) => (j === i ? e.target.value : x)))}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && item.trim() && itens.length < (p.max ?? 10)) {
                      e.preventDefault();
                      e.stopPropagation();
                      definir([...itens, ""]);
                    }
                  }}
                  placeholder={p.exemplos?.[i] ? `Ex.: ${p.exemplos[i]}` : p.rotuloItem ? `${p.rotuloItem} ${i + 1}` : "Escreva aqui"}
                  className={classeEntrada}
                />
              )}
              {itens.length > 1 && (
                <button type="button" aria-label="Remover" onClick={() => definir(itens.filter((_, j) => j !== i))} className="mt-4 text-texto-fraco hover:text-texto">
                  <Icone nome="RiCloseLine" size={18} />
                </button>
              )}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
      {itens.length < (p.max ?? 10) && (
        <button type="button" onClick={() => definir([...itens, ""])} className="mt-3 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-[var(--acento)]">
          <Icone nome="RiAddLine" size={16} /> {p.adicionar ?? "Adicionar"}
        </button>
      )}
    </div>
  );
}

const SUGESTOES_NOME = ["Sofia", "Clara", "Bia", "Leo"];
function NomeAssistente({ valor, definir }: { valor: unknown; definir: (v: unknown) => void }) {
  const v = (valor as string) ?? "";
  return (
    <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} className="rounded-[var(--radius-cartao)] border border-roxo-borda bg-roxo-suave/60 p-4">
      <div className="flex items-center gap-4">
        <motion.div key={v.charAt(0)} initial={{ scale: 0.6, rotate: -10 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 400, damping: 18 }}>
          <Avatar nome={v || "?"} ia tamanho={52} />
        </motion.div>
        <div className="flex-1">
          <label className="mb-1.5 block text-sm font-semibold" htmlFor="nome-assistente">Nome da assistente</label>
          <input id="nome-assistente" value={v} onChange={(e) => definir(e.target.value)} placeholder="Ex.: Sofia" className={entradaPequena} />
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {SUGESTOES_NOME.map((n) => (
          <button key={n} type="button" onClick={() => definir(n)} className={cn("rounded-full px-3.5 py-1.5 text-sm ring-1 transition", v === n ? "bg-roxo text-white ring-transparent" : "bg-white text-texto-suave ring-roxo-borda hover:text-roxo")}>
            {n}
          </button>
        ))}
      </div>
      <p className="mt-2.5 text-xs text-texto-suave">O avatar é a inicial em círculo, sem foto de pessoa real.</p>
    </motion.div>
  );
}

/* ───────────────────────── Gravar áudio (FS-10.01, só visual) */
export function GravarAudio({ valor, definir }: PropsEspecial) {
  const gravado = valor === true;
  const [gravando, setGravando] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-superficie p-3 ring-1 ring-linha">
      <button
        type="button"
        onClick={() => {
          if (gravando) {
            setGravando(false);
            definir(true);
          } else setGravando(true);
        }}
        className={cn("flex size-11 items-center justify-center rounded-full text-white transition", gravando ? "bg-[#d64545]" : "bg-azul-profundo")}
        aria-label={gravando ? "Parar gravação" : "Gravar áudio"}
      >
        <Icone nome={gravando ? "RiStopFill" : "RiMicLine"} size={20} />
      </button>
      <div className="flex-1 text-sm">
        <b className="block">{gravando ? "Gravando…" : gravado ? "Áudio gravado (0:42)" : "Prefiro gravar um áudio"}</b>
        <span className="text-texto-suave">{gravando ? "Toque para parar" : "Conte do seu jeito, a gente transcreve."}</span>
      </div>
      {gravando && (
        <div className="flex h-8 items-center gap-0.5">
          {Array.from({ length: 18 }).map((_, i) => (
            <motion.span key={i} className="w-1 rounded-full bg-[#d64545]" animate={{ height: [6, 10 + ((i * 7) % 18), 6] }} transition={{ repeat: Infinity, duration: 0.8, delay: i * 0.05 }} />
          ))}
        </div>
      )}
    </div>
  );
}

/* ───────────────────────── Profissionais (FS-12.01) e tipos de consulta (FS-12.02) */
export function Profissionais({ valor, definir }: PropsEspecial) {
  const lista = valor as { nome: string; especialidade: string }[];
  return (
    <div className="space-y-2.5">
      {lista.map((p, i) => (
        <motion.div key={i} layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="flex items-center gap-3 rounded-[18px] border border-linha bg-superficie p-3 shadow-cartao">
          <Avatar nome={p.nome.replace(/^Dra?\.\s*/, "") || "?"} cor={["#3d9a8b", "#e07a5f", "#6d8ec9", "#d4a03b"][i % 4]} tamanho={40} />
          <div className="grid flex-1 gap-2 sm:grid-cols-2">
            <input value={p.nome} onChange={(e) => definir(lista.map((x, j) => (j === i ? { ...x, nome: e.target.value } : x)))} placeholder="Ex.: Dra. Ana Lima" className={entradaPequena} />
            <input value={p.especialidade} onChange={(e) => definir(lista.map((x, j) => (j === i ? { ...x, especialidade: e.target.value } : x)))} placeholder="Ex.: Ginecologia" className={entradaPequena} />
          </div>
          {lista.length > 1 && (
            <button type="button" aria-label="Remover" onClick={() => definir(lista.filter((_, j) => j !== i))} className="text-texto-fraco hover:text-texto">
              <Icone nome="RiCloseLine" size={18} />
            </button>
          )}
        </motion.div>
      ))}
      <button type="button" onClick={() => definir([...lista, { nome: "", especialidade: "" }])} className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-[var(--acento)]">
        <Icone nome="RiUserAddLine" size={16} /> Adicionar profissional
      </button>
    </div>
  );
}

export function TiposConsulta({ valor, definir }: PropsEspecial) {
  const lista = valor as { nome: string; orientacao: string }[];
  return (
    <div className="space-y-2.5">
      {lista.map((p, i) => (
        <motion.div key={i} layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="rounded-[18px] border border-linha bg-superficie p-3 shadow-cartao">
          <div className="flex items-center gap-2">
            <Icone nome="RiStethoscopeLine" size={18} className="text-[var(--acento)]" />
            <input value={p.nome} onChange={(e) => definir(lista.map((x, j) => (j === i ? { ...x, nome: e.target.value } : x)))} placeholder={i === 0 ? "Ex.: Ultrassom pélvico" : "Tipo de consulta ou exame"} className={cn(entradaPequena, "font-semibold")} />
            {lista.length > 1 && (
              <button type="button" aria-label="Remover" onClick={() => definir(lista.filter((_, j) => j !== i))} className="text-texto-fraco hover:text-texto">
                <Icone nome="RiCloseLine" size={18} />
              </button>
            )}
          </div>
          <input value={p.orientacao} onChange={(e) => definir(lista.map((x, j) => (j === i ? { ...x, orientacao: e.target.value } : x)))} placeholder={i === 0 ? "Orientação: beber 1 litro de água 1 hora antes e não urinar" : "Orientação ao paciente (opcional)"} className={cn(entradaPequena, "mt-2 text-sm")} />
        </motion.div>
      ))}
      {lista.length < 50 && (
        <button type="button" onClick={() => definir([...lista, { nome: "", orientacao: "" }])} className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-[var(--acento)]">
          <Icone nome="RiAddLine" size={16} /> Adicionar tipo
        </button>
      )}
    </div>
  );
}

export { SETORES_SUGERIDOS };
