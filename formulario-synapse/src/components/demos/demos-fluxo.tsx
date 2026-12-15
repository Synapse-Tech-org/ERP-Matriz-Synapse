"use client";

import { AnimatePresence, LayoutGroup, motion } from "framer-motion";
import type { Setor } from "@/dados/padroes";
import { cn } from "@/lib/utils";
import { Icone } from "@/components/ui/icone";
import { Assistente, Bolha, CartaoConversa, EASE, MolduraDemo, Pessoa, useQuadros } from "./base";
import { Conexao, Narracao, SetaH } from "./setas";
import type { PropsDemo } from "./demos-a";

/* Demonstrações de setores e distribuição (02A, 02B, 06A, 06B, 06C, 06D, 06E).
   Ritmo calmo (quadros de ~3 s), uma frase explicando cada quadro e setas pontilhadas que andam. */

type Quem = "maria" | "joao" | "lucia" | "ana" | "bruno" | "carla";
const NOMES = ["ana", "bruno", "carla"] as const;
const ALTURA = 390;
const SUAVE = { duration: 0.6, ease: EASE };
const centro = (i: number, total = 3) => (i + 0.5) / total;

function nomesDosSetores(r: PropsDemo["r"]) {
  const marcados = ((r["FS-02.03"] as Setor[] | undefined) ?? []).filter((s) => s.ativo).map((s) => s.nome.split(" /")[0]);
  return Array.from(new Set(["Vendas", "Suporte", ...marcados, "Financeiro"])).slice(0, 3);
}

/** Faixa de cima: cliente → assistente. `esquerda` troca o cartão por outro conteúdo. */
function Faixa({ esquerda, seta, alturaMin = 52 }: { esquerda: React.ReactNode; seta: boolean; alturaMin?: number }) {
  return (
    <div className="grid grid-cols-[1fr_auto_1fr] items-center" style={{ minHeight: alturaMin }}>
      <div className="flex items-center justify-end gap-1">
        {esquerda}
        <SetaH ativa={seta} largura={44} />
      </div>
      <div className="flex w-20 flex-col items-center gap-0.5">
        <Assistente tamanho={38} />
        <span className="text-[11px] font-semibold text-texto">Assistente</span>
      </div>
      <div />
    </div>
  );
}

function Vaga({ children, className }: { children?: React.ReactNode; className?: string }) {
  return <div className={cn("flex h-12 w-full items-center justify-center rounded-2xl border-2 border-dashed border-[#e3dbcf] p-1", className)}>{children}</div>;
}

function PilulaVez({ id, ativo }: { id: string; ativo: boolean }) {
  return (
    <div className="flex h-5 items-center">
      {ativo && (
        <motion.span layoutId={id} transition={{ type: "spring", stiffness: 120, damping: 20 }} className="rounded-full bg-roxo px-2 py-0.5 text-[10px] font-bold text-white">
          é a vez
        </motion.span>
      )}
    </div>
  );
}

/** Cena de distribuição entre atendentes (06A e 06D). */
function CenaDistribuicao({
  prefixo,
  narracao,
  vez,
  ausente,
  lane,
  setaCliente,
  alvo,
  slots,
}: {
  prefixo: string;
  narracao: string;
  vez: number;
  ausente?: number;
  lane: { quem: Quem; selo?: React.ReactNode } | null;
  setaCliente: boolean;
  alvo: number | null;
  slots: (Quem | null)[];
}) {
  return (
    <LayoutGroup id={prefixo}>
      <div className="flex h-full flex-col gap-2 p-4">
        <Narracao texto={narracao} />
        <Faixa seta={setaCliente} esquerda={lane ? <CartaoConversa quem={lane.quem} layoutId={`${prefixo}-${lane.quem}`} selo={lane.selo} className="shrink" /> : null} />
        <Conexao para={centro(alvo ?? 1)} ativa={alvo !== null} altura={38} />
        <div className="grid flex-1 grid-cols-3 gap-2">
          {NOMES.map((n, i) => (
            <div key={n} className="flex flex-col items-center gap-0.5">
              <Pessoa quem={n} tamanho={42} apagado={ausente === i} rotulo={ausente === i ? "ausente" : undefined} />
              <PilulaVez id={`${prefixo}-vez`} ativo={vez === i && ausente !== i} />
              <Vaga>{slots[i] && <CartaoConversa quem={slots[i]!} layoutId={`${prefixo}-${slots[i]}`} className="w-full" />}</Vaga>
            </div>
          ))}
        </div>
      </div>
    </LayoutGroup>
  );
}

