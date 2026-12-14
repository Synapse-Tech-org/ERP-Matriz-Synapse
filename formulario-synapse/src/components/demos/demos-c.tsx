"use client";

import { AnimatePresence, LayoutGroup, motion } from "framer-motion";
import { useEffect, useState } from "react";
import type { Regua, Setor, Etapa } from "@/dados/padroes";
import { minutosHumanos } from "@/dados/padroes";
import { nomeAssistente, nomeEmpresa } from "@/dados/ramos";
import { mensagemSistema, preencherEtiquetas } from "@/dados/textos";
import { cn } from "@/lib/utils";
import { Icone } from "@/components/ui/icone";
import { Avatar } from "@/components/ui/avatar";
import { temaDe } from "@/components/previa/tema";
import { Assistente, Bolha, CartaoConversa, Dedo, EASE, MOLA, MolduraDemo, Pessoa, Relogio, useQuadros } from "./base";
import type { PropsDemo } from "./demos-a";

/* ANIM-06E · Triagem por setor */
export function Demo06E({ r, compacta }: PropsDemo) {
  const { quadro, reiniciar } = useQuadros([1400, 1600, 1800, 1600, 2000]);
  const marcados = ((r["FS-02.03"] as Setor[] | undefined) ?? []).filter((s) => s.ativo).map((s) => s.nome.split(" /")[0]);
  const setores = Array.from(new Set(["Vendas", "Suporte", ...marcados, "Financeiro"])).slice(0, 3);
  const ambigua = quadro >= 3;
  const brilha = (t: string) => (
    <motion.span className="rounded px-0.5" animate={quadro >= 1 && !ambigua ? { backgroundColor: "rgba(110,86,248,.25)", color: "#3b2a9e" } : { backgroundColor: "rgba(0,0,0,0)" }}>
      {t}
    </motion.span>
  );
  return (
    <MolduraDemo
      titulo="Como funciona: triagem por setor"
      legenda={["Mensagem chega", "Ela entende o assunto", "Vai para o Suporte", "Mensagem sem assunto?", "Ela pergunta com botões"]}
      quadro={quadro}
      reiniciar={reiniciar}
      compacta={compacta}
    >
      <LayoutGroup>
        <div className="flex h-full flex-col gap-3 p-4">
          <div className="flex min-h-[86px] flex-col gap-1.5">
            {!ambigua ? (
              quadro < 2 && (
                <motion.div layoutId="c06e" transition={MOLA} className="w-fit max-w-[90%] rounded-2xl rounded-bl-md bg-white px-3 py-2 text-[13px] shadow-cartao">
                  Minha geladeira {brilha("parou de gelar")}, está na {brilha("garantia")}?
                  {quadro === 1 && (
                    <motion.span initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} className="ml-2 inline-block rounded-full bg-roxo px-2 py-0.5 text-[10px] font-bold text-white">
                      Suporte
                    </motion.span>
                  )}
                </motion.div>
              )
            ) : (
              <>
                <Bolha lado="cliente">oi, tudo bem?</Bolha>
                {quadro === 4 && (
                  <>
                    <Bolha lado="ia">Oi! Como posso ajudar?</Bolha>
                    <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="flex gap-1.5 self-end">
                      {["Comprar", "Suporte", "Financeiro"].map((b) => (
                        <span key={b} className="rounded-full bg-white px-3 py-1 text-[11.5px] font-semibold text-roxo ring-1 ring-roxo-borda">{b}</span>
                      ))}
                    </motion.div>
                  </>
                )}
              </>
            )}
          </div>
          <div className="grid flex-1 gap-2" style={{ gridTemplateColumns: `repeat(${setores.length}, minmax(0,1fr))` }}>
            {setores.map((s) => (
              <div key={s} className={cn("flex flex-col gap-2 rounded-2xl bg-white p-2 ring-1 transition", s === "Suporte" && quadro === 2 ? "ring-roxo" : "ring-[#ece6dc]")}>
                <span className="text-[11px] font-bold text-texto-suave">{s}</span>
                {s === "Suporte" && quadro === 2 && (
                  <motion.div layoutId="c06e" transition={MOLA} className="rounded-xl bg-roxo-suave px-2 py-1.5 text-[11px] text-[#2b2266]">
                    parou de gelar…
                  </motion.div>
                )}
                {s === "Suporte" && quadro === 2 && <span className="mt-auto text-[10px] text-texto-suave">→ próximo da fila do Suporte</span>}
              </div>
            ))}
          </div>
        </div>
      </LayoutGroup>
    </MolduraDemo>
  );
}

