"use client";

import { AnimatePresence, LayoutGroup, motion } from "framer-motion";
import type { Respostas } from "@/dados/tipos";
import type { Setor } from "@/dados/padroes";
import { nomeAssistente, saudacao } from "@/dados/ramos";
import { cn } from "@/lib/utils";
import { Icone } from "@/components/ui/icone";
import { Digitando as TextoDigitando } from "@/components/previa/digitando";
import { Assistente, Bolha, CartaoConversa, EASE, MOLA, MolduraDemo, Pessoa, Relogio, useQuadros } from "./base";

export type PropsDemo = { r: Respostas; valor?: string | null; compacta?: boolean };

/* ANIM-02A · Setores separando conversas */
export function Demo02A({ r, compacta }: PropsDemo) {
  const marcados = ((r["FS-02.03"] as Setor[] | undefined) ?? []).filter((s) => s.ativo).map((s) => s.nome.split(" /")[0]);
  const setores = Array.from(new Set([...marcados, "Vendas", "Suporte", "Financeiro"])).slice(0, 3);
  const { quadro, reiniciar } = useQuadros([1400, 1200, 1800]);
  const conversas: { quem: "maria" | "joao" | "lucia"; texto: string }[] = [
    { quem: "maria", texto: "Quero um orçamento" },
    { quem: "joao", texto: "Meu pedido deu defeito" },
    { quem: "lucia", texto: "Preciso da 2ª via do boleto" },
  ];
  return (
    <MolduraDemo titulo="Como funciona: setores" legenda={["Conversas chegam juntas", "A caixa se divide por setor", "Cada uma vai para o seu setor"]} quadro={quadro} reiniciar={reiniciar} compacta={compacta}>
      <LayoutGroup>
        <div className="flex h-full flex-col p-4">
          <motion.div layout className={cn("flex gap-2", quadro === 0 ? "flex-1" : "h-0 opacity-0")} transition={{ duration: 0.5, ease: EASE }}>
            {quadro === 0 && (
              <div className="flex flex-1 flex-col gap-2 rounded-2xl border-2 border-dashed border-[#e0d8cc] p-3">
                <span className="text-xs font-semibold text-texto-suave">Todas as conversas</span>
                {conversas.map((c, i) => (
                  <CartaoConversa key={c.quem} quem={c.quem} layoutId={`c02a-${c.quem}`} texto={c.texto} className="w-fit" selo={<span className="sr-only">{i}</span>} />
                ))}
              </div>
            )}
          </motion.div>
          {quadro > 0 && (
            <motion.div initial={{ opacity: 0, scaleX: 0.6 }} animate={{ opacity: 1, scaleX: 1 }} transition={{ duration: 0.5, ease: EASE }} className="grid flex-1 gap-2" style={{ gridTemplateColumns: `repeat(${setores.length}, minmax(0,1fr))` }}>
              {setores.map((s, i) => (
                <div key={s} className="flex flex-col gap-2 rounded-2xl bg-white p-2.5 ring-1 ring-[#ece6dc]">
                  <motion.span animate={quadro === 2 ? { scale: [1, 1.12, 1] } : {}} transition={{ delay: 0.4 + i * 0.1 }} className="w-fit rounded-full bg-azul-suave px-2 py-0.5 text-[11px] font-bold text-azul">
                    {s}
                  </motion.span>
                  {quadro === 2 && <CartaoConversa quem={conversas[i].quem} layoutId={`c02a-${conversas[i].quem}`} texto={conversas[i].texto} />}
                </div>
              ))}
            </motion.div>
          )}
          {quadro === 1 && (
            <div className="absolute inset-x-4 bottom-4 flex gap-2">
              {conversas.map((c) => (
                <CartaoConversa key={c.quem} quem={c.quem} layoutId={`c02a-${c.quem}`} texto={c.texto} className="flex-1" />
              ))}
            </div>
          )}
        </div>
      </LayoutGroup>
    </MolduraDemo>
  );
}