/* ANIM-02A · Setores separando conversas */
export function Demo02A({ r, compacta }: PropsDemo) {
  const setores = nomesDosSetores(r);
  const { quadro, reiniciar } = useQuadros([3000, 3200, 3400, 3400]);
  const conversas: { quem: "maria" | "joao" | "lucia"; texto: string }[] = [
    { quem: "maria", texto: "Quero um orçamento" },
    { quem: "joao", texto: "Meu pedido deu defeito" },
    { quem: "lucia", texto: "2ª via do boleto" },
  ];
  const narracao = [
    "Sem setores, todas as conversas caem na mesma caixa, misturadas.",
    `Com setores, a caixa se divide: ${setores.slice(0, -1).join(", ")} e ${setores[setores.length - 1]}.`,
    "A assistente entende o assunto de cada conversa e escolhe o setor certo.",
    "Cada conversa chega no setor certo, e quem trabalha ali só vê o que é seu.",
  ][quadro];
  const cartao = (c: (typeof conversas)[number], cls?: string) => <CartaoConversa key={c.quem} quem={c.quem} layoutId={`c02a-${c.quem}`} texto={c.texto} className={cls} />;
  return (
    <MolduraDemo titulo="Como funciona: setores" legenda={["Tudo misturado", "A caixa se divide", "Ela entende o assunto", "Cada um no seu setor"]} quadro={quadro} reiniciar={reiniciar} compacta={compacta} altura={ALTURA}>
      <LayoutGroup id="c02a">
        <div className="flex h-full flex-col gap-2 p-4">
          <Narracao texto={narracao} />
          {quadro === 0 ? (
            <motion.div layout transition={SUAVE} className="flex flex-1 flex-col justify-center gap-2 rounded-2xl border-2 border-dashed border-[#e0d8cc] p-3">
              <span className="text-xs font-semibold text-texto-suave">Caixa única</span>
              {conversas.map((c) => cartao(c, "w-fit"))}
            </motion.div>
          ) : (
            <>
              <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} transition={SUAVE} className="flex min-h-[48px] items-center justify-center gap-2">
                {quadro < 3 ? conversas.map((c) => cartao(c, "min-w-0 flex-1")) : <span className="text-xs text-texto-fraco">Nada misturado na entrada</span>}
              </motion.div>
              <div className="relative w-full">
                {setores.map((s, i) => (
                  <Conexao key={s} de={0.5} para={centro(i, setores.length)} ativa={quadro === 2} altura={44} className="absolute inset-x-0 top-0" />
                ))}
                <div style={{ height: 44 }} />
              </div>
              <motion.div initial={{ opacity: 0, scaleY: 0.85 }} animate={{ opacity: 1, scaleY: 1 }} transition={SUAVE} className="grid flex-1 gap-2" style={{ gridTemplateColumns: `repeat(${setores.length}, minmax(0,1fr))` }}>
                {setores.map((s, i) => (
                  <div key={s} className={cn("flex flex-col gap-2 rounded-2xl bg-white p-2.5 ring-1 transition-colors duration-700", quadro === 3 ? "ring-azul/60" : "ring-[#ece6dc]")}>
                    <span className="w-fit rounded-full bg-azul-suave px-2 py-0.5 text-[11px] font-bold text-azul">{s}</span>
                    {quadro === 3 && cartao(conversas[i])}
                  </div>
                ))}
              </motion.div>
            </>
          )}
        </div>
      </LayoutGroup>
    </MolduraDemo>
  );
}