/* ANIM-06G · Fora do horário */
export function Demo06G({ r, valor, compacta }: PropsDemo) {
  const modo = valor === "encaminhar" || valor === "lista" ? valor : ((r["FS-06.07"] as string) ?? "encaminhar");
  const encaminhar = modo === "encaminhar";
  const { quadro, reiniciar } = useQuadros(encaminhar ? [1500, 1800, 1700, 2000] : [1500, 1800, 2200], modo);
  const aviso = (r["FS-06.07.aviso"] as string)?.trim() || "Nosso atendimento está fechado agora. Já deixei sua mensagem com a equipe e respondemos a partir das 8h. 😉";
  const manha = encaminhar && quadro === 3;
  return (
    <MolduraDemo
      titulo="Como funciona: fora do horário"
      legenda={encaminhar ? ["21:40, fechado", "Ela avisa", "Fica com a Ana: “Responder às 8h”", "Amanhece e a Ana responde"] : ["21:40, fechado", "Ela avisa", "Mostra a lista de atendentes"]}
      quadro={quadro}
      reiniciar={reiniciar}
      compacta={compacta}
    >
      <motion.div className="flex h-full gap-3 p-4" animate={{ backgroundColor: manha ? "#fff6e6" : "#e9ebf3" }} transition={{ duration: 0.8 }}>
        <div className="flex flex-1 flex-col gap-1.5">
          <div className="mb-auto flex items-center gap-2">
            <Relogio hora={manha ? "08:02" : "21:40"} escuro={!manha} />
            <span className={cn("rounded-full px-2.5 py-1 text-[11px] font-bold", manha ? "bg-sucesso-suave text-sucesso" : "bg-atencao-suave text-[#7a5408]")}>{manha ? "Aberto" : "Fechado"}</span>
          </div>
          <Bolha lado="cliente">Consegue me mandar o orçamento?</Bolha>
          {quadro >= 1 && <Bolha lado="ia">{aviso}</Bolha>}
          {!encaminhar && quadro === 2 && (
            <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="flex gap-1.5 self-end">
              {["Ana", "Bruno", "Carla"].map((b) => (
                <span key={b} className="rounded-full bg-white px-3 py-1 text-[11.5px] font-semibold text-roxo ring-1 ring-roxo-borda">{b}</span>
              ))}
            </motion.div>
          )}
          {manha && <Bolha lado="atendente">Bom dia, Maria! Aqui é a Ana, já te mando o orçamento.</Bolha>}
        </div>
        {encaminhar && (
          <div className="flex w-32 flex-col items-center justify-center gap-2 rounded-2xl bg-white/80 p-2 ring-1 ring-[#ece6dc]">
            <Pessoa quem="ana" tamanho={34} />
            {quadro >= 2 && (
              <motion.div initial={{ opacity: 0, y: -16 }} animate={{ opacity: 1, y: 0 }} transition={MOLA} className="w-full">
                <CartaoConversa quem="maria" className="w-full" />
                <span className={cn("mt-1 block rounded-full px-2 py-0.5 text-center text-[10px] font-bold", manha ? "bg-sucesso-suave text-sucesso" : "bg-azul-suave text-azul")}>{manha ? "Respondida" : "Responder às 8h"}</span>
              </motion.div>
            )}
          </div>
        )}
      </motion.div>
    </MolduraDemo>
  );
}