/* ANIM-02B · Cada atendente vê só os seus */
export function Demo02B({ compacta }: PropsDemo) {
  const { quadro, reiniciar } = useQuadros([1000, 1800, 2000]);
  const painel = (titulo: string, conteudo: React.ReactNode, destaque?: boolean) => (
    <motion.div layout className={cn("flex flex-1 flex-col gap-2 rounded-2xl bg-white p-2.5 ring-1", destaque ? "ring-azul" : "ring-[#ece6dc]")}>
      <span className="text-[11px] font-bold text-texto-suave">{titulo}</span>
      {conteudo}
    </motion.div>
  );
  const cadeado = (
    <motion.div initial={{ opacity: 0, scale: 0.7 }} animate={{ opacity: 1, scale: 1 }} className="flex flex-1 flex-col items-center justify-center gap-1 rounded-xl bg-[#f6f3ee] text-texto-fraco">
      <Icone nome="RiLockLine" size={22} />
      <span className="text-[10.5px]">Cliente da Ana</span>
    </motion.div>
  );
  return (
    <MolduraDemo titulo="Como funciona: cada um vê os seus" legenda={["Visão da Ana e do Bruno", "Maria aparece só para a Ana", "O gestor vê tudo"]} quadro={quadro} reiniciar={reiniciar} compacta={compacta}>
      <div className="flex h-full gap-2 p-4">
        {painel("Visão da Ana", quadro >= 1 ? <CartaoConversa quem="maria" texto="Orçamento" /> : null)}
        {painel("Visão do Bruno", quadro >= 1 ? cadeado : null)}
        <AnimatePresence>
          {quadro === 2 && (
            <motion.div initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} className="flex flex-1">
              {painel(
                "Visão do gestor",
                <>
                  <CartaoConversa quem="maria" texto="com Ana" />
                  <CartaoConversa quem="joao" texto="com Bruno" />
                </>,
                true,
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </MolduraDemo>
  );
}

/* ANIM-03A · Fim do expediente */
export function Demo03A({ compacta }: PropsDemo) {
  const { quadro, reiniciar } = useQuadros([1400, 1600, 2000]);
  const fechou = quadro >= 1;
  const linhas: { quem: "maria" | "joao" | "lucia"; texto: string; negociacao?: boolean }[] = [
    { quem: "maria", texto: "ok, obrigada" },
    { quem: "joao", texto: "vou ver e te falo" },
    { quem: "lucia", texto: "fecha em 3x?", negociacao: true },
  ];
  return (
    <MolduraDemo titulo="Como funciona: fim do expediente" legenda="Conversas paradas se encerram. Negociação em andamento nunca." quadro={quadro} reiniciar={reiniciar} compacta={compacta}>
      <motion.div className="flex h-full flex-col gap-2.5 p-4" animate={{ backgroundColor: fechou ? "#eef0f5" : "#fbfaf7" }} transition={{ duration: 0.8 }}>
        <Relogio hora={fechou ? "18:00" : "17:59"} escuro={fechou} className="self-center" />
        {linhas.map((l, i) => {
          const finalizada = fechou && !l.negociacao;
          return (
            <motion.div
              key={l.quem}
              animate={{ opacity: finalizada && quadro === 2 ? 0.45 : 1, scale: finalizada && quadro === 2 ? 0.97 : 1 }}
              transition={{ delay: i * 0.15, duration: 0.5 }}
              className={cn("flex items-center gap-2 rounded-xl bg-white p-2.5 ring-1", l.negociacao && fechou ? "ring-azul shadow-[0_0_0_4px_rgb(31_116_224/0.1)]" : "ring-[#ece6dc]")}
            >
              <CartaoConversa quem={l.quem} texto={l.texto} className="flex-1 shadow-none ring-0" />
              {l.negociacao && <span className="rounded-full bg-atencao-suave px-2 py-0.5 text-[10.5px] font-bold text-[#7a5408]">Negociação</span>}
              <AnimatePresence>
                {quadro === 2 && finalizada && (
                  <motion.span initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} className="rounded-full bg-fundo-2 px-2 py-0.5 text-[10.5px] font-bold text-texto-suave">
                    Finalizada
                  </motion.span>
                )}
                {quadro === 2 && l.negociacao && (
                  <motion.span initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} className="text-azul">
                    <Icone nome="RiShieldCheckFill" size={18} />
                  </motion.span>
                )}
              </AnimatePresence>
            </motion.div>
          );
        })}
      </motion.div>
    </MolduraDemo>
  );
}

/* ANIM-05A · Tom da assistente (o texto é a demo) */
export function Demo05A({ r, valor, compacta }: PropsDemo) {
  const tom = valor && ["formal", "equilibrado", "proximo"].includes(valor) ? valor : ((r["FS-05.03"] as string) ?? "equilibrado");
  const texto = saudacao({ ...r, "FS-05.03": tom }, "manha");
  const nomes: Record<string, string> = { formal: "Formal", equilibrado: "Equilibrado", proximo: "Próximo" };
  return (
    <MolduraDemo titulo="Como ela vai falar" compacta={compacta} altura={260} fundo="bg-[#efe7dd]">
      <div className="flex h-full flex-col justify-end gap-2.5 p-4">
        <div className="mb-auto flex gap-1.5">
          {Object.entries(nomes).map(([k, n]) => (
            <span key={k} className={cn("rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors", k === tom ? "bg-roxo text-white" : "bg-white/70 text-texto-suave")}>
              {n}
            </span>
          ))}
        </div>
        <Bolha lado="cliente">Oi, bom dia!</Bolha>
        <div className="flex items-end justify-end gap-2">
          <motion.div layout className="max-w-[85%] rounded-2xl rounded-br-md bg-roxo-suave px-3.5 py-2.5 text-[13.5px] leading-snug text-[#2b2266]" transition={{ layout: { duration: 0.3 } }}>
            <span className="mb-0.5 block text-[10.5px] font-semibold text-roxo">{nomeAssistente(r)}</span>
            <TextoDigitando texto={texto} velocidade={12} />
          </motion.div>
          <Assistente tamanho={28} nome={nomeAssistente(r)} />
        </div>
      </div>
    </MolduraDemo>
  );
}

/* ANIM-05B · Saudação conforme o horário */
export function Demo05B({ r, compacta }: PropsDemo) {
  const { quadro, reiniciar } = useQuadros([1800, 1800, 1800]);
  const porHorario = r["FS-05.05"] !== false;
  const ceus = ["linear-gradient(180deg,#ffd9a8,#fff1de)", "linear-gradient(180deg,#8ec5ff,#e2f1ff)", "linear-gradient(180deg,#18244a,#3a3f7a)"];
  const textos = porHorario ? ["Bom dia, Maria!", "Boa tarde, Maria!", "Boa noite, Maria!"] : ["Olá, Maria!", "Olá, Maria!", "Olá, Maria!"];
  const astro = [
    { left: "14%", top: "58%" },
    { left: "46%", top: "12%" },
    { left: "76%", top: "18%" },
  ][quadro];
  return (
    <MolduraDemo titulo="Como funciona: saudação pelo horário" legenda={porHorario ? ["Manhã", "Tarde", "Noite"] : "Desligado: ela sempre abre com “Olá”."} quadro={quadro} reiniciar={reiniciar} compacta={compacta}>
      <motion.div className="relative h-full" animate={{ background: ceus[quadro] }} transition={{ duration: 0.9 }}>
        <motion.div className="absolute" animate={astro} transition={{ duration: 1.1, ease: EASE }}>
          {quadro < 2 ? (
            <div className="size-14 rounded-full bg-[#ffc94d] shadow-[0_0_40px_10px_rgb(255_201_77/0.6)]" />
          ) : (
            <div className="size-12 rounded-full bg-[#f1ecd9] shadow-[inset_-8px_-4px_0_#d9d2b8,0_0_30px_4px_rgb(241_236_217/0.3)]" />
          )}
        </motion.div>
        {quadro === 2 &&
          [12, 30, 62, 84, 40].map((x, i) => (
            <motion.span key={x} className="absolute size-1 rounded-full bg-white" style={{ left: `${x}%`, top: `${10 + ((i * 17) % 40)}%` }} initial={{ opacity: 0 }} animate={{ opacity: [0, 1, 0.5] }} transition={{ delay: i * 0.1 }} />
          ))}
        <div className="absolute inset-x-0 bottom-0 h-16 bg-[linear-gradient(transparent,rgb(0_0_0/0.08))]" />
        <div className="absolute bottom-5 right-5 flex items-end gap-2">
          <AnimatePresence mode="wait">
            <motion.div key={textos[quadro]} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} className="rounded-2xl rounded-br-md bg-roxo-suave px-3.5 py-2.5 text-[14px] font-medium text-[#2b2266] shadow-cartao">
              {textos[quadro]}
            </motion.div>
          </AnimatePresence>
          <Assistente tamanho={30} nome={nomeAssistente(r)} />
        </div>
      </motion.div>
    </MolduraDemo>
  );
}