/* ANIM-02B · Cada atendente vê só os seus */
export function Demo02B({ compacta }: PropsDemo) {
  const { quadro, reiniciar } = useQuadros([3000, 3200, 3400, 3600]);
  const narracao = [
    "A Maria pediu um orçamento e a conversa foi para a Ana.",
    "O Seu João foi para o Bruno. Cada atendente tem a sua caixa.",
    "A Ana só enxerga as conversas dela. A conversa do Bruno fica protegida.",
    "O gestor enxerga todas as caixas ao mesmo tempo.",
  ][quadro];
  const caixa = (titulo: string, conteudo: React.ReactNode, destaque?: boolean) => (
    <motion.div layout transition={SUAVE} className={cn("flex flex-1 flex-col gap-2 rounded-2xl bg-white p-2.5 ring-1 transition-colors duration-700", destaque ? "ring-azul" : "ring-[#ece6dc]")}>
      <span className="text-[11px] font-bold text-texto-suave">{titulo}</span>
      {conteudo}
    </motion.div>
  );
  return (
    <MolduraDemo titulo="Como funciona: cada um vê os seus" legenda={["Maria vai para a Ana", "João vai para o Bruno", "Cada um vê só os seus", "O gestor vê tudo"]} quadro={quadro} reiniciar={reiniciar} compacta={compacta} altura={ALTURA}>
      <div className="flex h-full flex-col gap-2 p-4">
        <Narracao texto={narracao} />
        <div className="flex flex-1 gap-2">
          {caixa(
            "Caixa da Ana",
            <>
              <AnimatePresence>{quadro >= 0 && <motion.div key="m" initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} transition={SUAVE}><CartaoConversa quem="maria" texto="Orçamento" /></motion.div>}</AnimatePresence>
              {quadro === 2 && (
                <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={SUAVE} className="flex flex-1 flex-col items-center justify-center gap-1 rounded-xl bg-[#f6f3ee] text-texto-fraco">
                  <Icone nome="RiLockLine" size={20} />
                  <span className="text-[10.5px]">Do Bruno</span>
                </motion.div>
              )}
            </>,
          )}
          {caixa(
            "Caixa do Bruno",
            <>
              {quadro >= 1 && <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} transition={SUAVE}><CartaoConversa quem="joao" texto="Pedido com defeito" /></motion.div>}
              {quadro === 2 && (
                <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={SUAVE} className="flex flex-1 flex-col items-center justify-center gap-1 rounded-xl bg-[#f6f3ee] text-texto-fraco">
                  <Icone nome="RiLockLine" size={20} />
                  <span className="text-[10.5px]">Da Ana</span>
                </motion.div>
              )}
            </>,
          )}
        </div>
        <div className="relative h-[34px] shrink-0">
          <Conexao de={0.25} para={0.25} ativa={quadro === 3} altura={34} className="absolute inset-0" />
          <Conexao de={0.75} para={0.75} ativa={quadro === 3} altura={34} className="absolute inset-0" />
        </div>
        <AnimatePresence>
          {quadro === 3 && (
            <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={SUAVE} className="flex items-center gap-2 rounded-2xl bg-white p-2.5 ring-1 ring-azul">
              <span className="text-[11px] font-bold text-azul">Visão do gestor</span>
              <CartaoConversa quem="maria" texto="com a Ana" className="flex-1" />
              <CartaoConversa quem="joao" texto="com o Bruno" className="flex-1" />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </MolduraDemo>
  );
}

