"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { camposVisiveis, montarPassos, validar } from "@/dados/fluxo";
import { useFormulario } from "@/store/formulario";
import { usePainel } from "@/store/painel";
import { useRespostas } from "@/hooks/use-respostas";
import { useDesktop } from "@/hooks/use-midia";
import { cn } from "@/lib/utils";
import { Icone } from "@/components/ui/icone";
import { Botao } from "@/components/ui/botao";
import { PreviaCRM } from "@/components/previa/previa-crm";
import { BarraTopo } from "./barra-topo";
import { PainelDireito } from "./painel-direito";
import { TelaCapa, TelaFim, TelaPergunta } from "./telas-capitulo";
import { TelaAbertura, TelaEnviado, TelaRevisao } from "./abertura-e-envio";

const EASE = [0.2, 0.8, 0.2, 1] as const;

/** Espera o zustand ler o localStorage, para não piscar a abertura. */
function useHidratado() {
  // sem localStorage (ex.: navegador em modo restrito) o persist não existe: segue sem salvar
  const persist = (useFormulario as Partial<typeof useFormulario>).persist;
  return useSyncExternalStore(
    (cb) => (persist ? persist.onFinishHydration(cb) : () => {}),
    () => (persist ? persist.hasHydrated() : true),
    () => false,
  );
}

