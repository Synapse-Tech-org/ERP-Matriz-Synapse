"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useMemo, useState } from "react";
import type { FocoPrevia } from "@/dados/tipos";
import { capitulosVisiveis, perguntasVisiveis, resumoDaPergunta, texto } from "@/dados/fluxo";
import type { Arquivos } from "@/dados/padroes";
import { comPadroes } from "@/dados/padroes";
import { nomeEmpresa } from "@/dados/ramos";
import { useRespostas } from "@/hooks/use-respostas";
import { useMovimentoReduzido } from "@/hooks/use-movimento-reduzido";
import { useFormulario } from "@/store/formulario";
import { cn } from "@/lib/utils";
import { Icone } from "@/components/ui/icone";
import { Botao } from "@/components/ui/botao";
import { PreviaCRM } from "@/components/previa/previa-crm";
import { temaDe } from "@/components/previa/tema";

const EASE = [0.2, 0.8, 0.2, 1] as const;

/* ───────────────────────── Abertura (01, §9 + UI-01) */
export function TelaAbertura() {
  const avancar = useFormulario((s) => s.avancar);
  const respostas = useFormulario((s) => s.respostas);
  const jaComecou = Object.keys(respostas).length > 0;
  const passo = useFormulario((s) => s.visitados);
  const irPara = useFormulario((s) => s.irPara);
  const ultimo = passo[passo.length - 1];
  const r = useMemo(() => comPadroes({ "FS-00.02": "Sua Empresa" }), []);
  return (
    <div className="relative min-h-dvh overflow-hidden">
      {/* luz suave da marca */}
      <div className="pointer-events-none absolute -right-40 -top-40 size-[620px] rounded-full opacity-[0.16] blur-3xl" style={{ background: "var(--gradiente-marca)" }} />
      <div className="pointer-events-none absolute -bottom-52 -left-40 size-[520px] rounded-full bg-[#f3d9b8] opacity-40 blur-3xl" />

      <div className="relative mx-auto grid min-h-dvh max-w-[1400px] items-center gap-10 px-5 py-10 sm:px-8 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <div className="relative z-10">
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="mb-10 flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="logo-synapse.jpg" alt="" className="size-11 rounded-2xl object-cover shadow-cartao" />
            <span className="text-[15px] font-semibold">Synapse</span>
          </motion.div>
          <motion.h1 initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1, duration: 0.7, ease: EASE }} className="text-balance text-[42px] font-semibold leading-[1.02] tracking-[-0.03em] sm:text-[60px]">
            Vamos construir seu CRM{" "}
            <span className="bg-clip-text text-transparent" style={{ backgroundImage: "var(--gradiente-marca)" }}>
              juntos.
            </span>
          </motion.h1>
          <motion.p initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.25, duration: 0.7, ease: EASE }} className="mt-5 max-w-[40ch] text-lg leading-relaxed text-texto-suave sm:text-xl">
            Responda do seu jeito. A cada resposta, o seu CRM ganha forma aqui do lado.
          </motion.p>
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.45 }} className="mt-7 flex flex-wrap gap-2.5">
            {[
              ["RiPauseCircleLine", "Pode parar e voltar"],
              ["RiLoopLeftLine", "Nada é definitivo: a gente ajusta com você depois"],
            ].map(([ic, t]) => (
              <span key={t} className="inline-flex items-center gap-2 rounded-full bg-superficie px-3.5 py-2 text-sm text-texto-suave shadow-cartao ring-1 ring-linha">
                <Icone nome={ic} size={17} className="text-azul" /> {t}
              </span>
            ))}
          </motion.div>
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.6 }} className="mt-9 flex flex-wrap items-center gap-4">
            <Botao tamanho="g" onClick={() => (jaComecou && ultimo ? irPara(ultimo) : avancar())} className="group">
              {jaComecou ? "Continuar de onde parei" : "Começar"}
              <Icone nome="RiArrowRightLine" className="transition-transform group-hover:translate-x-0.5" />
            </Botao>
            {jaComecou && (
              <button type="button" onClick={() => useFormulario.getState().recomecar()} className="text-sm text-texto-suave underline-offset-4 hover:underline">
                Começar do zero
              </button>
            )}
          </motion.div>
          <p className="mt-6 text-sm text-texto-fraco">13 capítulos curtos · uma pergunta por tela</p>
        </div>

        <motion.div
          initial={{ opacity: 0, y: 30, filter: "blur(14px)" }}
          animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
          transition={{ duration: 1.6, ease: EASE, delay: 0.2 }}
          className="relative hidden lg:block"
        >
          <motion.div initial={{ clipPath: "inset(0 100% 0 0 round 22px)" }} animate={{ clipPath: "inset(0 0% 0 0 round 22px)" }} transition={{ duration: 2.5, ease: EASE, delay: 0.3 }}>
            <PreviaCRM r={r} foco="chat" />
          </motion.div>
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 2.4 }} className="absolute -bottom-6 -left-6 flex items-center gap-3 rounded-2xl bg-superficie px-4 py-3 shadow-elevado ring-1 ring-linha">
            <span className="flex size-9 items-center justify-center rounded-xl bg-roxo-suave text-roxo">
              <Icone nome="RiSparkling2Fill" size={18} />
            </span>
            <span className="text-sm leading-snug">
              <b className="block">Roxo é a assistente de IA</b>
              <span className="text-texto-suave">Azul é o seu CRM</span>
            </span>
          </motion.div>
        </motion.div>
      </div>
    </div>
  );
}