/* ANIM-06A · A assistente distribui sozinha (por vez) */
export function Demo06A({ compacta }: PropsDemo) {
  const { quadro, reiniciar } = useQuadros([3000, 3200, 3400, 3200, 3200, 3600]);
  const narracao = [
    "Os atendentes entram numa roda. A Ana é a primeira da vez.",
    "A Maria manda mensagem. A assistente atende primeiro e entende o que ela precisa.",
    "Na hora de falar com uma pessoa, a conversa vai para quem está na vez: a Ana.",
    "Depois de receber, a Ana vai para o fim da roda. Agora a vez é do Bruno.",
    "O Seu João chega e passa pelo mesmo caminho: primeiro a assistente.",
    "Ele vai para o Bruno, que era o da vez. Todo mundo recebe no seu turno, sem sobrecarga.",
  ][quadro];
  const vez = [0, 0, 0, 1, 1, 2][quadro];
  const lane = quadro === 1 ? { quem: "maria" as const } : quadro === 4 ? { quem: "joao" as const } : null;
  const maria = quadro >= 2 ? "maria" : null;
  const joao = quadro >= 5 ? "joao" : null;
  return (
    <MolduraDemo titulo="Como funciona: a assistente distribui" legenda={["A roda de atendentes", "Cliente chega", "Vai para quem está na vez", "A vez passa adiante", "Outro cliente chega", "Segue a roda"]} quadro={quadro} reiniciar={reiniciar} compacta={compacta} altura={ALTURA}>
      <CenaDistribuicao
        prefixo="c06a"
        narracao={narracao}
        vez={vez}
        lane={lane}
        setaCliente={quadro === 1 || quadro === 4}
        alvo={quadro === 2 ? 0 : quadro === 5 ? 1 : null}
        slots={[maria, joao, null]}
      />
    </MolduraDemo>
  );
}