/* ANIM-05C · Ficha se preenchendo sozinha */
export function Demo05C({ r, compacta }: PropsDemo) {
  const { quadro, reiniciar } = useQuadros([1400, 1800, 2200]);
  const ligado = r["FS-05.08"] !== false;
  const campos = [
    ["Nome", "Maria"],
    ["Empresa", "Padaria Pão Quente"],
    ["Endereço", "Asa Sul"],
  ];
  const marca = (t: string, i: number) =>
    quadro >= 1 && ligado ? (
      <motion.span className="rounded px-0.5" animate={{ backgroundColor: ["rgba(110,86,248,0)", "rgba(110,86,248,.25)"] }} transition={{ delay: i * 0.2 }}>
        {quadro === 1 ? <motion.span layoutId={`f05c-${i}`}>{t}</motion.span> : t}
      </motion.span>
    ) : (
      t
    );
  return (
    <MolduraDemo titulo="Como funciona: ficha automática" legenda={ligado ? "Ninguém precisou digitar nada." : "Desligado: a equipe preenche a ficha à mão."} quadro={quadro} reiniciar={reiniciar} compacta={compacta}>
      <LayoutGroup>
        <div className="grid h-full grid-cols-[1.1fr_1fr] gap-3 p-4">
          <div className="flex flex-col justify-center gap-2 rounded-2xl bg-[#efe7dd] p-3">
            <Bolha lado="cliente">
              Sou a {marca("Maria", 0)}, da {marca("Padaria Pão Quente", 1)}, fico na {marca("Asa Sul", 2)}. Queria um orçamento.
            </Bolha>
          </div>
          <div className="flex flex-col justify-center gap-2 rounded-2xl bg-white p-3 ring-1 ring-[#ece6dc]">
            <span className="text-[11px] font-bold text-texto-suave">Ficha do cliente</span>
            {campos.map(([rot, v], i) => (
              <div key={rot}>
                <p className="text-[10px] font-semibold text-texto-fraco">{rot}</p>
                <motion.div
                  className="mt-0.5 min-h-7 rounded-lg px-2 py-1 text-[12px]"
                  animate={{ backgroundColor: quadro === 2 && ligado ? ["#efebff", "#ffffff", "#efebff"] : "#f6f3ee" }}
                  transition={{ delay: i * 0.15, duration: 0.8 }}
                >
                  {quadro === 2 && ligado && <motion.span layoutId={`f05c-${i}`} transition={MOLA} className="font-medium text-[#2b2266]">{v}</motion.span>}
                </motion.div>
              </div>
            ))}
            <AnimatePresence>
              {quadro === 2 && ligado && (
                <motion.span initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.6 }} className="flex items-center gap-1 text-[10.5px] font-semibold text-roxo">
                  <Icone nome="RiSparkling2Fill" size={11} /> Preenchido pela assistente
                </motion.span>
              )}
            </AnimatePresence>
          </div>
        </div>
      </LayoutGroup>
    </MolduraDemo>
  );
}