export function Formulario() {
  const hidratado = useHidratado();
  const r = useRespostas();
  const chave = useFormulario((s) => s.passo);
  const direcao = useFormulario((s) => s.direcao);
  const avancar = useFormulario((s) => s.avancar);
  const voltar = useFormulario((s) => s.voltar);
  const definir = useFormulario((s) => s.definir);
  const { focar, abrirFolha, folhaAberta, verCRM } = usePainel();
  const desktop = useDesktop();
  const [erro, setErro] = useState<string | null>(null);
  const [tremer, setTremer] = useState(0);

  const passos = useMemo(() => montarPassos(r), [r]);
  const passo = passos.find((p) => p.chave === chave) ?? passos[0];

  // ao trocar de pergunta: limpa erro e foca a demo da opção já escolhida
  useEffect(() => {
    setErro(null);
    if (passo.tipo === "pergunta") {
      const opc = passo.pergunta.campos.find((c) => c.tipo === "opcoes");
      const sel = opc && opc.tipo === "opcoes" ? opc.opcoes.find((o) => o.valor === r[opc.id]) : undefined;
      focar(sel?.demo ?? null, sel?.valor ?? null);
    } else focar(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave]);

  const continuar = useCallback(() => {
    if (passo.tipo === "pergunta") {
      const msg = validar(passo.pergunta, r);
      if (msg) {
        setErro(msg);
        setTremer((t) => t + 1);
        return;
      }
    }
    avancar();
  }, [passo, r, avancar]);

  // teclado (01, §6): Enter continua, 1–9 escolhe opção, Esc fecha demonstração
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const alvo = e.target as HTMLElement;
      const digitando = ["INPUT", "TEXTAREA", "SELECT"].includes(alvo.tagName) || alvo.isContentEditable;
      if (e.key === "Escape") {
        verCRM();
        abrirFolha(false);
        return;
      }
      if (passo.tipo === "abertura" || passo.tipo === "enviado" || passo.tipo === "revisao") return;
      if (e.key === "Enter" && !e.shiftKey && alvo.tagName !== "TEXTAREA" && alvo.tagName !== "BUTTON") {
        e.preventDefault();
        continuar();
        return;
      }
      if (!digitando && passo.tipo === "pergunta" && /^[1-9]$/.test(e.key)) {
        const campo = camposVisiveis(passo.pergunta, r).find((c) => c.tipo === "opcoes" || c.tipo === "segmentado");
        if (campo && (campo.tipo === "opcoes" || campo.tipo === "segmentado")) {
          const o = campo.opcoes[Number(e.key) - 1];
          if (o) {
            definir(campo.id, o.valor);
            focar(o.demo ?? null, o.valor);
          }
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [passo, r, continuar, definir, focar, verCRM, abrirFolha]);

  if (!hidratado) return <div className="min-h-dvh" />;
  if (passo.tipo === "abertura") return <TelaAbertura />;
  if (passo.tipo === "enviado") return <TelaEnviado />;

  if (passo.tipo === "revisao")
    return (
      <div className="grao min-h-dvh">
        <BarraTopo revisao />
        <TelaRevisao />
      </div>
    );

  const capitulo = passo.capitulo;
  const foco = passo.tipo === "pergunta" ? (passo.pergunta.foco ?? "geral") : (capitulo.peca ?? "geral");
  const pergunta = passo.tipo === "pergunta" ? passo.pergunta : undefined;

  return (
    <div data-acento={capitulo.ia ? "roxo" : "azul"} className="grao min-h-dvh">
      <BarraTopo capituloAtual={capitulo} />
      <main className="relative mx-auto grid max-w-[1500px] lg:grid-cols-[minmax(0,44fr)_minmax(0,56fr)]">
        {/* coluna da pergunta */}
        <section className="relative min-w-0 px-5 pb-40 pt-8 sm:px-10 lg:min-h-[calc(100dvh-64px)] lg:pb-32 lg:pt-12 xl:px-14">
          <AnimatePresence mode="wait" custom={direcao} initial={false}>
            <motion.div
              key={chave}
              custom={direcao}
              initial={{ opacity: 0, x: 28 * direcao }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -28 * direcao }}
              transition={{ duration: 0.25, ease: EASE }}
              className="mx-auto max-w-[620px]"
            >
              {passo.tipo === "capa" && <TelaCapa capitulo={capitulo} />}
              {passo.tipo === "pergunta" && <TelaPergunta pergunta={passo.pergunta} capitulo={capitulo} indice={passo.indice} total={passo.total} erro={erro} />}
              {passo.tipo === "fim" && <TelaFim capitulo={capitulo} />}
            </motion.div>
          </AnimatePresence>
        </section>

        {/* coluna da prévia (desktop) */}
        {desktop && (
          <aside className="sticky top-16 hidden h-[calc(100dvh-64px)] min-w-0 py-8 pr-6 lg:block xl:pr-10">
            <div className="flex h-full flex-col justify-center">
              <PainelDireito pergunta={pergunta} foco={foco} pulso={passo.tipo === "fim" ? capitulo.peca : undefined} />
            </div>
          </aside>
        )}
      </main>

      {/* navegação fixa */}
      {passo.tipo !== "fim" && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-linha/70 bg-fundo/90 backdrop-blur-md lg:right-[56%]">
          <div className="mx-auto flex max-w-[620px] items-center gap-3 px-5 py-3 sm:px-10 lg:max-w-none xl:px-14">
            <Botao variante="suave" onClick={voltar} aria-label="Voltar" className="px-4">
              <Icone nome="RiArrowLeftLine" />
              <span className="hidden sm:inline">Voltar</span>
            </Botao>
            <span className="hidden text-xs text-texto-fraco xl:inline">
              <kbd className="rounded bg-superficie px-1.5 py-0.5 ring-1 ring-linha">Enter</kbd> para continuar
            </span>
            <motion.div key={tremer} className={cn("ml-auto", tremer > 0 && "tremer")}>
              <Botao variante="acento" onClick={continuar} className="min-w-40">
                {passo.tipo === "capa" ? "Começar capítulo" : "Continuar"}
                <Icone nome="RiArrowRightLine" />
              </Botao>
            </motion.div>
          </div>
        </div>
      )}

      {/* celular: "Ver meu CRM" + folha inferior */}
      {!desktop && (
        <>
          <motion.button
            type="button"
            initial={{ y: 40, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            onClick={() => abrirFolha(true)}
            className="fixed bottom-[84px] right-4 z-30 inline-flex h-12 items-center gap-2 rounded-full bg-azul-profundo px-4 text-sm font-semibold text-white shadow-elevado"
          >
            <Icone nome="RiLayoutMasonryLine" size={18} /> Ver meu CRM
          </motion.button>
          <AnimatePresence>
            {folhaAberta && (
              <motion.div className="fixed inset-0 z-50 bg-azul-profundo/35" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => abrirFolha(false)}>
                <motion.div
                  role="dialog"
                  aria-label="Prévia do seu CRM"
                  initial={{ y: "100%" }}
                  animate={{ y: 0 }}
                  exit={{ y: "100%" }}
                  transition={{ type: "spring", stiffness: 380, damping: 38 }}
                  drag="y"
                  dragConstraints={{ top: 0, bottom: 0 }}
                  dragElastic={{ top: 0, bottom: 0.6 }}
                  onDragEnd={(_, info) => info.offset.y > 100 && abrirFolha(false)}
                  onClick={(e) => e.stopPropagation()}
                  className="absolute inset-x-0 bottom-0 rounded-t-[28px] bg-fundo px-4 pb-8 pt-3 shadow-elevado"
                >
                  <div className="mx-auto mb-3 h-1.5 w-12 rounded-full bg-linha-forte" />
                  <div className="mb-3 flex items-center justify-between">
                    <p className="font-semibold">Seu CRM até agora</p>
                    <button type="button" onClick={() => abrirFolha(false)} aria-label="Fechar" className="flex size-10 items-center justify-center rounded-full bg-fundo-2">
                      <Icone nome="RiCloseLine" size={20} />
                    </button>
                  </div>
                  <PreviaCRM r={r} foco={foco} codigo={pergunta?.codigo} />
                  <p className="mt-2 text-center text-xs text-texto-fraco">Conversas e nomes de clientes são exemplos.</p>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>
        </>
      )}
    </div>
  );
}