/* ANIM-06B · O cliente escolhe */
export function Demo06B({ compacta }: PropsDemo) {
  const { quadro, reiniciar } = useQuadros([3200, 3400, 3600, 3600]);
  const narracao = [
    "A assistente mostra a lista de atendentes, direto no WhatsApp do cliente.",
    "A Maria olha a lista e toca em quem ela quer: a Carla.",
    "A conversa segue direto para a Carla, sem passar pela roda.",
    "Aqui ninguém decide por ela: a escolha é sempre do cliente.",
  ][quadro];
  const escolhida = quadro >= 1;
  return (
    <MolduraDemo titulo="Como funciona: o cliente escolhe" legenda={["Ela mostra a lista", "Maria toca em Carla", "A conversa vai à Carla", "A escolha é dela"]} quadro={quadro} reiniciar={reiniciar} compacta={compacta} altura={ALTURA}>
      <LayoutGroup id="c06b">
        <div className="flex h-full flex-col gap-2 p-4">
          <Narracao texto={narracao} />
          <div className="flex flex-1 items-center justify-center gap-1">
            <div className="relative flex h-[230px] w-[158px] shrink-0 flex-col gap-1.5 rounded-[26px] border-[5px] border-azul-profundo bg-[#efe7dd] p-2 pt-5">
              <span className="absolute left-1/2 top-1.5 h-1 w-10 -translate-x-1/2 rounded-full bg-azul-profundo/70" />
              <Bolha lado="ia" className="max-w-full text-[11px]">Com quem você quer falar?</Bolha>
              {NOMES.map((n) => {
                const alvo = n === "carla";
                return (
                  <motion.div
                    key={n}
                    animate={escolhida && alvo ? { backgroundColor: "#6e56f8", color: "#ffffff", scale: [1, 0.94, 1] } : { backgroundColor: "#ffffff", color: "#6e56f8", scale: 1 }}
                    transition={{ duration: 0.7, ease: "easeInOut" }}
                    className="rounded-lg px-2 py-1.5 text-center text-[11px] font-semibold"
                  >
                    {PRIMEIRA[n]}
                  </motion.div>
                );
              })}
              <AnimatePresence>
                {quadro >= 1 && (
                  <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="mt-auto self-end rounded-2xl rounded-br-md bg-[#d9fdd3] px-2.5 py-1 text-[11px]">
                    Carla
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
            <div className="flex w-[172px] shrink-0 flex-col gap-2.5">
              {NOMES.map((n) => {
                const alvo = n === "carla";
                return (
                  <div key={n} className="flex items-center">
                    <SetaH ativa={quadro >= 2 && alvo} largura={44} />
                    <div className={cn("flex min-h-14 flex-1 items-center gap-2 rounded-2xl bg-white p-2 ring-1 transition-colors duration-700", quadro >= 2 && alvo ? "ring-azul" : "ring-[#ece6dc]")}>
                      <Pessoa quem={n} tamanho={28} className="w-12" />
                      {quadro >= 2 && alvo && <CartaoConversa quem="maria" layoutId="c06b-maria" className="min-w-0 flex-1" />}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </LayoutGroup>
    </MolduraDemo>
  );
}
const PRIMEIRA = { ana: "Ana", bruno: "Bruno", carla: "Carla" } as const;

/* ANIM-06C · Fila × Equilíbrio */
export function Demo06C({ modo, compacta }: PropsDemo & { modo: "fila" | "equilibrio" }) {
  const { quadro, reiniciar } = useQuadros([3200, 3000, 3400, 3600], modo);
  const fila = modo === "fila";
  const alvo = 1;
  const base = fila ? [12, 40, 3] : [5, 2, 4];
  const recebeu = quadro === 3;
  const valores = base.map((v, i) => (i === alvo && recebeu ? (fila ? 0 : v + 1) : v));
  const narracao = fila
    ? [
        "Cada atendente tem um relógio: há quanto tempo está sem receber uma conversa.",
        "Chega uma conversa nova. A assistente olha os relógios.",
        "Ela vai para quem espera há mais tempo: o Bruno, há 40 minutos.",
        "Depois de receber, o relógio do Bruno zera e ele vai para o fim da fila.",
      ][quadro]
    : [
        "Cada atendente tem uma pilha: quantas conversas está atendendo agora.",
        "Chega uma conversa nova. A assistente compara as pilhas.",
        "Ela vai para quem está mais livre: o Bruno, com só 2 conversas.",
        "A pilha do Bruno cresce, e as três ficam parecidas. Ninguém se sobrecarrega.",
      ][quadro];
  return (
    <MolduraDemo
      titulo={fila ? "Fila: quem está há mais tempo sem receber" : "Equilíbrio: quem tem menos conversas"}
      legenda={fila ? ["Cada um tem seu relógio", "Chega uma conversa", "Vai para quem espera mais", "O relógio dele zera"] : ["Cada um tem sua pilha", "Chega uma conversa", "Vai para quem tem menos", "A pilha dele cresce"]}
      quadro={quadro}
      reiniciar={reiniciar}
      compacta={compacta}
      altura={ALTURA}
    >
      <LayoutGroup id={`c06c-${modo}`}>
        <div className="flex h-full flex-col gap-2 p-4">
          <Narracao texto={narracao} />
          <Faixa seta={quadro === 1} esquerda={quadro === 1 ? <CartaoConversa quem="maria" layoutId={`c06c-${modo}-maria`} texto="Nova conversa" className="shrink" /> : null} />
          <Conexao para={centro(alvo)} ativa={quadro === 2} altura={34} />
          <div className="grid flex-1 grid-cols-3 gap-2">
            {NOMES.map((n, i) => {
              const destaque = i === alvo && quadro >= 2;
              return (
                <div key={n} className="flex flex-col items-center gap-1">
                  <div className="flex h-14 flex-col-reverse items-center justify-start gap-0.5">
                    {fila ? (
                      <div className="relative size-12">
                        <svg viewBox="0 0 36 36" className="size-12 -rotate-90">
                          <circle cx="18" cy="18" r="15" fill="none" stroke="#ece6dc" strokeWidth="4" />
                          <motion.circle cx="18" cy="18" r="15" fill="none" stroke={destaque ? "#6e56f8" : "#b9ae9e"} strokeWidth="4" strokeLinecap="round" initial={false} animate={{ pathLength: Math.max(valores[i], 0.6) / 45 }} transition={{ duration: 1.4, ease: "easeInOut" }} />
                        </svg>
                        <span className="absolute inset-0 flex items-center justify-center text-[11px] font-bold tabular-nums text-texto-suave">{valores[i]}m</span>
                      </div>
                    ) : (
                      Array.from({ length: valores[i] }).map((_, j) => (
                        <motion.span key={j} initial={{ scaleX: 0, opacity: 0 }} animate={{ scaleX: 1, opacity: 1 }} transition={{ duration: 0.6, ease: EASE }} className={cn("h-2 w-10 rounded-sm", i === alvo && j === valores[i] - 1 && recebeu ? "bg-roxo" : "bg-[#d9d0c2]")} />
                      ))
                    )}
                  </div>
                  <Pessoa quem={n} tamanho={40} rotulo={fila ? (i === alvo && recebeu ? "acabou de receber" : `há ${valores[i]} min sem receber`) : `${valores[i]} conversas`} />
                  <Vaga className="h-11">{destaque && <CartaoConversa quem="maria" layoutId={`c06c-${modo}-maria`} className="w-full" />}</Vaga>
                </div>
              );
            })}
          </div>
        </div>
      </LayoutGroup>
    </MolduraDemo>
  );
}

/* ANIM-06D · Volta para o mesmo atendente */
export function Demo06D({ r, compacta }: PropsDemo) {
  const ligado = r["FS-06.03"] !== false;
  const { quadro, reiniciar } = useQuadros(ligado ? [3200, 3600, 3200, 3800] : [3200, 3600], ligado);
  const selo = ligado ? <span className="shrink-0 rounded-full bg-roxo-suave px-2 py-0.5 text-[10px] font-bold text-roxo">Já foi da Ana</span> : null;
  const narracao = ligado
    ? [
        "O Seu João já foi atendido pela Ana outras vezes.",
        "Ele chama de novo. A conversa fura a roda e volta para a Ana, que já conhece o caso.",
        "E se a Ana estiver ausente? Ele chama de novo.",
        "Sem ela, a assistente segue a roda normal. Hoje a vez é do Bruno.",
      ][quadro]
    : ["Com isso desligado, toda conversa segue só a roda de atendentes.", "O Seu João vai para quem está na vez, o Bruno, mesmo já tendo falado com a Ana."][quadro];
  const lane = ligado ? (quadro === 0 || quadro === 2 ? { quem: "joao" as const, selo } : null) : quadro === 0 ? { quem: "joao" as const, selo } : null;
  const alvo = ligado ? (quadro === 1 ? 0 : quadro === 3 ? 1 : null) : quadro === 1 ? 1 : null;
  const slots: (Quem | null)[] = [null, null, null];
  if (alvo !== null) slots[alvo] = "joao";
  return (
    <MolduraDemo
      titulo="Como funciona: cliente conhecido"
      legenda={ligado ? ["Já foi da Ana", "Volta para a Ana", "Ana está ausente", "Segue a roda"] : ["Só a roda", "Vai para o Bruno"]}
      quadro={quadro}
      reiniciar={reiniciar}
      compacta={compacta}
      altura={ALTURA}
    >
      <CenaDistribuicao prefixo="c06d" narracao={narracao} vez={1} ausente={ligado && quadro >= 2 ? 0 : undefined} lane={quadro >= 0 && lane ? lane : null} setaCliente={ligado ? quadro === 1 || quadro === 3 : quadro === 1} alvo={alvo} slots={slots} />
    </MolduraDemo>
  );
}

/* ANIM-06E · Triagem por setor */
export function Demo06E({ r, compacta }: PropsDemo) {
  const setores = nomesDosSetores(r);
  const { quadro, reiniciar } = useQuadros([3000, 3400, 3400, 3000, 3400, 3600]);
  const narracao = [
    "Chega uma mensagem de cliente: ela pergunta da geladeira.",
    "A assistente lê e entende o assunto: a geladeira parou, é caso de suporte.",
    "Com o assunto claro, a conversa vai direto para o setor certo: Suporte.",
    "E se o cliente só disser “oi”? Aí não dá para saber o assunto.",
    "Nesse caso, a assistente pergunta o que ele precisa, com botões fáceis de tocar.",
    `O cliente toca em ${setores[0]} e a conversa segue para esse setor.`,
  ][quadro];
  const brilha = (t: string) => (
    <motion.span className="rounded px-0.5" animate={quadro === 1 ? { backgroundColor: "rgba(110,86,248,.25)", color: "#3b2a9e" } : { backgroundColor: "rgba(110,86,248,0)" }} transition={{ duration: 0.8 }}>
      {t}
    </motion.span>
  );
  const alvo = quadro === 2 ? 1 : quadro === 5 ? 0 : null;
  const ambigua = quadro >= 3;
  return (
    <MolduraDemo
      titulo="Como funciona: triagem por setor"
      legenda={["Mensagem chega", "Ela entende o assunto", "Vai para o Suporte", "Mensagem sem assunto", "Ela pergunta com botões", "Cliente escolhe"]}
      quadro={quadro}
      reiniciar={reiniciar}
      compacta={compacta}
      altura={ALTURA}
    >
      <LayoutGroup id="c06e">
        <div className="flex h-full flex-col gap-2 p-4">
          <Narracao texto={narracao} />
          <Faixa
            alturaMin={104}
            seta={quadro === 0 || quadro === 1 || quadro === 3}
            esquerda={
              <div className="flex min-w-0 flex-1 flex-col items-end gap-1">
                <AnimatePresence mode="popLayout">
                  {!ambigua && quadro < 2 && (
                    <motion.div key="geladeira" layoutId="c06e-msg" exit={{ opacity: 0 }} className="w-fit max-w-full rounded-2xl rounded-br-md bg-white px-2.5 py-1.5 text-[11.5px] shadow-cartao">
                      Minha geladeira {brilha("parou de gelar")}. Está na {brilha("garantia")}?
                    </motion.div>
                  )}
                  {ambigua && quadro <= 5 && <Bolha key="oi" lado="cliente" className="text-[11px]">oi, tudo bem?</Bolha>}
                </AnimatePresence>
                {quadro >= 4 && (
                  <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={SUAVE} className="flex flex-col items-end gap-1">
                    <Bolha lado="ia" className="text-[11px]">Como posso ajudar?</Bolha>
                    <div className="flex flex-wrap justify-end gap-1">
                      {setores.map((s, i) => (
                        <motion.span key={s} animate={quadro === 5 && i === 0 ? { backgroundColor: "#6e56f8", color: "#fff", scale: [1, 0.92, 1] } : { backgroundColor: "#fff", color: "#6e56f8", scale: 1 }} transition={{ duration: 0.7 }} className="rounded-full px-2 py-0.5 text-[10.5px] font-semibold ring-1 ring-roxo-borda">
                          {s}
                        </motion.span>
                      ))}
                    </div>
                  </motion.div>
                )}
                {quadro === 1 && (
                  <motion.span initial={{ opacity: 0, scale: 0.7 }} animate={{ opacity: 1, scale: 1 }} className="rounded-full bg-roxo px-2 py-0.5 text-[10px] font-bold text-white">
                    assunto: suporte
                  </motion.span>
                )}
              </div>
            }
          />
          <Conexao para={centro(alvo ?? 1, setores.length)} ativa={alvo !== null} altura={34} />
          <div className="grid flex-1 gap-2" style={{ gridTemplateColumns: `repeat(${setores.length}, minmax(0,1fr))` }}>
            {setores.map((s, i) => (
              <div key={s} className={cn("flex flex-col gap-2 rounded-2xl bg-white p-2 ring-1 transition-colors duration-700", alvo === i ? "ring-roxo" : "ring-[#ece6dc]")}>
                <span className="w-fit rounded-full bg-azul-suave px-2 py-0.5 text-[11px] font-bold text-azul">{s}</span>
                {alvo === i && (
                  <motion.div layoutId="c06e-msg" transition={{ duration: 0.8, ease: EASE }} className="rounded-xl bg-roxo-suave px-2 py-1.5 text-[11px] text-[#2b2266]">
                    {quadro === 2 ? "geladeira parou de gelar…" : "oi, tudo bem?"}
                  </motion.div>
                )}
              </div>
            ))}
          </div>
        </div>
      </LayoutGroup>
    </MolduraDemo>
  );
}
export { Icone };
