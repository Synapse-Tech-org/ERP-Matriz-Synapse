"use client";

import { AnimatePresence, LayoutGroup, motion } from "framer-motion";
import { nomeAssistente, ramoDe } from "@/dados/ramos";
import { cn } from "@/lib/utils";
import { Icone } from "@/components/ui/icone";
import { Avatar } from "@/components/ui/avatar";
import { Assistente, Bolha, CartaoConversa, Dedo, Digitando, EASE, MOLA, MolduraDemo, Pessoa, useQuadros } from "./base";
import type { PropsDemo } from "./demos-a";

/* ANIM-05E · Hora de passar para uma pessoa */
export function Demo05E({ r, valor, compacta }: PropsDemo) {
  const modo = valor === "depois-de-tentar" || valor === "assim-que-entender" ? valor : ((r["FS-05.10"] as string) ?? "assim-que-entender");
  const tentar = modo === "depois-de-tentar";
  const { quadro, reiniciar } = useQuadros(tentar ? [1500, 1500, 1500, 2200] : [1500, 1500, 2200], modo);
  const ia = nomeAssistente(r);
  const fim = quadro === (tentar ? 3 : 2);
  return (
    <MolduraDemo
      titulo="Como funciona: passar para uma pessoa"
      legenda={tentar ? ["Ela tira as dúvidas simples", "Ela continua ajudando", "Assunto de negociação", "Passa para a Ana"] : ["Maria diz o que quer", "Ela entende o assunto", "Passa para a Ana na hora"]}
      quadro={quadro}
      reiniciar={reiniciar}
      compacta={compacta}
    >
      <LayoutGroup>
        <div className="grid h-full grid-cols-[1fr_auto] gap-3 p-4">
          <div className="flex flex-col justify-end gap-1.5 overflow-hidden">
            {tentar ? (
              <>
                <Bolha lado="cliente">Vocês entregam em Taguatinga?</Bolha>
                {quadro >= 0 && <Bolha lado="ia" atraso={0.4}>Entregamos sim! 😊</Bolha>}
                {quadro >= 1 && <Bolha lado="cliente">E aceitam PIX?</Bolha>}
                {quadro >= 1 && <Bolha lado="ia" atraso={0.4}>Aceitamos PIX e cartão.</Bolha>}
                {quadro >= 2 && <Bolha lado="cliente">Consegue um desconto se eu levar 2?</Bolha>}
              </>
            ) : (
              <>
                <Bolha lado="cliente">{ramoDe(r).primeiraMensagem}</Bolha>
                {quadro >= 1 && <Bolha lado="ia">Entendi! Quem cuida disso é a Ana.</Bolha>}
              </>
            )}
            {fim && <Bolha lado="ia">Vou te passar para a Ana, que cuida disso 😉</Bolha>}
          </div>
          <div className="flex w-24 flex-col items-center justify-between py-2">
            <div className="flex flex-col items-center gap-1">
              <Assistente tamanho={40} nome={ia} />
              <span className="text-[11px] font-semibold">{ia === "Assistente virtual" ? "Assistente" : ia}</span>
              {!fim && <motion.span layoutId="bastao05e" transition={MOLA} className="mt-1 flex size-8 items-center justify-center rounded-full bg-roxo text-white shadow-cartao"><Icone nome="RiChat3Fill" size={15} /></motion.span>}
            </div>
            <div className="flex flex-col items-center gap-1">
              {fim && <motion.span layoutId="bastao05e" transition={MOLA} className="mb-1 flex size-8 items-center justify-center rounded-full bg-azul text-white shadow-cartao"><Icone nome="RiChat3Fill" size={15} /></motion.span>}
              <Pessoa quem="ana" tamanho={40} />
            </div>
          </div>
        </div>
      </LayoutGroup>
      <p className="absolute left-4 top-3 rounded-full bg-white/90 px-2.5 py-1 text-[11px] text-texto-suave shadow-cartao">Pediu uma pessoa? Ela transfere na hora.</p>
    </MolduraDemo>
  );
}