/* ───────────────────────── Revisão (01, §9 + UI-06) */
const SIMULACAO: { foco: FocoPrevia; legenda: string }[] = [
  { foco: "chat", legenda: "Um cliente novo chega pelo WhatsApp" },
  { foco: "chat", legenda: "A assistente responde no tom que você escolheu" },
  { foco: "equipe", legenda: "A conversa vai para o setor e o atendente certos" },
  { foco: "funil", legenda: "O cliente entra no seu funil" },
];

export function TelaRevisao() {
  const r = useRespostas();
  const reduzido = useMovimentoReduzido();
  const delegadas = useFormulario((s) => s.delegadas);
  const irPara = useFormulario((s) => s.irPara);
  const avancar = useFormulario((s) => s.avancar);
  const [quadro, setQuadro] = useState(reduzido ? SIMULACAO.length - 1 : 0);
  const [rodada, setRodada] = useState(0);
  const [enviando, setEnviando] = useState(false);
  useEffect(() => {
    if (reduzido || quadro >= SIMULACAO.length - 1) return;
    const id = setTimeout(() => setQuadro((q) => q + 1), quadro === 1 ? 3200 : 2200);
    return () => clearTimeout(id);
  }, [quadro, rodada, reduzido]);

  const caps = capitulosVisiveis(r);
  const pendencias: { t: string; ir: string }[] = [];
  if ((r["FS-00.02.logo"] as Arquivos).depois) pendencias.push({ t: "Logo da empresa", ir: "q:FS-00.02" });
  if ((r["FS-10.02"] as Arquivos).depois) pendencias.push({ t: "3 atendimentos que terminaram em venda", ir: "q:FS-10.02" });
  if ((r["FS-10.04.arquivo"] as Arquivos | undefined)?.depois) pendencias.push({ t: "Catálogo ou tabela de produtos", ir: "q:FS-10.04" });
  if (r["FS-12.02.depois"] === true) pendencias.push({ t: "Tipos de consulta e exame", ir: "q:FS-12.02" });
  if (r["FS-12.06.depois"] === true) pendencias.push({ t: "Convênios aceitos", ir: "q:FS-12.06" });
  if (((r["FS-02.05"] as { atendentes: unknown[] }).atendentes.length ?? 0) === 0) pendencias.push({ t: "Nomes dos atendentes (opcional)", ir: "q:FS-02.05" });

  return (
    <div className="mx-auto max-w-[1180px] px-4 pb-32 pt-8 sm:px-6">
      <div className="mb-6 max-w-2xl">
        <motion.h1 initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="text-[32px] font-semibold leading-tight tracking-[-0.02em] sm:text-[42px]">
          Esse é o CRM da {nomeEmpresa(r)}.
        </motion.h1>
        <p className="mt-2 text-lg text-texto-suave">Veja um cliente novo chegando, confira as respostas e envie para a Synapse.</p>
      </div>

      <div className="grid items-center gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <PreviaCRM r={r} foco={SIMULACAO[quadro].foco} codigo={quadro >= 2 ? "FS-06.08" : undefined} />
        <div>
          <p className="mb-4 text-sm font-semibold text-texto-suave">Um cliente novo chegando no seu CRM</p>
          <ol className="space-y-2.5">
            {SIMULACAO.map((s, i) => (
              <motion.li
                key={s.legenda}
                animate={{ opacity: i <= quadro ? 1 : 0.45 }}
                className={cn("flex items-center gap-3 rounded-2xl px-3 py-3 transition-colors duration-300", i === quadro ? "bg-superficie shadow-cartao ring-1 ring-linha" : "")}
              >
                <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-bold transition-colors duration-300", i <= quadro ? (i === 1 ? "bg-roxo text-white" : "bg-azul text-white") : "bg-fundo-2 text-texto-fraco")}>
                  {i < quadro ? <Icone nome="RiCheckLine" size={16} /> : i + 1}
                </span>
                <span className="text-[15px] leading-snug">{s.legenda}</span>
              </motion.li>
            ))}
          </ol>
          {quadro === SIMULACAO.length - 1 && (
            <button type="button" onClick={() => { setQuadro(0); setRodada((x) => x + 1); }} className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-azul">
              <Icone nome="RiRestartLine" size={15} /> Ver de novo
            </button>
          )}
        </div>
      </div>

      {pendencias.length > 0 && (
        <div className="mt-8 flex flex-col gap-4 rounded-[var(--radius-cartao)] bg-atencao-suave p-5 ring-1 ring-[#f1dca6] sm:flex-row sm:items-center">
          <div className="flex-1">
            <p className="flex items-center gap-2 font-semibold text-[#7a5408]">
              <Icone nome="RiInboxUnarchiveLine" size={19} /> Falta enviar
            </p>
            <ul className="mt-2 space-y-1 text-[15px] text-[#7a5408]">
              {pendencias.map((p) => (
                <li key={p.t}>
                  <button type="button" onClick={() => irPara(p.ir)} className="underline-offset-4 hover:underline">
                    {p.t}
                  </button>
                </li>
              ))}
            </ul>
          </div>
          <a href="https://wa.me/556196791022" target="_blank" rel="noreferrer" className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-[#1f9d55] px-5 font-semibold text-white">
            <Icone nome="RiWhatsappLine" size={19} /> Mandar pelo WhatsApp
          </a>
        </div>
      )}

      <div className="mt-8 grid gap-4 md:grid-cols-2">
        {caps.map((c, i) => (
          <motion.section
            key={c.id}
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-40px" }}
            transition={{ delay: (i % 2) * 0.06, duration: 0.4, ease: EASE }}
            className="rounded-[var(--radius-cartao)] border border-linha bg-superficie p-5 shadow-cartao"
          >
            <div className="mb-3 flex items-center gap-3">
              <span className={cn("flex size-10 items-center justify-center rounded-xl", c.ia ? "bg-roxo-suave text-roxo" : "bg-azul-suave text-azul")}>
                <Icone nome={c.icone} size={20} />
              </span>
              <h2 className="flex-1 text-[17px] font-semibold">{c.titulo}</h2>
              <button type="button" onClick={() => irPara(`q:${perguntasVisiveis(c, r)[0]?.codigo}`)} className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-sm font-medium text-texto-suave ring-1 ring-linha hover:text-texto hover:ring-linha-forte">
                <Icone nome="RiEdit2Line" size={14} /> Editar
              </button>
            </div>
            <dl className="space-y-2.5">
              {perguntasVisiveis(c, r).map((p) => (
                <div key={p.codigo} className="group">
                  <dt className="flex items-center gap-2 text-[13px] text-texto-fraco">
                    {texto(p.titulo, r)}
                    {delegadas[p.codigo] && <span className="rounded-full bg-azul-suave px-2 py-px text-[11px] font-semibold text-azul">A Synapse decide</span>}
                  </dt>
                  <dd className="line-clamp-3 text-[14.5px] leading-snug text-texto">{resumoDaPergunta(p, r)}</dd>
                </div>
              ))}
            </dl>
          </motion.section>
        ))}
      </div>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-linha bg-fundo/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1180px] items-center gap-3 px-4 py-3 sm:px-6">
          <Botao variante="suave" tamanho="g" onClick={() => useFormulario.getState().voltar()} aria-label="Voltar" className="px-5">
            <Icone nome="RiArrowLeftLine" />
          </Botao>
          <p className="hidden flex-1 text-sm text-texto-suave sm:block">Tudo certo? A equipe Synapse revisa com você antes de colocar no ar.</p>
          <Botao
            tamanho="g"
            className="ml-auto flex-1 sm:flex-none"
            disabled={enviando}
            onClick={() => {
              setEnviando(true);
              setTimeout(avancar, 900);
            }}
          >
            {enviando ? (
              <>
                <motion.span animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 0.8, ease: "linear" }} className="inline-flex">
                  <Icone nome="RiLoader4Line" />
                </motion.span>
                Enviando…
              </>
            ) : (
              <>
                Enviar para a Synapse <Icone nome="RiSendPlane2Fill" />
              </>
            )}
          </Botao>
        </div>
      </div>
    </div>
  );
}

