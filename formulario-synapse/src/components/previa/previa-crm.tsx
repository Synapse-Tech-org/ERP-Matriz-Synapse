"use client";

import { AnimatePresence, LayoutGroup, motion } from "framer-motion";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { FocoPrevia, Respostas } from "@/dados/tipos";
import type { Etapa, Gestao, Horario, ItemFaq, Setor } from "@/dados/padroes";
import { ehClinica, nomeAssistente, nomeEmpresa, ramoDe, saudacao } from "@/dados/ramos";
import { mensagemSistema, preencherEtiquetas } from "@/dados/textos";
import { cn } from "@/lib/utils";
import { Icone } from "@/components/ui/icone";
import { Avatar } from "@/components/ui/avatar";
import { Digitando } from "./digitando";
import { temaDe, type TemaCRM } from "./tema";
import { useFormulario } from "@/store/formulario";

/**
 * Prévia viva (01, §4): mini-CRM desenhado, fiel ao CRM Synapse, que reage às respostas.
 * Desenhado num quadro fixo de 980×640 e escalado para caber na coluna.
 */
const L = 980;
const A = 640;

type Vista = "atendimentos" | "funil" | "painel" | "equipe" | "agenda";
const vistaDoFoco = (f: FocoPrevia): Vista =>
  f === "funil" ? "funil" : f === "painel" ? "painel" : f === "equipe" ? "equipe" : f === "agenda" ? "agenda" : "atendimentos";