/* ANIM-05F · Tamanho das respostas */
export function Demo05F({ r, valor, compacta }: PropsDemo) {
  const tam = valor && ["curtas", "medias", "detalhadas"].includes(valor) ? valor : ((r["FS-05.11"] as string) ?? "medias");
  const textos: Record<string, string> = {
    curtas: "Entregamos em 10 a 15 dias. 😉",
    medias: "Nosso prazo de entrega é de 10 a 15 dias, em média. Quer que eu já te passe para um vendedor fazer o orçamento?",
    detalhadas:
      "O prazo de entrega é de 10 a 15 dias, em média, contando a partir da confirmação do pagamento. Para regiões fora do DF pode variar um pouco. Se quiser, já te passo para um vendedor montar o orçamento com frete.",
  };
  const ordem = ["curtas", "medias", "detalhadas"];
  return (
    <MolduraDemo titulo="A mesma pergunta, três tamanhos" compacta={compacta} altura={280} fundo="bg-[#efe7dd]">
      <div className="flex h-full gap-3 p-4">
        <div className="flex flex-1 flex-col justify-end gap-2">
          <Bolha lado="cliente">Qual o prazo de entrega?</Bolha>
          <motion.div layout transition={{ type: "spring", stiffness: 300, damping: 26 }} className="max-w-[90%] self-end overflow-hidden rounded-2xl rounded-br-md bg-roxo-suave px-3.5 py-2.5 text-[13.5px] leading-snug text-[#2b2266]">
            <AnimatePresence mode="wait">
              <motion.span key={tam} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} className="block">
                {textos[tam]}
              </motion.span>
            </AnimatePresence>
          </motion.div>
        </div>
        <div className="flex w-6 flex-col items-center justify-end gap-1 pb-1">
          {ordem.map((o, i) => (
            <motion.span key={o} className="w-2 rounded-full" animate={{ height: 12 + i * 14, backgroundColor: ordem.indexOf(tam) >= i ? "#6e56f8" : "#d9d0c2" }} />
          ))}
        </div>
      </div>
    </MolduraDemo>
  );
}

/* ANIM-05G · Pausa natural antes de responder */
export function Demo05G({ r, valor, compacta }: PropsDemo) {
  const modo = valor === "na-hora" || valor === "pausa" ? valor : ((r["FS-05.12"] as string) ?? "pausa");
  const pausa = modo === "pausa";
  const { quadro, reiniciar } = useQuadros(pausa ? [1000, 600, 2000, 2000] : [1000, 2400], modo);
  const respondeu = pausa ? quadro === 3 : quadro === 1;
  return (
    <MolduraDemo titulo={pausa ? "Com uma pausa natural" : "Na hora"} legenda={pausa ? ["Maria envia", "Lida ✓✓", "digitando…", "Resposta"] : "Resposta instantânea, colada na mensagem."} quadro={quadro} reiniciar={reiniciar} compacta={compacta} altura={250} fundo="bg-[#efe7dd]">
      <div className="flex h-full flex-col justify-end gap-2 p-4">
        <Bolha lado="cliente">
          Vocês abrem sábado?
          <span className={cn("ml-2 text-[11px] transition-colors", pausa && quadro >= 1 ? "text-[#34b7f1]" : "text-texto-fraco")}>✓✓</span>
        </Bolha>
        <AnimatePresence mode="wait">
          {pausa && quadro === 2 && (
            <motion.div key="dig" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="self-end">
              <Digitando />
            </motion.div>
          )}
          {respondeu && <Bolha key="resp" lado="ia">Abrimos sim, das 8h às 12h! 😊</Bolha>}
        </AnimatePresence>
        <div className="flex items-center gap-1.5 self-end text-[11px] text-texto-suave">
          <Assistente tamanho={18} nome={nomeAssistente(r)} /> {pausa && quadro === 2 ? "digitando…" : "online"}
        </div>
      </div>
    </MolduraDemo>
  );
}

export { Avatar, EASE };