/* ANIM-05D · Resumo do atendimento */
export function Demo05D({ r, compacta }: PropsDemo) {
  const { quadro, reiniciar } = useQuadros([2000, 900, 2400]);
  const ligado = r["FS-05.09"] !== false;
  const msgs = Array.from({ length: 20 }, (_, i) => i);
  return (
    <MolduraDemo titulo="Como funciona: resumo" legenda={ligado ? "Quem pegar esse cliente entende tudo em 10 segundos." : "Desligado: quem pegar o cliente lê a conversa inteira."} quadro={quadro} reiniciar={reiniciar} compacta={compacta}>
      <div className="relative flex h-full items-center justify-center overflow-hidden p-4">
        <AnimatePresence>
          {(quadro < 2 || !ligado) && (
            <motion.div
              key="rolo"
              className="absolute inset-x-6 top-0 flex flex-col gap-1.5"
              initial={{ y: 0 }}
              animate={quadro === 0 ? { y: -420 } : quadro === 1 ? { scaleY: 0.1, opacity: 0.3, y: -300 } : { y: -420 }}
              exit={{ opacity: 0, scale: 0.5 }}
              transition={{ duration: quadro === 0 ? 2 : 0.8, ease: quadro === 0 ? "linear" : EASE }}
            >
              {msgs.map((i) => (
                <div key={i} className={cn("h-7 rounded-xl", i % 3 === 1 ? "ml-auto w-3/5 bg-roxo-suave" : i % 3 === 2 ? "ml-auto w-2/5 bg-azul-suave" : "w-2/3 bg-white ring-1 ring-[#ece6dc]")} />
              ))}
            </motion.div>
          )}
        </AnimatePresence>
        <AnimatePresence>
          {quadro === 2 && ligado && (
            <motion.div initial={{ opacity: 0, scale: 0.6, y: 20 }} animate={{ opacity: 1, scale: 1, y: 0 }} transition={MOLA} className="relative z-10 max-w-sm rounded-2xl bg-white p-4 shadow-elevado ring-1 ring-roxo-borda">
              <p className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-roxo">
                <Icone nome="RiSparkling2Fill" size={13} /> Resumo · Maria
              </p>
              <p className="text-[14px] leading-snug">Quer 2 freezers horizontais, 220 V. Pediu orçamento com frete para Taguatinga. Prefere PIX.</p>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </MolduraDemo>
  );
}