/* ───────────────────────── Enviado (UI-07) */
export function TelaEnviado() {
  const r = useRespostas();
  const tema = temaDe(r);
  const reduzido = useMovimentoReduzido();
  const recomecar = useFormulario((s) => s.recomecar);
  const [pdf, setPdf] = useState(false);
  const cores = [tema.cor, "#1f74e0", "#6e56f8", "#f5bd4f", "#ffffff"];
  const pecas = useMemo(
    () =>
      Array.from({ length: 46 }, (_, i) => ({
        x: (i * 37) % 100,
        atraso: (i % 10) * 0.05,
        rot: (i * 47) % 360,
        dur: 1.1 + ((i * 13) % 7) / 10,
        cor: cores[i % cores.length],
        larg: 6 + (i % 3) * 3,
      })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tema.cor],
  );
  return (
    <div className="relative flex min-h-dvh items-center justify-center overflow-hidden px-5 text-white" style={{ background: "var(--gradiente-marca)" }}>
      {!reduzido &&
        pecas.map((p, i) => (
          <motion.span
            key={i}
            className="pointer-events-none absolute top-0 rounded-[2px]"
            style={{ left: `${p.x}%`, width: p.larg, height: p.larg * 0.45, background: p.cor }}
            initial={{ y: -30, rotate: 0, opacity: 1 }}
            animate={{ y: "105vh", rotate: p.rot * 3, opacity: [1, 1, 0] }}
            transition={{ duration: p.dur, delay: p.atraso, ease: [0.3, 0.1, 0.6, 1] }}
          />
        ))}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,rgb(255_255_255/0.18),transparent_55%)]" />
      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, ease: EASE }} className="relative max-w-xl text-center">
        <motion.div initial={{ scale: 0.3 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 220, damping: 12, delay: 0.15 }} className="mx-auto mb-8 flex size-24 items-center justify-center rounded-[30px] bg-white/15 ring-1 ring-white/30 backdrop-blur">
          <svg viewBox="0 0 24 24" className="size-12" fill="none">
            <motion.path d="M5 12.5l4.5 4.5L19 7.5" stroke="white" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay: 0.45, duration: 0.5 }} />
          </svg>
        </motion.div>
        <h1 className="text-[44px] font-semibold leading-none tracking-[-0.03em] sm:text-[60px]">Recebemos!</h1>
        <p className="mx-auto mt-5 max-w-[38ch] text-lg leading-relaxed text-white/85">
          A equipe Synapse vai revisar tudo e falar com você no WhatsApp em até 1 dia útil.
        </p>
        <div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <button type="button" onClick={() => setPdf(true)} className="inline-flex h-12 items-center gap-2 rounded-full bg-white px-6 font-semibold text-azul-profundo shadow-elevado transition hover:bg-white/90">
            <Icone nome="RiFileDownloadLine" size={19} /> Baixar resumo em PDF
          </button>
          <button type="button" onClick={recomecar} className="inline-flex h-12 items-center gap-2 rounded-full px-5 font-medium text-white/85 ring-1 ring-white/35 hover:bg-white/10">
            Recomeçar mockup
          </button>
        </div>
        <AnimatePresence>
          {pdf && (
            <motion.p initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="mt-4 text-sm text-white/75">
              No mockup o PDF ainda não é gerado.
            </motion.p>
          )}
        </AnimatePresence>
      </motion.div>
    </div>
  );
}