/* ANIM-07A · Funil movido pela assistente */
export function Demo07A({ r, compacta }: PropsDemo) {
  const ligado = r["FS-07.03"] !== false;
  const { quadro, reiniciar } = useQuadros([1300, 1500, 2200], ligado);
  const etapas = ((r["FS-07.01"] as Etapa[] | undefined) ?? []).map((e) => e.nome);
  const iOrc = Math.max(0, etapas.findIndex((e) => /orçamento/i.test(e)));
  const iNeg = etapas.findIndex((e) => /negocia|proposta/i.test(e));
  const colunas = etapas.length >= 3 ? etapas.slice(Math.max(0, iOrc - 1), Math.max(0, iOrc - 1) + 3) : ["Triagem", "Orçamento enviado", "Negociação"];
  const de = colunas.findIndex((c) => c === etapas[iOrc]) >= 0 ? colunas.findIndex((c) => c === etapas[iOrc]) : 1;
  const para = iNeg >= 0 && colunas.includes(etapas[iNeg]) ? colunas.indexOf(etapas[iNeg]) : Math.min(de + 1, colunas.length - 1);
  const pos = quadro === 2 && ligado ? para : de;
  return (
    <MolduraDemo titulo="Como funciona: funil automático" legenda={ligado ? ["Maria está em Orçamento", "Ela pergunta do parcelamento", "O card pula para Negociação"] : "Desligado: a equipe move os cartões à mão."} quadro={quadro} reiniciar={reiniciar} compacta={compacta}>
      <LayoutGroup>
        <div className="flex h-full flex-col gap-3 p-4">
          <div className="flex h-11 justify-end">{quadro >= 1 && <Bolha lado="cliente" className="self-end">fecha em 3x no cartão?</Bolha>}</div>
          <div className="grid flex-1 grid-cols-3 gap-2">
            {colunas.map((c, i) => (
              <div key={c} className="flex flex-col gap-2 rounded-2xl bg-[#efe9df] p-2">
                <span className="truncate text-[11px] font-bold">{c}</span>
                {pos === i && (
                  <motion.div layoutId="c07a" transition={MOLA} className="rounded-xl bg-white p-2 shadow-cartao">
                    <div className="flex items-center gap-1.5">
                      <Avatar nome="Maria" cor="#c2876b" tamanho={20} className="ring-0" />
                      <span className="text-[12px] font-semibold">Maria</span>
                    </div>
                    {quadro === 2 && ligado && (
                      <motion.span initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.4 }} className="mt-1.5 flex items-center gap-1 text-[10px] font-semibold text-roxo">
                        <Icone nome="RiSparkling2Fill" size={10} /> Movido pela assistente
                      </motion.span>
                    )}
                  </motion.div>
                )}
                <div className="h-8 rounded-xl bg-white/60" />
              </div>
            ))}
          </div>
        </div>
      </LayoutGroup>
    </MolduraDemo>
  );
}

