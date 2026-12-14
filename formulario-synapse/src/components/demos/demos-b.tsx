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
  const max = (r["FS-05.10.max"] as number) ?? 8;
  const { quadro, reiniciar } = useQuadros(tentar ? [1500, 1500, 1500, 2200] : [1500, 1500, 2200], modo);
  const ia = nomeAssistente(r);
  const fim = quadro === (tentar ? 3 : 2);
  return (
    <MolduraDemo
      titulo="Como funciona: passar para uma pessoa"
      legenda={tentar ? ["Ela tira as dúvidas simples", `Contador sobe (máx. ${max})`, "Assunto de negociação", "Passa para a Ana"] : ["Maria diz o que quer", "Ela entende o assunto", "Passa para a Ana na hora"]}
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
              {tentar && (
                <motion.span key={quadro} initial={{ scale: 1.4 }} animate={{ scale: 1 }} className="rounded-full bg-roxo-suave px-2 py-0.5 text-[11px] font-bold tabular-nums text-roxo">
                  {[2, 4, 5, 5][quadro]}/{max}
                </motion.span>
              )}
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

/* Fila de atendentes, usada por 06A/06D */
function Fila({ vez, ausente }: { vez: number; ausente?: number }) {
  const nomes = ["ana", "bruno", "carla"] as const;
  return (
    <div className="relative flex justify-around">
      {nomes.map((n, i) => (
        <div key={n} className="relative flex w-24 flex-col items-center">
          {vez === i && (
            <motion.div layoutId="seta-fila" transition={MOLA} className="absolute -top-7 flex flex-col items-center text-roxo">
              <span className="text-[10px] font-bold">próxima</span>
              <Icone nome="RiArrowDownLine" size={16} />
            </motion.div>
          )}
          <Pessoa quem={n} tamanho={42} apagado={ausente === i} rotulo={ausente === i ? "ausente" : undefined} />
        </div>
      ))}
    </div>
  );
}

/* ANIM-06A · A assistente distribui sozinha */
export function Demo06A({ compacta }: PropsDemo) {
  const { quadro, reiniciar } = useQuadros([1300, 1500, 1800]);
  const posMaria = quadro >= 1 ? 0 : -1;
  const posJoao = quadro >= 2 ? 1 : -1;
  return (
    <MolduraDemo titulo="Como funciona: distribuição justa" legenda={["Ana é a próxima da vez", "Maria chega e vai para a Ana", "Seu João vai para o Bruno"]} quadro={quadro} reiniciar={reiniciar} compacta={compacta}>
      <LayoutGroup>
        <div className="flex h-full flex-col justify-between p-4 pt-10">
          <Fila vez={quadro} />
          <div className="flex justify-around">
            {[0, 1, 2].map((i) => (
              <div key={i} className="flex h-20 w-28 flex-col items-center gap-1 rounded-2xl border-2 border-dashed border-[#e3dbcf] p-1.5">
                {posMaria === i && <CartaoConversa quem="maria" layoutId="c06a-maria" className="w-full" />}
                {posJoao === i && <CartaoConversa quem="joao" layoutId="c06a-joao" className="w-full" />}
              </div>
            ))}
          </div>
          <div className="flex h-10 items-center gap-2">
            <Icone nome="RiWhatsappLine" size={18} className="text-[#25d366]" />
            {posMaria < 0 && <CartaoConversa quem="maria" layoutId="c06a-maria" />}
            {posJoao < 0 && <CartaoConversa quem="joao" layoutId="c06a-joao" />}
          </div>
        </div>
      </LayoutGroup>
    </MolduraDemo>
  );
}

/* ANIM-06B · O cliente escolhe */
export function Demo06B({ compacta }: PropsDemo) {
  const { quadro, reiniciar } = useQuadros([1500, 1400, 2000]);
  return (
    <MolduraDemo titulo="Como funciona: o cliente escolhe" legenda={["Ela mostra a lista", "Maria toca em Carla", "A conversa vai para a Carla"]} quadro={quadro} reiniciar={reiniciar} compacta={compacta}>
      <LayoutGroup>
        <div className="relative flex h-full items-center justify-around p-4">
          <div className="relative flex h-[260px] w-[150px] flex-col gap-1.5 rounded-[26px] border-[5px] border-azul-profundo bg-[#efe7dd] p-2 pt-5">
            <span className="absolute left-1/2 top-1.5 h-1 w-10 -translate-x-1/2 rounded-full bg-azul-profundo/70" />
            <Bolha lado="ia" className="max-w-full text-[11px]">Com quem você quer falar?</Bolha>
            {(["ana", "bruno", "carla"] as const).map((n) => (
              <motion.div key={n} animate={quadro >= 1 && n === "carla" ? { backgroundColor: "#efebff", scale: 0.96 } : { backgroundColor: "#ffffff", scale: 1 }} className="rounded-lg px-2 py-1.5 text-center text-[11px] font-semibold text-roxo">
                {n === "ana" ? "Ana" : n === "bruno" ? "Bruno" : "Carla"}
              </motion.div>
            ))}
            {quadro < 2 && <CartaoConversa quem="maria" layoutId="c06b-maria" className="mt-auto scale-90" />}
          </div>
          {quadro < 2 && <Dedo x={quadro === 0 ? "38%" : "24%"} y={quadro === 0 ? "75%" : "57%"} tocando={quadro === 1} />}
          <div className="flex flex-col gap-2">
            {(["ana", "bruno", "carla"] as const).map((n) => (
              <div key={n} className={cn("flex min-h-14 w-44 items-center gap-2 rounded-2xl bg-white p-2 ring-1", quadro === 2 && n === "carla" ? "ring-azul" : "ring-[#ece6dc]")}>
                <Pessoa quem={n} tamanho={28} className="w-12" />
                {quadro === 2 && n === "carla" && <CartaoConversa quem="maria" layoutId="c06b-maria" className="flex-1" />}
              </div>
            ))}
          </div>
        </div>
      </LayoutGroup>
    </MolduraDemo>
  );
}

/* ANIM-06C · Fila × Equilíbrio */
export function Demo06C({ modo, compacta }: PropsDemo & { modo: "fila" | "equilibrio" }) {
  const { quadro, reiniciar } = useQuadros([1600, 2200], modo);
  const fila = modo === "fila";
  const dados = fila
    ? [
        { n: "ana" as const, info: "sem receber há 12 min", v: 12 },
        { n: "bruno" as const, info: "sem receber há 40 min", v: 40 },
        { n: "carla" as const, info: "sem receber há 3 min", v: 3 },
      ]
    : [
        { n: "ana" as const, info: "5 conversas", v: 5 },
        { n: "bruno" as const, info: "2 conversas", v: 2 },
        { n: "carla" as const, info: "4 conversas", v: 4 },
      ];
  const alvo = 1;
  return (
    <MolduraDemo
      titulo={fila ? "Fila: quem está há mais tempo sem receber" : "Equilíbrio: quem tem menos conversas"}
      legenda={fila ? "Como numa fila de banco: vai para quem espera há mais tempo." : "Quem está mais livre recebe."}
      quadro={quadro}
      reiniciar={reiniciar}
      compacta={compacta}
    >
      <LayoutGroup>
        <div className="flex h-full flex-col justify-between p-4">
          <div className="flex h-12 justify-center">{quadro === 0 && <CartaoConversa quem="maria" layoutId={`c06c-${modo}`} texto="Nova conversa" />}</div>
          <div className="flex items-end justify-around">
            {dados.map((d, i) => (
              <div key={d.n} className="flex w-28 flex-col items-center gap-2">
                <div className="flex h-16 flex-col-reverse items-center justify-start gap-0.5">
                  {fila ? (
                    <div className="relative size-12">
                      <svg viewBox="0 0 36 36" className="size-12 -rotate-90">
                        <circle cx="18" cy="18" r="15" fill="none" stroke="#ece6dc" strokeWidth="4" />
                        <motion.circle cx="18" cy="18" r="15" fill="none" stroke={i === alvo ? "#6e56f8" : "#b9ae9e"} strokeWidth="4" strokeLinecap="round" initial={{ pathLength: 0 }} animate={{ pathLength: d.v / 45 }} transition={{ duration: 1 }} />
                      </svg>
                      <Icone nome="RiTimerLine" size={15} className="absolute inset-0 m-auto text-texto-suave" />
                    </div>
                  ) : (
                    Array.from({ length: d.v + (quadro === 1 && i === alvo ? 1 : 0) }).map((_, j) => (
                      <motion.span key={j} initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} className={cn("h-2 w-10 rounded-sm", j === d.v ? "bg-roxo" : "bg-[#d9d0c2]")} />
                    ))
                  )}
                </div>
                <Pessoa quem={d.n} tamanho={40} rotulo={d.info} />
                <div className="h-10">{quadro === 1 && i === alvo && <CartaoConversa quem="maria" layoutId={`c06c-${modo}`} />}</div>
              </div>
            ))}
          </div>
        </div>
      </LayoutGroup>
    </MolduraDemo>
  );
}