export function PreviaCRM({
  r,
  foco = "geral",
  codigo,
  moldura = true,
  pulso,
}: {
  r: Respostas;
  foco?: FocoPrevia;
  codigo?: string;
  moldura?: boolean;
  /** Área que "encaixa" (UI-04). */
  pulso?: FocoPrevia;
}) {
  const caixa = useRef<HTMLDivElement>(null);
  const [escala, setEscala] = useState(0.6);
  useLayoutEffect(() => {
    const el = caixa.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setEscala(Math.min(el.clientWidth / L, 1.2)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const tema = temaDe(r);
  const vista = vistaDoFoco(foco);

  const quadro = (
    <div ref={caixa} className="relative w-full" style={{ height: A * escala }}>
      <div
        className="absolute left-0 top-0 flex origin-top-left overflow-hidden bg-[#F4F7FB] text-[#0F2438]"
        style={{ width: L, height: A, transform: `scale(${escala})`, fontFamily: "var(--font-sans)", ["--tema" as string]: tema.cor, transition: "--tema .4s" }}
      >
        <Sidebar r={r} tema={tema} vista={vista} destaque={foco === "sidebar" || foco === "tema" || pulso === "sidebar"} />
        <div className="relative min-w-0 flex-1">
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.div
              key={vista}
              initial={{ opacity: 0, scale: 0.985 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 1.01 }}
              transition={{ duration: 0.3, ease: [0.2, 0.8, 0.2, 1] }}
              className="absolute inset-0"
            >
              {vista === "atendimentos" && <Atendimentos r={r} tema={tema} foco={foco} codigo={codigo} />}
              {vista === "funil" && <Funil r={r} tema={tema} />}
              {vista === "painel" && <Painel r={r} tema={tema} />}
              {vista === "equipe" && <Equipe r={r} tema={tema} />}
              {vista === "agenda" && <Agenda r={r} tema={tema} />}
            </motion.div>
          </AnimatePresence>
        </div>
        {pulso && (
          <motion.div
            key={pulso}
            className="pointer-events-none absolute inset-0 rounded-sm"
            initial={{ boxShadow: `inset 0 0 0 0px ${tema.cor}00` }}
            animate={{ boxShadow: [`inset 0 0 0 0px ${tema.cor}00`, `inset 0 0 0 6px ${tema.cor}55`, `inset 0 0 0 0px ${tema.cor}00`] }}
            transition={{ duration: 1.2 }}
          />
        )}
      </div>
    </div>
  );

  if (!moldura) return quadro;
  return (
    <div className="overflow-hidden rounded-[22px] bg-white shadow-elevado ring-1 ring-[#e3ddd2]">
      <div className="flex items-center gap-2 border-b border-[#eee9e1] bg-[#fbfaf7] px-4 py-2.5">
        <span className="size-2.5 rounded-full bg-[#ee6a5f]" />
        <span className="size-2.5 rounded-full bg-[#f5bd4f]" />
        <span className="size-2.5 rounded-full bg-[#61c454]" />
        <span className="mx-auto flex min-w-0 items-center gap-1.5 truncate rounded-lg bg-white px-3 py-1 text-[11.5px] text-texto-fraco ring-1 ring-[#eee9e1]">
          <Icone nome="RiLockLine" size={11} />
          crm.{nomeEmpresa(r).toLowerCase().normalize("NFD").replace(/[^a-z0-9]/g, "") || "suaempresa"}.com.br
        </span>
        <span className="w-[42px]" />
      </div>
      {quadro}
    </div>
  );
}

/* ───────────────────────── Sidebar */
function Sidebar({ r, tema, vista, destaque }: { r: Respostas; tema: TemaCRM; vista: Vista; destaque: boolean }) {
  const clinica = ehClinica(r);
  const empresa = nomeEmpresa(r);
  const temLogo = ((r["FS-00.02.logo"] as { arquivos: string[] } | undefined)?.arquivos.length ?? 0) > 0;
  const itens: [string, string, Vista | null][] = [
    ["RiDashboardLine", "Painel", "painel"],
    ["RiChat3Line", "Atendimentos", "atendimentos"],
    ["RiKanbanView", "Funil", "funil"],
    ...(clinica ? ([["RiCalendarCheckLine", "Agenda", "agenda"]] as [string, string, Vista][]) : []),
    ["RiContactsBook2Line", clinica ? "Pacientes" : "Contatos", null],
    ["RiTeamLine", "Equipe", "equipe"],
    ["RiRobot2Line", "Automação", null],
    ["RiBarChart2Line", "Relatórios", null],
  ];
  return (
    <motion.aside
      className="relative z-10 flex w-[208px] shrink-0 flex-col gap-1 px-3 py-4"
      animate={{ backgroundColor: tema.sidebarFundo }}
      transition={{ duration: 0.4 }}
      style={{ borderRight: tema.sidebarEscura ? "none" : "1px solid #E7EDF4" }}
    >
      <div className={cn("mb-4 flex items-center gap-2.5 rounded-xl px-2 py-1.5 transition-shadow duration-500", destaque && "shadow-[0_0_0_3px_var(--tema)]")}>
        <motion.span
          key={empresa.charAt(0) + temLogo}
          initial={{ scale: 0.5, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          className="flex size-9 shrink-0 items-center justify-center rounded-xl text-[15px] font-bold text-white"
          style={{ background: temLogo ? `conic-gradient(from 210deg, ${tema.cor}, #ffffff55, ${tema.cor})` : tema.cor }}
        >
          {empresa.charAt(0).toUpperCase()}
        </motion.span>
        <div className="min-w-0">
          <motion.p key={empresa} initial={{ y: 6, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="truncate text-[14px] font-bold" style={{ color: tema.sidebarTexto }}>
            {empresa}
          </motion.p>
          <p className="text-[9.5px] font-semibold tracking-wide" style={{ color: tema.sidebarTextoFraco }}>
            CRM · ATENDIMENTO
          </p>
        </div>
      </div>
      {itens.map(([ic, nome, v]) => {
        const ativo = v === vista;
        return (
          <div
            key={nome}
            className="relative flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium"
            style={{ color: ativo ? (tema.sidebarEscura ? "#fff" : tema.cor) : tema.sidebarTextoFraco }}
          >
            {ativo && (
              <motion.span
                layoutId="sidebar-ativo"
                className="absolute inset-0 rounded-lg"
                style={{ background: tema.sidebarEscura ? "rgba(255,255,255,.1)" : tema.corSuave, borderLeft: `3px solid ${tema.cor}` }}
                transition={{ type: "spring", stiffness: 400, damping: 35 }}
              />
            )}
            <Icone nome={ic} size={16} className="relative" />
            <span className="relative">{nome}</span>
          </div>
        );
      })}
      <div className="mt-auto flex items-center gap-2 rounded-xl px-2 py-2" style={{ background: tema.sidebarEscura ? "rgba(255,255,255,.06)" : "#F4F7FB" }}>
        <Avatar nome={((r["FS-02.05"] as Gestao | undefined)?.gestor.nome || (r["FS-00.03.nome"] as string) || "Gestor")} cor={tema.cor} tamanho={26} className="ring-0" />
        <div className="min-w-0 text-[11px]" style={{ color: tema.sidebarTexto }}>
          <p className="truncate font-semibold">{((r["FS-02.05"] as Gestao | undefined)?.gestor.nome || (r["FS-00.03.nome"] as string) || "Você").split(" ")[0]}</p>
          <p style={{ color: tema.sidebarTextoFraco }}>Gestor(a) · online</p>
        </div>
      </div>
    </motion.aside>
  );
}

/* ───────────────────────── Atendimentos: lista + chat + ficha */
const CLIENTES = [
  { nome: "Maria", cor: "#c2876b" },
  { nome: "Seu João", cor: "#7d8b6a" },
  { nome: "Lúcia", cor: "#b5838d" },
  { nome: "Rafael", cor: "#6d8ec9" },
  { nome: "Pedro", cor: "#d4a03b" },
];

export function abertoAgora(r: Respostas, agora = new Date()) {
  const h = r["FS-03.01"] as Horario | undefined;
  if (!h) return true;
  const d = h.dias[(agora.getDay() + 6) % 7];
  if (!d?.aberto) return false;
  const m = agora.getHours() * 60 + agora.getMinutes();
  const toM = (x: string) => Number(x.slice(0, 2)) * 60 + Number(x.slice(3));
  return m >= toM(d.inicio) && m < toM(d.fim);
}

function Atendimentos({ r, tema, foco, codigo }: { r: Respostas; tema: TemaCRM; foco: FocoPrevia; codigo?: string }) {
  const ramo = ramoDe(r);
  // setores só aparecem depois que o cliente chegou na pergunta (a prévia não mostra o que ele não escolheu)
  const viuSetores = useFormulario((s) => s.visitados.includes("q:FS-02.02"));
  const setores = viuSetores && r["FS-02.02"] === "sim" ? ((r["FS-02.03"] as Setor[]) ?? []).filter((s) => s.ativo) : [];
  const bolhas = ((r["FS-04.03"] as string[]) ?? []).filter((b) => b.trim());
  const exemplos = bolhas.length ? bolhas : [ramo.primeiraMensagem, ...ramo.outrasMensagens];
  const [agora, setAgora] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setAgora(new Date()), 30000);
    return () => clearInterval(id);
  }, []);
  const aberto = abertoAgora(r, agora);
  const mostrarFicha = foco === "ficha";

  return (
    <div className="flex h-full">
      {/* lista de conversas */}
      <div className="flex w-[262px] shrink-0 flex-col border-r border-[#E7EDF4] bg-white">
        <div className="px-4 pb-2 pt-4">
          <p className="text-[15px] font-bold">Atendimentos</p>
          <div className="mt-2 flex h-8 items-center gap-2 rounded-lg bg-[#F4F7FB] px-2.5 text-[11.5px] text-[#8A9BAD]">
            <Icone nome="RiSearchLine" size={13} /> Buscar conversa
          </div>
        </div>
        <LayoutGroup>
          <div className="flex min-h-7 flex-wrap gap-1.5 px-4 pb-2">
            <span className="rounded-full px-2.5 py-1 text-[10.5px] font-semibold text-white" style={{ background: tema.cor }}>Todas</span>
            <AnimatePresence>
              {setores.slice(0, 4).map((s, i) => (
                <motion.span
                  key={s.nome}
                  layout
                  initial={{ scale: 0, y: -10 }}
                  animate={{ scale: 1, y: 0 }}
                  exit={{ scale: 0, opacity: 0 }}
                  transition={{ type: "spring", stiffness: 500, damping: 20, delay: i * 0.05 }}
                  className="rounded-full bg-[#EEF3F8] px-2.5 py-1 text-[10.5px] font-semibold text-[#33475B]"
                >
                  {s.nome.split(" /")[0]}
                </motion.span>
              ))}
            </AnimatePresence>
            {setores.length > 4 && <span className="py-1 text-[10.5px] text-[#8A9BAD]">+{setores.length - 4}</span>}
          </div>
        </LayoutGroup>
        <div className="flex-1 overflow-hidden">
          {CLIENTES.map((c, i) => (
            <motion.div
              key={c.nome}
              layout
              className={cn("flex items-center gap-2.5 border-l-[3px] px-3.5 py-2.5", i === 0 ? "bg-[#F4F7FB]" : "border-transparent")}
              style={{ borderLeftColor: i === 0 ? tema.cor : "transparent" }}
            >
              <Avatar nome={c.nome} cor={c.cor} tamanho={32} className="ring-0" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-[12.5px] font-semibold">{c.nome} <span className="font-normal text-[#8A9BAD]">· exemplo</span></span>
                  <span className="text-[10px] text-[#8A9BAD]">{`${9 + i}:${(i * 13 + 5) % 60}`.replace(/:(\d)$/, ":0$1")}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <p className="min-w-0 flex-1 truncate text-[11.5px] text-[#5A6B7B]">{exemplos[i % exemplos.length]}</p>
                  {setores.length > 0 && (
                    <span className="shrink-0 rounded px-1 py-px text-[9px] font-semibold" style={{ background: tema.corSuave, color: tema.cor }}>
                      {setores[i % setores.length].nome.split(" /")[0]}
                    </span>
                  )}
                  {i === 1 && <span className="flex size-4 items-center justify-center rounded-full text-[9px] font-bold text-white" style={{ background: tema.cor }}>2</span>}
                </div>
              </div>
            </motion.div>
          ))}
        </div>
      </div>

      {/* chat */}
      <Chat r={r} tema={tema} aberto={aberto} codigo={codigo} primeira={exemplos[0]} />

      {/* ficha */}
      <AnimatePresence>
        {mostrarFicha && (
          <motion.div
            initial={{ width: 0, opacity: 0 }}
            animate={{ width: 230, opacity: 1 }}
            exit={{ width: 0, opacity: 0 }}
            transition={{ duration: 0.35, ease: [0.2, 0.8, 0.2, 1] }}
            className="shrink-0 overflow-hidden border-l border-[#E7EDF4] bg-white"
          >
            <Ficha r={r} tema={tema} />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function Chat({ r, tema, aberto, codigo, primeira }: { r: Respostas; tema: TemaCRM; aberto: boolean; codigo?: string; primeira: string }) {
  const nome = nomeAssistente(r);
  const periodo = new Date().getHours() < 12 ? "manha" : new Date().getHours() < 18 ? "tarde" : "noite";
  const faq = ((r["FS-05.07"] as ItemFaq[]) ?? []).filter((f) => f.pergunta.trim() && f.resposta.trim());
  const ultimaFaq = faq[faq.length - 1];
  const cap = codigo?.slice(3, 5);
  const msgSistema =
    codigo === "FS-06.08" || codigo === "FS-06.01" || codigo === "FS-06.02"
      ? preencherEtiquetas(mensagemSistema("TRANSFERENCIA_PARA_ATENDENTE", r), r)
      : codigo === "FS-06.07" || codigo?.startsWith("FS-03")
        ? preencherEtiquetas((r["FS-06.07.aviso"] as string)?.trim() || mensagemSistema("FORA_DO_EXPEDIENTE", r), r)
        : null;
  const followup = cap === "08" && r["FS-08.01"] !== false;
  const corIA = "#6D4FD6";

  return (
    <div className="flex min-w-0 flex-1 flex-col bg-[#F4F7FB]">
      <div className="flex items-center gap-3 border-b border-[#E7EDF4] bg-white px-4 py-2.5">
        <Avatar nome="Maria" cor="#c2876b" tamanho={34} className="ring-0" />
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-bold">Maria · Cliente exemplo</p>
          <p className="flex items-center gap-1 text-[11px]" style={{ color: corIA }}>
            <Icone nome="RiSparkling2Fill" size={11} /> Em atendimento com {nome === "Assistente virtual" ? "a assistente" : nome}
          </p>
        </div>
        <motion.span
          key={String(aberto)}
          initial={{ scale: 0.8, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          className={cn("flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10.5px] font-semibold", aberto ? "bg-[#E4F4EC] text-[#17835A]" : "bg-[#FDF3DC] text-[#B07A15]")}
        >
          <span className={cn("size-1.5 rounded-full", aberto ? "bg-[#17835A]" : "bg-[#E0A61C]")} />
          {aberto ? "Aberto agora" : "Fechado agora"}
        </motion.span>
      </div>
      <div className="flex flex-1 flex-col justify-end gap-2 overflow-hidden px-5 py-4">
        <Mensagem lado="cliente" hora="09:41">{primeira}</Mensagem>
        <Mensagem lado="ia" nome={nome} hora="09:41">
          <Digitando texto={saudacao(r, periodo)} />
        </Mensagem>
        <AnimatePresence>
          {ultimaFaq && (
            <motion.div key={ultimaFaq.pergunta} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="flex flex-col gap-2">
              <Mensagem lado="cliente" hora="09:42">{ultimaFaq.pergunta}</Mensagem>
              <Mensagem lado="ia" nome={nome} hora="09:42">{ultimaFaq.resposta}</Mensagem>
            </motion.div>
          )}
          {msgSistema && (
            <motion.div key={msgSistema} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
              <Mensagem lado="ia" nome={nome} hora="09:43">{msgSistema}</Mensagem>
            </motion.div>
          )}
          {followup && (
            <motion.div key="fu" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="flex flex-col gap-2">
              <div className="mx-auto rounded-full bg-white px-3 py-1 text-[10px] font-semibold text-[#8A9BAD] ring-1 ring-[#E7EDF4]">Maria parou de responder · Em follow-up</div>
              <Mensagem lado="ia" nome={nome} hora="09:58">Oi, Maria! Ficou alguma dúvida? Estou por aqui. 😊</Mensagem>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      <div className="flex items-center gap-2 border-t border-[#E7EDF4] bg-white px-4 py-2.5">
        <Icone nome="RiFlashlightLine" size={15} className="text-[#8A9BAD]" />
        <div className="h-8 flex-1 rounded-lg bg-[#F4F7FB] px-3 text-[11.5px] leading-8 text-[#8A9BAD]">Escreva uma mensagem…</div>
        <span className="flex size-8 items-center justify-center rounded-lg text-white" style={{ background: tema.cor }}>
          <Icone nome="RiSendPlane2Fill" size={14} />
        </span>
      </div>
    </div>
  );
}

function Mensagem({ lado, children, nome, hora }: { lado: "cliente" | "ia"; children: React.ReactNode; nome?: string; hora: string }) {
  const ia = lado === "ia";
  return (
    <motion.div layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className={cn("flex max-w-[78%] items-end gap-1.5", ia && "self-end flex-row-reverse")}>
      {ia && <Avatar nome={nome ?? "A"} ia tamanho={22} className="ring-0" />}
      <div className={cn("rounded-2xl px-3 py-2 text-[12.5px] leading-snug shadow-[0_1px_1px_rgb(15_36_56/0.06)]", ia ? "rounded-br-md bg-[#EFEBFF] text-[#2b2266]" : "rounded-bl-md bg-white")}>
        {ia && <span className="mb-0.5 flex items-center gap-1 text-[10px] font-semibold text-[#6D4FD6]"><Icone nome="RiSparkling2Fill" size={10} /> {nome}</span>}
        {children}
        <span className="ml-2 inline-block translate-y-0.5 text-[9.5px] text-[#8A9BAD]">{hora}</span>
      </div>
    </motion.div>
  );
}

function Ficha({ r, tema }: { r: Respostas; tema: TemaCRM }) {
  const campos = (r["FS-04.04"] as string[]) ?? [];
  const auto = r["FS-05.08"] !== false;
  const valores: Record<string, string> = {
    Nome: "Maria Souza",
    CPF: "000.000.000-00",
    CNPJ: "00.000.000/0001-00",
    "E-mail": "maria@exemplo.com",
    Endereço: "Asa Sul, Brasília",
    "Data de nascimento": "12/03",
    Empresa: "Padaria Pão Quente",
    Cidade: "Brasília-DF",
  };
  const resumo = r["FS-05.09"] !== false;
  return (
    <div className="w-[230px] space-y-3 p-4">
      <p className="text-[13px] font-bold">Ficha do cliente</p>
      <div className="space-y-2">
        <AnimatePresence>
          {(campos.length ? campos : ["Nome"]).map((c, i) => (
            <motion.div key={c} layout initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 12 }} transition={{ delay: i * 0.04 }}>
              <p className="text-[10px] font-semibold text-[#8A9BAD]">{c}</p>
              <div className={cn("mt-0.5 flex items-center gap-1 rounded-md px-2 py-1.5 text-[11.5px]", auto ? "bg-[#EFEBFF] text-[#2b2266]" : "bg-[#F4F7FB] text-[#8A9BAD]")}>
                {auto ? valores[c] ?? "Preenchido" : "—"}
                {auto && <Icone nome="RiSparkling2Fill" size={10} className="ml-auto text-[#6D4FD6]" />}
              </div>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
      {auto && <p className="flex items-center gap-1 text-[10px] font-semibold text-[#6D4FD6]"><Icone nome="RiSparkling2Fill" size={10} /> Preenchido pela assistente</p>}
      <AnimatePresence>
        {resumo && (
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="rounded-lg border border-[#DCD4FF] bg-[#F7F5FF] p-2.5 text-[11px] leading-snug text-[#2b2266]">
            <p className="mb-1 font-bold">Resumo</p>
            Quer 2 freezers horizontais, 220 V. Pediu orçamento com frete para Taguatinga. Prefere PIX.
          </motion.div>
        )}
      </AnimatePresence>
      <div className="h-px" style={{ background: tema.corSuave }} />
    </div>
  );
}

/* ───────────────────────── Funil (kanban) */
function Funil({ r, tema }: { r: Respostas; tema: TemaCRM }) {
  const etapas = (r["FS-07.01"] as Etapa[]) ?? [];
  const [pos, setPos] = useState(0);
  const chave = etapas.map((e) => e.id + e.nome).join("|");
  useEffect(() => {
    setPos(0);
    const id = setInterval(() => setPos((p) => (p + 1) % Math.max(etapas.length, 1)), 1600);
    return () => clearInterval(id);
  }, [chave, etapas.length]);
  const auto = r["FS-07.03"] !== false;
  return (
    <div className="flex h-full flex-col p-5">
      <div className="mb-4 flex items-center justify-between">
        <p className="text-[15px] font-bold">Funil de atendimento</p>
        {auto && <span className="flex items-center gap-1 rounded-full bg-[#EFEBFF] px-2.5 py-1 text-[10.5px] font-semibold text-[#6D4FD6]"><Icone nome="RiSparkling2Fill" size={11} /> Movido pela assistente</span>}
      </div>
      <LayoutGroup>
        <div className="flex flex-1 gap-2.5 overflow-hidden">
          <AnimatePresence initial={false}>
            {etapas.map((e, i) => (
              <motion.div
                key={e.id}
                layout
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.9 }}
                transition={{ type: "spring", stiffness: 300, damping: 30 }}
                className="flex min-w-0 flex-1 flex-col rounded-xl bg-[#EEF3F8] p-2"
              >
                <div className="mb-2 flex items-center gap-1.5 px-1">
                  <span className="size-2 rounded-full" style={{ background: tema.cor, opacity: 0.35 + (0.65 * (i + 1)) / etapas.length }} />
                  <span className="truncate text-[11.5px] font-bold">{e.nome}</span>
                </div>
                <div className="space-y-1.5">
                  {pos === i && (
                    <motion.div layoutId="card-maria" transition={{ type: "spring", stiffness: 260, damping: 26 }} className="rounded-lg bg-white p-2 shadow-[0_4px_12px_-4px_rgb(15_36_56/0.18)] ring-2" style={{ ["--tw-ring-color" as string]: tema.cor }}>
                      <div className="flex items-center gap-1.5">
                        <Avatar nome="Maria" cor="#c2876b" tamanho={18} className="ring-0" />
                        <span className="text-[11px] font-semibold">Maria</span>
                      </div>
                      <p className="mt-1 text-[10px] text-[#8A9BAD]">Cliente exemplo</p>
                    </motion.div>
                  )}
                  {Array.from({ length: (i * 7 + 3) % 3 }).map((_, j) => (
                    <div key={j} className="rounded-lg bg-white/70 p-2">
                      <div className="h-2 w-3/4 rounded bg-[#E1E8F0]" />
                      <div className="mt-1.5 h-1.5 w-1/2 rounded bg-[#EEF3F8]" />
                    </div>
                  ))}
                </div>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      </LayoutGroup>
    </div>
  );
}

/* ───────────────────────── Painel (dashboard) */
function Painel({ r, tema }: { r: Respostas; tema: TemaCRM }) {
  const s = (r["FS-01.02"] as string[]) ?? [];
  const aceso = (k: string) => s.some((x) => x.startsWith(k));
  const cartoes = [
    { k: "Atender mais rápido", t: "Tempo de resposta", v: "4 min", ic: "RiFlashlightLine" },
    { k: "Vender mais", t: "Conversão", v: "32%", ic: "RiLineChartLine" },
    { k: "Tudo em um número só", t: "Canal único", v: "1 número", ic: "RiWhatsappLine" },
    { k: "Menos trabalho manual", t: "Feito pela assistente", v: "68%", ic: "RiMagicLine" },
  ];
  const nps = r["FS-08.05"] !== false;
  return (
    <div className="flex h-full flex-col gap-3 p-5">
      <p className="text-[15px] font-bold">Painel</p>
      <div className="grid grid-cols-4 gap-2.5">
        {cartoes.map((c) => (
          <motion.div
            key={c.t}
            animate={aceso(c.k) ? { scale: [1, 1.04, 1], boxShadow: `0 0 0 2px ${tema.cor}` } : { scale: 1, boxShadow: "0 0 0 0px transparent" }}
            transition={{ duration: 0.5 }}
            className="rounded-xl bg-white p-3"
          >
            <Icone nome={c.ic} size={16} className={aceso(c.k) ? "" : "text-[#8A9BAD]"} />
            <p className="mt-2 text-[10.5px] text-[#5A6B7B]">{c.t}</p>
            <p className="text-[19px] font-bold" style={{ color: aceso(c.k) ? tema.cor : "#0F2438" }}>{c.v}</p>
          </motion.div>
        ))}
      </div>
      <div className="grid flex-1 grid-cols-[1.6fr_1fr] gap-2.5">
        <motion.div animate={aceso("Números") ? { boxShadow: `0 0 0 2px ${tema.cor}` } : { boxShadow: "0 0 0 0px transparent" }} className="flex flex-col rounded-xl bg-white p-3">
          <p className="text-[11.5px] font-bold">Atendimentos da semana</p>
          <div className="mt-3 flex flex-1 items-end gap-2">
            {[40, 62, 55, 78, 66, 30, 18].map((h, i) => (
              <motion.div key={i} className="flex-1 rounded-t-md" style={{ background: aceso("Números") ? tema.cor : "#CBD8E6" }} initial={{ height: 0 }} animate={{ height: `${h}%` }} transition={{ delay: i * 0.05, type: "spring", stiffness: 200, damping: 20 }} />
            ))}
          </div>
          <div className="mt-1 flex justify-between text-[9.5px] text-[#8A9BAD]">{["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"].map((d) => <span key={d}>{d}</span>)}</div>
        </motion.div>
        <motion.div animate={aceso("Mais controle") ? { boxShadow: `0 0 0 2px ${tema.cor}` } : { boxShadow: "0 0 0 0px transparent" }} className="rounded-xl bg-white p-3">
          <p className="text-[11.5px] font-bold">Equipe</p>
          {[["Ana", "#e07a5f", 9.4], ["Bruno", "#3d9a8b", 9.1], ["Carla", "#d4a03b", 8.7]].map(([n, c, v]) => (
            <div key={n as string} className="mt-2.5 flex items-center gap-2">
              <Avatar nome={n as string} cor={c as string} tamanho={22} className="ring-0" />
              <span className="flex-1 text-[11.5px]">{n}</span>
              {nps && <span className="text-[11px] font-bold" style={{ color: tema.cor }}>{String(v).replace(".", ",")}</span>}
            </div>
          ))}
          {nps && <p className="mt-3 text-[10px] text-[#8A9BAD]">Satisfação (0 a 10)</p>}
        </motion.div>
      </div>
    </div>
  );
}

/* ───────────────────────── Equipe */
function Equipe({ r, tema }: { r: Respostas; tema: TemaCRM }) {
  const n = Math.min((r["FS-02.01"] as number) ?? 5, 31);
  const g = r["FS-02.05"] as Gestao | undefined;
  const setores = r["FS-02.02"] === "sim" ? ((r["FS-02.03"] as Setor[]) ?? []).filter((s) => s.ativo) : [];
  const nomes = [g?.gestor.nome || (r["FS-00.03.nome"] as string) || "Gestor(a)", ...(g?.atendentes.map((a) => a.nome).filter(Boolean) ?? []), "Ana", "Bruno", "Carla", "Diego", "Elisa", "Fábio", "Gabi", "Hugo"];
  const cores = ["#e07a5f", "#3d9a8b", "#d4a03b", "#6d8ec9", "#b5838d", "#7d8b6a"];
  const distrib = r["FS-06.01"] === "cliente-escolhe" ? "O cliente escolhe" : r["FS-06.02"] === "equilibrio" ? "Equilíbrio" : "Fila (cada um na sua vez)";
  return (
    <div className="flex h-full flex-col gap-3 p-5">
      <div className="flex items-center justify-between">
        <p className="text-[15px] font-bold">Equipe</p>
        <span className="text-[11px] text-[#5A6B7B]">{n > 30 ? "Mais de 30" : n} {n === 1 ? "pessoa" : "pessoas"}</span>
      </div>
      <div className="flex flex-wrap gap-2 rounded-xl bg-white p-3">
        <AnimatePresence initial={false}>
          {Array.from({ length: Math.min(n, 24) }).map((_, i) => (
            <motion.div key={i} layout initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }} transition={{ type: "spring", stiffness: 500, damping: 25 }} className="flex w-[66px] flex-col items-center gap-1">
              <Avatar nome={nomes[i] ?? String.fromCharCode(65 + (i % 26))} cor={i === 0 ? tema.cor : cores[i % cores.length]} tamanho={34} className="ring-0" />
              <span className="w-full truncate text-center text-[10px]">{i === 0 ? (nomes[0].split(" ")[0]) : nomes[i] ?? `Atendente ${i}`}</span>
              <span className="text-[9px] text-[#8A9BAD]">{i === 0 ? "Gestor(a)" : g?.subgestor?.nome && i === 1 ? "Subgestor(a)" : "Atendente"}</span>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
      <div className="grid flex-1 grid-cols-2 gap-2.5">
        <div className="rounded-xl bg-white p-3">
          <p className="mb-2 text-[11.5px] font-bold">Setores</p>
          {setores.length ? (
            <div className="space-y-1.5">
              {setores.slice(0, 6).map((s) => (
                <motion.div key={s.nome} layout initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} className="flex items-center gap-2 rounded-lg bg-[#F4F7FB] px-2 py-1.5 text-[11px]">
                  <span style={{ color: tema.cor }}><Icone nome={s.icone} size={13} /></span>
                  <span className="flex-1 truncate">{s.nome}</span>
                  <span className="text-[#8A9BAD]">{s.pessoas}</span>
                </motion.div>
              ))}
            </div>
          ) : (
            <p className="text-[11px] text-[#8A9BAD]">Todo mundo atende tudo</p>
          )}
        </div>
        <div className="space-y-2 rounded-xl bg-white p-3 text-[11px]">
          <p className="text-[11.5px] font-bold">Distribuição</p>
          <p className="flex items-center gap-1.5 rounded-lg bg-[#EFEBFF] px-2 py-1.5 font-semibold text-[#6D4FD6]"><Icone nome="RiSparkling2Fill" size={11} /> {distrib}</p>
          <p className="flex items-center gap-1.5 text-[#5A6B7B]"><Icone nome={r["FS-02.04"] === "agenda-aberta" ? "RiContactsBook2Line" : "RiLockLine"} size={12} /> {r["FS-02.04"] === "agenda-aberta" ? "Agenda de contatos aberta" : "Cada um vê só os seus"}</p>
          {r["FS-06.01"] !== "cliente-escolhe" && r["FS-06.03"] !== false && <p className="flex items-center gap-1.5 text-[#5A6B7B]"><Icone nome="RiArrowGoBackLine" size={12} /> Cliente volta para o mesmo atendente</p>}
        </div>
      </div>
    </div>
  );
}

/* ───────────────────────── Agenda (clínicas) */
function Agenda({ r, tema }: { r: Respostas; tema: TemaCRM }) {
  const profs = ((r["FS-12.01"] as { nome: string; especialidade: string }[]) ?? []).filter((p) => p.nome.trim());
  const colunas = profs.length ? profs : [{ nome: "Dra. Ana Lima", especialidade: "Exemplo" }];
  const tipos = ((r["FS-12.02"] as { nome: string }[]) ?? []).filter((t) => t.nome.trim());
  const confirma = r["FS-12.03"] !== false;
  const horas = ["08:00", "09:00", "10:00", "11:00", "14:00", "15:00", "16:00"];
  return (
    <div className="flex h-full flex-col p-5">
      <div className="mb-3 flex items-center justify-between">
        <p className="text-[15px] font-bold">Agenda · amanhã</p>
        {confirma && <span className="flex items-center gap-1 rounded-full bg-[#EFEBFF] px-2.5 py-1 text-[10.5px] font-semibold text-[#6D4FD6]"><Icone nome="RiSparkling2Fill" size={11} /> Confirmação automática</span>}
      </div>
      <div className="flex flex-1 gap-2 overflow-hidden">
        <div className="w-11 shrink-0 space-y-[22px] pt-9 text-[10px] text-[#8A9BAD]">{horas.map((h) => <p key={h}>{h}</p>)}</div>
        {colunas.slice(0, 4).map((p, i) => (
          <motion.div key={p.nome + i} layout initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="min-w-0 flex-1 rounded-xl bg-white p-2">
            <div className="mb-2 flex items-center gap-1.5">
              <Avatar nome={p.nome.replace(/^Dra?\.\s*/, "")} cor={["#3d9a8b", "#e07a5f", "#6d8ec9", "#d4a03b"][i % 4]} tamanho={22} className="ring-0" />
              <div className="min-w-0">
                <p className="truncate text-[11px] font-bold">{p.nome}</p>
                <p className="truncate text-[9.5px] text-[#8A9BAD]">{p.especialidade}</p>
              </div>
            </div>
            {horas.map((h, j) =>
              (i + j) % 3 !== 1 ? (
                <div
                  key={h}
                  className="mb-1 rounded-md px-1.5 py-1 text-[9.5px] leading-tight"
                  style={{ background: j === 0 && i === 0 && confirma ? "#E4F4EC" : tema.corSuave, color: j === 0 && i === 0 && confirma ? "#17835A" : "#33475B" }}
                >
                  <b>{["Maria", "Lúcia", "Rafael", "Pedro", "Seu João"][(i + j) % 5]}</b> · {tipos[(i + j) % Math.max(tipos.length, 1)]?.nome || "Consulta"}
                  {j === 0 && i === 0 && confirma && <span className="block font-semibold">✓ Confirmada</span>}
                </div>
              ) : (
                <div key={h} className="mb-1 h-[26px]" />
              ),
            )}
          </motion.div>
        ))}
      </div>
    </div>
  );
}