/* ANIM-08A · Follow-up */
export function Demo08A({ r, compacta }: PropsDemo) {
  const regua = (r["FS-08.01.regua"] as Regua | undefined) ?? { primeira: 45, segunda: 180, tentativas: 3 };
  const ligado = r["FS-08.01"] !== false;
  const { quadro, reiniciar } = useQuadros([1300, 1500, 1500, 2200], JSON.stringify(regua));
  const marcas = Array.from({ length: regua.tentativas }, (_, i) => (i === 0 ? regua.primeira : regua.primeira + regua.segunda * i));
  const total = marcas[marcas.length - 1];
  const hora = (m: number) => {
    const t = 10 * 60 + m;
    const d = Math.floor(t / 1440);
    const h = Math.floor((t % 1440) / 60);
    return `${d ? `+${d}d ` : ""}${String(h).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
  };
  const respondeu = quadro === 3;
  return (
    <MolduraDemo
      titulo="Como funciona: lembretes"
      legenda={ligado ? ["Maria parou de responder às 10:00", `1º lembrete após ${minutosHumanos(regua.primeira)}`, "2º lembrete", "Maria responde e os próximos se desfazem"] : "Desligado: ninguém é lembrado automaticamente."}
      quadro={quadro}
      reiniciar={reiniciar}
      compacta={compacta}
    >
      <div className="flex h-full flex-col justify-center gap-6 px-6">
        <div className="relative h-1.5 rounded-full bg-[#ece6dc]">
          <motion.div className="absolute inset-y-0 left-0 rounded-full bg-roxo/40" animate={{ width: `${[0, 30, 60, 70][quadro]}%` }} transition={{ duration: 1.2, ease: "linear" }} />
          <div className="absolute -top-8 left-0 -translate-x-1/2 text-center">
            <span className="text-[10.5px] font-semibold text-texto-suave">10:00</span>
          </div>
          <span className="absolute -top-1 left-0 size-3.5 -translate-x-1/2 rounded-full bg-texto-fraco ring-4 ring-[#fbfaf7]" />
          {ligado &&
            marcas.map((m, i) => {
              const left = 8 + (m / total) * 84;
              const visivel = quadro >= i + 1 && !(respondeu && i >= 2);
              const desfeito = respondeu && i >= 2;
              return (
                <div key={i} className="absolute -top-1" style={{ left: `${left}%` }}>
                  <motion.span animate={{ opacity: desfeito ? 0.2 : 1, scale: visivel ? 1 : 0.7 }} className={cn("block size-3.5 -translate-x-1/2 rounded-full ring-4 ring-[#fbfaf7]", visivel ? "bg-roxo" : "bg-[#d9d0c2]")} />
                  <span className="absolute -top-7 -translate-x-1/2 whitespace-nowrap text-[10.5px] font-semibold tabular-nums text-texto-suave">{hora(m)}</span>
                  <AnimatePresence>
                    {visivel && i < 2 && (
                      <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="absolute top-6 w-36 -translate-x-1/2 rounded-xl rounded-tl-sm bg-roxo-suave px-2.5 py-1.5 text-[11px] leading-snug text-[#2b2266]">
                        {i === 0 ? "Oi, Maria! Ficou alguma dúvida?" : "Ainda posso te ajudar com o orçamento?"}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
        </div>
        <div className="mt-12 flex h-9 items-center gap-2">
          <AnimatePresence>
            {respondeu && ligado && (
              <motion.div initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} className="flex items-center gap-2">
                <Avatar nome="Maria" cor="#c2876b" tamanho={26} />
                <span className="rounded-2xl rounded-bl-md bg-white px-3 py-1.5 text-[12.5px] shadow-cartao">Opa! Pode mandar sim 😊</span>
                <span className="rounded-full bg-fundo-2 px-2 py-0.5 text-[10px] font-semibold text-texto-fraco line-through">Em follow-up</span>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </MolduraDemo>
  );
}

/* ANIM-08B · Reativação */
export function Demo08B({ r, compacta }: PropsDemo) {
  const dias = (r["FS-08.02.dias"] as number) ?? 30;
  const { quadro, reiniciar } = useQuadros([2200, 1600, 2000], dias);
  const dia = quadro === 0 ? null : dias;
  return (
    <MolduraDemo titulo="Como funciona: reativação" legenda={[`Os dias passam (${dias})`, "A assistente manda um oi", "Seu João responde e volta"]} quadro={quadro} reiniciar={reiniciar} compacta={compacta}>
      <div className="flex h-full items-center justify-around gap-4 p-4">
        <div className="w-24 overflow-hidden rounded-2xl bg-white text-center shadow-cartao ring-1 ring-[#ece6dc]">
          <div className="bg-[#d64545] py-1 text-[10px] font-bold text-white">DIAS SEM CONVERSA</div>
          <motion.div className="py-3 text-4xl font-bold tabular-nums" key={quadro} initial={{ rotateX: -90 }} animate={{ rotateX: 0 }}>
            {quadro === 0 ? <Contador ate={dias} /> : dia}
          </motion.div>
        </div>
        <div className="flex flex-1 flex-col gap-2">
          <motion.div animate={{ filter: quadro === 2 ? "grayscale(0)" : "grayscale(1)", opacity: quadro === 2 ? 1 : 0.55 }} transition={{ duration: 0.8 }}>
            <CartaoConversa quem="joao" texto={quadro === 2 ? "Voltou a conversar" : "Sumido"} />
          </motion.div>
          {quadro >= 1 && <Bolha lado="ia">Seu João, sentimos sua falta! Tem novidade por aqui.</Bolha>}
          {quadro === 2 && <Bolha lado="cliente">Opa! Me manda as novidades.</Bolha>}
        </div>
      </div>
    </MolduraDemo>
  );
}

function Contador({ ate }: { ate: number }) {
  const [n, setN] = useState(1);
  useEffect(() => {
    setN(1);
    const passo = Math.max(1, Math.round(ate / 20));
    const id = setInterval(() => setN((x) => (x + passo >= ate ? ate : x + passo)), 90);
    return () => clearInterval(id);
  }, [ate]);
  return <>{n}</>;
}

/* ANIM-08C · Avaliação */
export function Demo08C({ r, valor, compacta }: PropsDemo) {
  const { quadro, reiniciar } = useQuadros([1500, 1300, 1900, 1800]);
  const tipo = valor && ["nota", "emojis", "palavras"].includes(valor) ? valor : ((r["FS-08.08"] as string) ?? "nota");
  const resposta = tipo === "emojis" ? "😍" : tipo === "palavras" ? "Excelente" : "9";
  const escala = tipo === "emojis" ? ["😡", "😕", "😐", "🙂", "😍"] : tipo === "palavras" ? ["Ruim", "Mediano", "Bom", "Excelente"] : null;
  const pergunta = ((r["FS-08.05.pergunta"] as string) ?? `Como você avalia o atendimento da ${nomeEmpresa(r)}?`).trim();
  const variante = quadro === 3;
  return (
    <MolduraDemo titulo="Como funciona: avaliação" legenda={["Atendimento finalizado, ela pergunta", `Maria responde ${tipo === "nota" ? "9" : tipo === "emojis" ? "com um emoji" : "Excelente"}`, "A nota vai para o painel", "Não respondeu? Ela nunca insiste"]} quadro={quadro} reiniciar={reiniciar} compacta={compacta}>
      <LayoutGroup>
        <div className="flex h-full gap-3 p-4">
          <div className="flex flex-1 flex-col justify-end gap-1.5">
            <Bolha lado="ia">{preencherEtiquetas(pergunta, r)}</Bolha>
            {escala && (
              <div className="flex flex-wrap gap-1.5">
                {escala.map((e) => (
                  <span key={e} className={cn("rounded-full bg-white px-2.5 py-1 text-[12px] shadow-cartao ring-1", quadro >= 1 && e === resposta ? "ring-roxo" : "ring-[#ece6dc]")}>{e}</span>
                ))}
              </div>
            )}
            {quadro === 1 && (
              <motion.div layoutId="nota08c" className="self-start rounded-2xl rounded-bl-md bg-white px-4 py-2 text-xl font-bold shadow-cartao">{resposta}</motion.div>
            )}
            {quadro === 2 && <Bolha lado="ia">{preencherEtiquetas((r["FS-08.05.agradecimento"] as string) ?? "Obrigado pela avaliação, [nome]!", r)}</Bolha>}
            {variante && <span className="self-center rounded-full bg-white px-3 py-1 text-[11px] text-texto-suave shadow-cartao">Maria não respondeu · nada acontece</span>}
          </div>
          <div className="flex w-36 flex-col justify-center gap-2 rounded-2xl bg-white p-3 shadow-cartao ring-1 ring-[#ece6dc]">
            <span className="text-[10.5px] font-bold text-texto-suave">Satisfação</span>
            <div className="flex items-center gap-2">
              <Avatar nome="Ana" cor="#e07a5f" tamanho={26} className="ring-0" />
              <span className="text-[12px] font-semibold">Ana</span>
              <motion.span key={quadro >= 2 ? "a" : "b"} initial={{ scale: 1.5, color: "#6e56f8" }} animate={{ scale: 1, color: "#14213d" }} className="ml-auto text-lg font-bold tabular-nums">
                {quadro >= 2 ? "9,4" : "9,3"}
              </motion.span>
            </div>
            <div className="h-6">{quadro === 2 && <motion.div layoutId="nota08c" transition={MOLA} className="mx-auto w-fit rounded-full bg-roxo px-2 text-xs font-bold text-white">{tipo === "nota" ? "+9" : "+1"}</motion.div>}</div>
          </div>
        </div>
      </LayoutGroup>
    </MolduraDemo>
  );
}

/* ANIM-09A · CRM trocando de tema */
export function Demo09A({ r, valor, compacta }: PropsDemo) {
  const marca = (valor ?? r["FS-09.01"]) === "marca";
  const tema = temaDe({ ...r, "FS-09.01": marca ? "marca" : "padrao" });
  const { quadro, reiniciar } = useQuadros(marca ? [1300, 2200] : [2400], marca);
  const cor = marca && quadro === 1 ? tema.cor : "#1F74E0";
  const sidebar = marca && quadro === 1 ? tema.sidebarFundo : tema.sidebarEscura ? "#0C2A43" : "#ffffff";
  const empresa = marca && quadro === 1 ? nomeEmpresa(r) : "Synapse";
  return (
    <MolduraDemo titulo={marca ? "Sua marca no CRM" : "Padrão Synapse"} legenda={marca ? ["Tema azul Synapse", "A cor da sua marca toma conta"] : "Limpo, testado e confortável para usar o dia todo."} quadro={quadro} reiniciar={reiniciar} compacta={compacta}>
      <div className="relative flex h-full overflow-hidden">
        <motion.div className="flex w-[30%] flex-col gap-2 p-3" animate={{ backgroundColor: sidebar }} transition={{ duration: 0.6, delay: 0.1 }}>
          <div className="flex items-center gap-2">
            <motion.span className="flex size-7 items-center justify-center rounded-lg text-xs font-bold text-white" animate={{ backgroundColor: cor }}>{empresa.charAt(0)}</motion.span>
            <span className={cn("truncate text-[12px] font-bold", tema.sidebarEscura ? "text-white" : "text-texto")}>{empresa}</span>
          </div>
          {[0, 1, 2, 3, 4].map((i) => (
            <motion.div key={i} className="h-5 rounded-md" animate={{ backgroundColor: i === 1 ? `${cor}40` : tema.sidebarEscura ? "rgba(255,255,255,.08)" : "#eef2f7" }} style={{ borderLeft: i === 1 ? `3px solid ${cor}` : undefined }} />
          ))}
        </motion.div>
        <div className="flex flex-1 flex-col gap-2 bg-[#F4F7FB] p-3">
          <div className="h-4 w-1/3 rounded bg-white" />
          <div className="grid grid-cols-3 gap-2">
            {[0, 1, 2].map((i) => (
              <div key={i} className="rounded-lg bg-white p-2">
                <div className="h-2 w-1/2 rounded bg-[#e1e8f0]" />
                <motion.div className="mt-2 h-4 w-2/3 rounded" animate={{ backgroundColor: i === 0 ? cor : "#cbd8e6" }} />
              </div>
            ))}
          </div>
          <div className="flex-1 rounded-lg bg-white" />
          <motion.div className="ml-auto h-8 w-28 rounded-full" animate={{ backgroundColor: cor }} />
        </div>
        <AnimatePresence>
          {marca && quadro === 1 && (
            <motion.div
              key="onda"
              className="pointer-events-none absolute inset-y-0 w-1/3"
              style={{ background: `linear-gradient(90deg, transparent, ${tema.cor}55, transparent)` }}
              initial={{ left: "-35%" }}
              animate={{ left: "110%" }}
              transition={{ duration: 0.9, ease: EASE }}
            />
          )}
        </AnimatePresence>
      </div>
    </MolduraDemo>
  );
}

/* ANIM-12A · Confirmação de consulta */
export function Demo12A({ r, compacta }: PropsDemo) {
  const { quadro, reiniciar } = useQuadros([1400, 1800, 1300, 2000]);
  const confirmada = quadro === 3;
  const antecedencia = (r["FS-12.03.antecedencia"] as number) ?? 24;
  const texto = preencherEtiquetas((r["FS-12.03.texto"] as string) ?? "Olá, [nome]! Confirmando sua consulta com [profissional] amanhã às [horário]. Podemos confirmar?", r);
  return (
    <MolduraDemo titulo="Como funciona: confirmação" legenda={["Consulta agendada", `${antecedencia} h antes, a mensagem sai`, "Maria toca em Confirmar", "Fica verde na agenda"]} quadro={quadro} reiniciar={reiniciar} compacta={compacta}>
      <div className="relative flex h-full gap-3 p-4">
        <div className="flex w-[42%] flex-col gap-1.5 rounded-2xl bg-white p-2.5 shadow-cartao ring-1 ring-[#ece6dc]">
          <span className="text-[10.5px] font-bold text-texto-suave">Agenda · amanhã</span>
          {["08:00", "09:00", "10:00"].map((h, i) => (
            <div key={h} className="flex items-center gap-2 text-[11px]">
              <span className="w-9 tabular-nums text-texto-fraco">{h}</span>
              {i === 1 ? (
                <motion.div className="flex-1 rounded-lg px-2 py-1.5 font-semibold" animate={{ backgroundColor: confirmada ? "#e4f4ec" : "#eef0f3", color: confirmada ? "#17835a" : "#5a6b7b" }}>
                  Maria · {confirmada ? "✓ Confirmada" : "Agendada"}
                </motion.div>
              ) : (
                <div className="h-7 flex-1 rounded-lg bg-[#f6f3ee]" />
              )}
            </div>
          ))}
          <Relogio hora={quadro === 0 ? "Hoje 08:00" : "Véspera 09:00"} className="mt-auto self-start text-xs" />
        </div>
        <div className="flex flex-1 flex-col justify-end gap-1.5 rounded-2xl bg-[#efe7dd] p-2.5">
          {quadro >= 1 && (
            <>
              <Bolha lado="ia" className="max-w-full text-[12px]">{texto}</Bolha>
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex gap-1.5 self-end">
                <motion.span animate={quadro >= 2 ? { scale: [1, 0.9, 1], backgroundColor: "#6e56f8", color: "#fff" } : {}} className="rounded-full bg-white px-3 py-1 text-[11.5px] font-semibold text-roxo ring-1 ring-roxo-borda">
                  Confirmar
                </motion.span>
                <span className="rounded-full bg-white px-3 py-1 text-[11.5px] font-semibold text-roxo ring-1 ring-roxo-borda">Remarcar</span>
              </motion.div>
            </>
          )}
        </div>
        {(quadro === 1 || quadro === 2) && <Dedo x={quadro === 1 ? "85%" : "64%"} y={quadro === 1 ? "90%" : "80%"} tocando={quadro === 2} />}
      </div>
    </MolduraDemo>
  );
}

export { Assistente, nomeAssistente, mensagemSistema };