/* ANIM-06D · Volta para o mesmo atendente */
export function Demo06D({ r, compacta }: PropsDemo) {
  const ligado = r["FS-06.03"] !== false;
  const { quadro, reiniciar } = useQuadros([1500, 1900, 1500, 2000], ligado);
  const variante = quadro >= 2;
  const destino = !ligado ? 1 : variante ? 1 : 0;
  const chegou = quadro === 1 || quadro === 3;
  return (
    <MolduraDemo
      titulo="Como funciona: cliente conhecido"
      legenda={ligado ? ["Seu João já foi da Ana", "Ele fura a fila e volta para ela", "Se a Ana estiver ausente…", "…segue a fila: agora é do Bruno"] : "Desligado: toda conversa segue a regra de vez."}
      quadro={quadro}
      reiniciar={reiniciar}
      compacta={compacta}
    >
      <LayoutGroup>
        <div className="flex h-full flex-col justify-between p-4 pt-10">
          <Fila vez={1} ausente={variante && ligado ? 0 : undefined} />
          <div className="flex justify-around">
            {[0, 1, 2].map((i) => (
              <div key={i} className="flex h-16 w-28 items-center justify-center rounded-2xl border-2 border-dashed border-[#e3dbcf] p-1.5">
                {chegou && destino === i && <CartaoConversa quem="joao" layoutId={`c06d-${quadro}`} className="w-full" />}
              </div>
            ))}
          </div>
          <div className="flex h-11 items-center gap-2">
            {!chegou && (
              <CartaoConversa
                quem="joao"
                layoutId={`c06d-${quadro + 1}`}
                selo={ligado ? <span className="rounded-full bg-roxo-suave px-2 py-0.5 text-[10px] font-bold text-roxo">Já foi atendido pela Ana</span> : null}
              />
            )}
            {quadro === 3 && ligado && (
              <motion.span initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="rounded-full bg-azul-suave px-2.5 py-1 text-[11px] font-bold text-azul">
                Agora é do Bruno
              </motion.span>
            )}
          </div>
        </div>
      </LayoutGroup>
    </MolduraDemo>
  );
}

export { Avatar, EASE };
