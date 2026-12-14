"use client";

import { AnimatePresence, LayoutGroup, motion, Reorder, useDragControls } from "framer-motion";
import { useState } from "react";
import { ramoDe } from "@/dados/ramos";
import type { Etapa, ItemFaq, Regua } from "@/dados/padroes";
import { minutosHumanos } from "@/dados/padroes";
import { MENSAGENS_SISTEMA, contraste, mensagemSistema, preencherEtiquetas, tomLegivel } from "@/dados/textos";
import { cn } from "@/lib/utils";
import { Icone } from "@/components/ui/icone";
import { Check, Rotulo, classeEntrada } from "./basicos";
import type { PropsEspecial } from "./especiais-a";
import { useFormulario } from "@/store/formulario";

const entradaPequena =
  "w-full rounded-xl border border-linha bg-superficie px-3 py-2.5 text-base outline-none transition focus:border-[var(--acento)] focus:shadow-[0_0_0_3px_color-mix(in_srgb,var(--acento)_14%,transparent)]";

/* ───────────────────────── ConstrutorDeFunil (FS-07.01) */
function LinhaEtapa({ etapa, i, total, mudar, remover }: { etapa: Etapa; i: number; total: number; mudar: (n: string) => void; remover: () => void }) {
  const controles = useDragControls();
  return (
    <Reorder.Item
      value={etapa}
      dragListener={false}
      dragControls={controles}
      className="relative flex items-center gap-2 rounded-[18px] border border-linha bg-superficie p-2 pr-3 shadow-cartao"
      whileDrag={{ scale: 1.02, boxShadow: "0 20px 40px -16px rgb(20 33 61 / 0.35)" }}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, x: -20 }}
    >
      <button
        type="button"
        onPointerDown={(e) => controles.start(e)}
        className="flex size-10 shrink-0 cursor-grab touch-none items-center justify-center rounded-xl text-texto-fraco hover:bg-fundo active:cursor-grabbing"
        aria-label={`Arrastar ${etapa.nome}`}
      >
        <Icone nome="RiDraggable" size={18} />
      </button>
      <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-[var(--acento-suave)] text-xs font-semibold text-[var(--acento)]">{i + 1}</span>
      <input value={etapa.nome} onChange={(e) => mudar(e.target.value)} className="min-w-0 flex-1 rounded-lg bg-transparent px-2 py-2 text-[15.5px] font-medium outline-none focus:bg-fundo" aria-label={`Etapa ${i + 1}`} />
      {total > 2 && (
        <button type="button" onClick={remover} aria-label={`Remover ${etapa.nome}`} className="text-texto-fraco hover:text-texto">
          <Icone nome="RiDeleteBin6Line" size={17} />
        </button>
      )}
    </Reorder.Item>
  );
}

export function ConstrutorFunil({ valor, definir, r }: PropsEspecial) {
  const etapas = valor as Etapa[];
  const usarModelo = () => definir(ramoDe(r).funil.map((e, i) => ({ id: `m${i}-${Date.now()}`, nome: e.nome, gatilho: e.gatilho })));
  return (
    <div className="space-y-3">
      <Reorder.Group axis="y" values={etapas} onReorder={definir} className="space-y-2">
        <AnimatePresence initial={false}>
          {etapas.map((e, i) => (
            <LinhaEtapa
              key={e.id}
              etapa={e}
              i={i}
              total={etapas.length}
              mudar={(nome) => definir(etapas.map((x) => (x.id === e.id ? { ...x, nome } : x)))}
              remover={() => definir(etapas.filter((x) => x.id !== e.id))}
            />
          ))}
        </AnimatePresence>
      </Reorder.Group>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        {etapas.length < 10 && (
          <button
            type="button"
            onClick={() => definir([...etapas, { id: `n${Date.now()}`, nome: "Nova etapa", gatilho: "" }])}
            className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-[var(--acento)]"
          >
            <Icone nome="RiAddLine" size={16} /> Adicionar etapa
          </button>
        )}
        <button type="button" onClick={usarModelo} className="inline-flex min-h-11 items-center gap-1.5 text-sm text-texto-suave hover:text-texto">
          <Icone nome="RiRefreshLine" size={16} /> Não sei, usem o modelo recomendado
        </button>
        <span className="ml-auto text-xs text-texto-fraco tabular-nums">{etapas.length}/10 etapas</span>
      </div>
    </div>
  );
}

/* ───────────────────────── Gatilhos de cada etapa (FS-07.02) */
export function Gatilhos({ r }: PropsEspecial) {
  const definirResp = useFormulario((s) => s.definir);
  const etapas = (r["FS-07.01"] as Etapa[]) ?? [];
  const sugestao = (nome: string) => ramoDe(r).funil.find((e) => e.nome === nome)?.gatilho ?? "";
  return (
    <ol className="relative space-y-3 before:absolute before:bottom-6 before:left-[15px] before:top-6 before:w-0.5 before:bg-linha">
      {etapas.map((e, i) => (
        <motion.li key={e.id} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.04 }} className="relative flex gap-3">
          <span className="z-10 mt-3 flex size-8 shrink-0 items-center justify-center rounded-full bg-[var(--acento)] text-xs font-semibold text-white ring-4 ring-fundo">{i + 1}</span>
          <label className="flex-1 rounded-[18px] border border-linha bg-superficie p-3.5 shadow-cartao">
            <span className="block font-semibold">{e.nome}</span>
            <span className="mt-0.5 block text-xs text-texto-suave">Passa para cá quando…</span>
            <input
              value={e.gatilho}
              onChange={(ev) => definirResp("FS-07.01", etapas.map((x) => (x.id === e.id ? { ...x, gatilho: ev.target.value } : x)))}
              placeholder={sugestao(e.nome) || "Ex.: quando o cliente pediu orçamento"}
              className={cn(entradaPequena, "mt-2")}
            />
          </label>
        </motion.li>
      ))}
    </ol>
  );
}

/* ───────────────────────── EditorFAQ (FS-05.07) */
export function EditorFaq({ valor, definir }: PropsEspecial) {
  const itens = valor as ItemFaq[];
  const prontas = itens.filter((f) => f.pergunta.trim() && f.resposta.trim()).length;
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3 rounded-2xl bg-roxo-suave/70 px-4 py-3 ring-1 ring-roxo-borda">
        <div className="relative h-2 flex-1 overflow-hidden rounded-full bg-white">
          <motion.div className="absolute inset-y-0 left-0 rounded-full bg-roxo" animate={{ width: `${Math.min(prontas, 10) * 10}%` }} transition={{ type: "spring", stiffness: 200, damping: 25 }} />
          <div className="absolute inset-y-0 left-1/2 w-0.5 bg-roxo/30" title="Mínimo: 5" />
        </div>
        <span className="text-sm font-semibold text-[#3b2a9e] tabular-nums">{prontas} de 10</span>
      </div>
      <p className="text-sm text-texto-suave">{prontas < 5 ? `Mínimo de 5 para seguir. Quanto mais, melhor ela responde.` : "Ótimo! Quanto mais, melhor ela responde."}</p>
      <div className="space-y-2.5">
        <AnimatePresence initial={false}>
          {itens.map((f, i) => (
            <motion.div key={i} layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, height: 0 }} className="rounded-[18px] border border-linha bg-superficie p-3.5 shadow-cartao">
              <div className="flex items-center gap-2">
                <span className={cn("flex size-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold", f.resposta.trim() ? "bg-sucesso text-white" : "bg-fundo-2 text-texto-fraco")}>
                  {f.resposta.trim() ? <Check /> : i + 1}
                </span>
                <input
                  value={f.pergunta}
                  onChange={(e) => definir(itens.map((x, j) => (j === i ? { ...x, pergunta: e.target.value } : x)))}
                  placeholder="Pergunta do cliente"
                  className="min-w-0 flex-1 bg-transparent py-1 text-[15.5px] font-semibold outline-none"
                />
                <button type="button" aria-label="Apagar pergunta" onClick={() => definir(itens.filter((_, j) => j !== i))} className="text-texto-fraco hover:text-texto">
                  <Icone nome="RiDeleteBin6Line" size={16} />
                </button>
              </div>
              <textarea
                value={f.resposta}
                rows={2}
                onChange={(e) => definir(itens.map((x, j) => (j === i ? { ...x, resposta: e.target.value } : x)))}
                placeholder="Resposta que a assistente vai dar"
                className="mt-2 w-full resize-none rounded-xl bg-fundo px-3 py-2.5 text-[15px] leading-snug outline-none focus:bg-roxo-suave/60"
              />
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
      {itens.length < 10 && (
        <button type="button" onClick={() => definir([...itens, { pergunta: "", resposta: "" }])} className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-[var(--acento)]">
          <Icone nome="RiAddLine" size={16} /> Adicionar pergunta
        </button>
      )}
    </div>
  );
}

/* ───────────────────────── Dados fixos da empresa → viram FAQ (FS-05.07) */
const DADOS = [
  ["endereco", "Endereço", "RiMapPin2Line", "Rua das Flores, 120 · Asa Sul"],
  ["telefone", "Telefone fixo", "RiPhoneLine", "(61) 3555-0100"],
  ["email", "E-mail", "RiMailLine", "contato@suaempresa.com.br"],
  ["site", "Site", "RiGlobalLine", "www.suaempresa.com.br"],
  ["instagram", "Instagram", "RiInstagramLine", "@suaempresa"],
] as const;
export function DadosEmpresa({ valor, definir }: PropsEspecial) {
  const v = (valor as Record<string, string> | undefined) ?? {};
  const [aberto, setAberto] = useState(Object.values(v).some(Boolean));
  return (
    <div className="rounded-[var(--radius-cartao)] border border-dashed border-linha-forte bg-superficie/60 p-4">
      <button type="button" onClick={() => setAberto(!aberto)} className="flex w-full items-center justify-between gap-3 text-left">
        <span>
          <b className="block text-[15px]">Dados fixos da empresa</b>
          <span className="text-sm text-texto-suave">Endereço, telefone, site… viram perguntas frequentes sozinhos.</span>
        </span>
        <Icone nome={aberto ? "RiArrowUpSLine" : "RiArrowDownSLine"} size={20} className="text-texto-suave" />
      </button>
      <AnimatePresence>
        {aberto && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
            <div className="grid gap-2.5 pt-4 sm:grid-cols-2">
              {DADOS.map(([k, rot, ic, ex]) => (
                <label key={k} className="flex items-center gap-2 rounded-xl border border-linha bg-superficie px-3 focus-within:border-[var(--acento)]">
                  <Icone nome={ic} size={17} className="shrink-0 text-texto-fraco" />
                  <input value={v[k] ?? ""} onChange={(e) => definir({ ...v, [k]: e.target.value })} placeholder={ex} aria-label={rot} className="min-w-0 flex-1 bg-transparent py-2.5 text-[15px] outline-none" />
                </label>
              ))}
            </div>
            <p className="mt-2 text-xs text-texto-fraco">Exemplos acima são fictícios.</p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ───────────────────────── Detalhe de cada integração (FS-11.02) */
const DICAS_INTEGRACAO: Record<string, string> = {
  ERP: "Ex.: qual ERP vocês usam e o que precisa aparecer no CRM (pedidos, estoque, financeiro…)",
  "Sistema de clínica/agenda": "Ex.: qual sistema vocês usam e se a assistente precisa consultar ou marcar horários nele",
  "Loja virtual": "Ex.: qual plataforma (Shopify, Nuvemshop…) e o que você quer ver no CRM, como pedidos e carrinhos abandonados",
  Planilha: "Ex.: o que tem na planilha e se é para importar os clientes uma vez ou manter tudo sincronizado",
};
export function DetalheIntegracoes({ valor, definir, r }: PropsEspecial) {
  const v = (valor as Record<string, string> | undefined) ?? {};
  const escolhidas = (r["FS-11.02"] as string[] | undefined) ?? [];
  return (
    <div className="space-y-3">
      <AnimatePresence initial={false}>
        {escolhidas.map((nome) => (
          <motion.div key={nome} initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
            <label className="block rounded-[var(--radius-cartao)] border border-linha bg-superficie p-4 shadow-cartao">
              <span className="mb-1 block text-[15px] font-semibold">O que você precisa integrar com {nome}?</span>
              <span className="mb-2.5 block text-sm text-texto-suave">Conte do seu jeito. Quanto mais detalhe, melhor a gente planeja.</span>
              <textarea
                rows={3}
                value={v[nome] ?? ""}
                onChange={(e) => definir({ ...v, [nome]: e.target.value })}
                placeholder={DICAS_INTEGRACAO[nome] ?? "Ex.: qual sistema é e o que precisa passar de um lado para o outro (clientes, pedidos, agenda…)"}
                className={cn(classeEntrada, "resize-none")}
              />
            </label>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

/* ───────────────────────── Pode falar / Melhor deixar com a equipe (FS-05.06) */
export function ColunasPodeFalar({ valor, definir }: PropsEspecial) {
  const v = valor as { pode: string[]; equipe: string[] };
  const [arrastando, setArrastando] = useState<string | null>(null);
  const mover = (item: string, para: "pode" | "equipe") => {
    const de = para === "pode" ? "equipe" : "pode";
    if (!v[de].includes(item)) return;
    definir({ [de]: v[de].filter((x) => x !== item), [para]: [...v[para], item] } as typeof v);
  };
  const coluna = (lado: "pode" | "equipe", titulo: string, icone: string, cor: string) => (
    <div
      onDragOver={(e) => e.preventDefault()}
      onDrop={() => arrastando && mover(arrastando, lado)}
      className={cn("min-h-40 rounded-[var(--radius-cartao)] p-3 ring-1", lado === "pode" ? "bg-roxo-suave/60 ring-roxo-borda" : "bg-fundo-2/70 ring-linha")}
    >
      <p className={cn("mb-2.5 flex items-center gap-1.5 px-1 text-sm font-semibold", cor)}>
        <Icone nome={icone} size={17} /> {titulo}
      </p>
      <div className="flex flex-wrap gap-2">
        {v[lado].map((item) => (
          <motion.button
            layoutId={`col-${item}`}
            key={item}
            type="button"
            draggable
            onDragStart={() => setArrastando(item)}
            onDragEnd={() => setArrastando(null)}
            onClick={() => mover(item, lado === "pode" ? "equipe" : "pode")}
            transition={{ type: "spring", stiffness: 450, damping: 32 }}
            className="inline-flex min-h-10 cursor-grab items-center gap-1.5 rounded-full bg-superficie px-3.5 py-1.5 text-left text-[14.5px] shadow-cartao ring-1 ring-linha hover:ring-linha-forte"
          >
            {item}
            <Icone nome={lado === "pode" ? "RiArrowRightLine" : "RiArrowLeftLine"} size={14} className="text-texto-fraco" />
          </motion.button>
        ))}
      </div>
    </div>
  );
  return (
    <div className="space-y-3">
      <LayoutGroup>
        <div className="grid gap-3 sm:grid-cols-2">
          {coluna("pode", "Pode falar", "RiChatSmile2Line", "text-roxo-escuro")}
          {coluna("equipe", "Melhor deixar com a equipe", "RiTeamLine", "text-texto-suave")}
        </div>
      </LayoutGroup>
      <AnimatePresence>
        {v.pode.includes("Preços") && (
          <motion.p initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="flex items-start gap-2 rounded-2xl bg-atencao-suave px-4 py-3 text-sm text-[#7a5408] ring-1 ring-[#f1dca6]">
            <Icone nome="RiPriceTag3Line" size={17} className="mt-px shrink-0" />
            Ela só cita faixas de preço que vocês escreverem nas perguntas frequentes. Nunca inventa valor.
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ───────────────────────── SeletorDeCor (FS-09.02) */
const PALETA = ["#B4232F", "#E0662B", "#D4A03B", "#2F8F5B", "#147D86", "#1F74E0", "#3A4CC9", "#8E3FB8", "#C2185B", "#3D3D3D"];
export function SeletorCor({ valor, definir, r }: PropsEspecial) {
  const cor = (valor as string) ?? "#B4232F";
  const temLogo = ((r["FS-00.02.logo"] as { arquivos: string[] } | undefined)?.arquivos.length ?? 0) > 0;
  const ruim = contraste(cor) < 4.5;
  const sugerida = tomLegivel(cor);
  return (
    <div className="space-y-4">
      <div>
        <Rotulo rotulo="Cor principal" ajuda={temLogo ? "Cores sugeridas a partir da sua logo." : "Escolha uma cor sugerida ou digite o código."} />
        <div className="flex flex-wrap gap-2.5">
          {(temLogo ? ["#B4232F", "#7A1820", "#E8B04A", ...PALETA.slice(3)] : PALETA).map((c) => (
            <motion.button
              key={c}
              type="button"
              whileHover={{ scale: 1.08 }}
              whileTap={{ scale: 0.94 }}
              onClick={() => definir(c)}
              aria-label={`Cor ${c}`}
              className={cn("relative size-11 rounded-full ring-2 ring-offset-2 ring-offset-fundo transition-shadow", cor.toLowerCase() === c.toLowerCase() ? "ring-texto" : "ring-transparent")}
              style={{ background: c }}
            >
              {cor.toLowerCase() === c.toLowerCase() && <Check className="absolute inset-0 m-auto size-4 text-white" />}
            </motion.button>
          ))}
        </div>
      </div>
      <label className="flex max-w-60 items-center gap-2 rounded-2xl border border-linha bg-superficie px-3 py-1.5 focus-within:border-[var(--acento)]">
        <span className="size-7 rounded-lg" style={{ background: cor }} />
        <input
          value={cor}
          onChange={(e) => {
            const t = e.target.value.startsWith("#") ? e.target.value : `#${e.target.value}`;
            definir(t.slice(0, 7));
          }}
          aria-label="Código da cor"
          className="min-w-0 flex-1 bg-transparent py-2 font-mono text-base uppercase outline-none"
        />
        <input type="color" value={/^#[0-9a-f]{6}$/i.test(cor) ? cor : "#000000"} onChange={(e) => definir(e.target.value)} className="size-8 cursor-pointer rounded border-0 bg-transparent" aria-label="Escolher no seletor" />
      </label>
      <AnimatePresence>
        {ruim && /^#[0-9a-f]{6}$/i.test(cor) && (
          <motion.div initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="flex flex-wrap items-center gap-2 text-sm text-texto-suave">
            <Icone nome="RiContrastLine" size={17} />
            Essa cor fica difícil de ler em botões. Sugerimos este tom:
            <button type="button" onClick={() => definir(sugerida)} className="inline-flex items-center gap-1.5 rounded-full bg-superficie px-2.5 py-1 font-semibold ring-1 ring-linha">
              <span className="size-4 rounded-full" style={{ background: sugerida }} /> {sugerida.toUpperCase()}
            </button>
          </motion.div>
        )}
      </AnimatePresence>
      <div className="flex items-center gap-3 rounded-2xl bg-superficie p-3 ring-1 ring-linha">
        <span className="rounded-full px-4 py-2 text-sm font-semibold text-white" style={{ background: cor }}>Botão principal</span>
        <span className="rounded-lg px-3 py-1.5 text-sm font-medium" style={{ background: `${cor}18`, color: cor }}>Item ativo</span>
      </div>
    </div>
  );
}

/* ───────────────────────── Sidebar escura ou clara (FS-09.03) */
export function EscolhaSidebar({ valor, definir, r }: PropsEspecial) {
  const cor = r["FS-09.01"] === "marca" ? ((r["FS-09.02"] as string) ?? "#1F74E0") : "#1F74E0";
  const mini = (tipo: "escura" | "clara") => {
    const escura = tipo === "escura";
    const ativo = valor === tipo;
    return (
      <button
        key={tipo}
        type="button"
        onClick={() => definir(tipo)}
        aria-pressed={ativo}
        className={cn("rounded-[var(--radius-cartao)] border bg-superficie p-3 text-left transition", ativo ? "border-[var(--acento)] shadow-[0_0_0_4px_color-mix(in_srgb,var(--acento)_12%,transparent)]" : "border-linha hover:border-linha-forte")}
      >
        <div className="flex h-36 overflow-hidden rounded-xl ring-1 ring-linha">
          <div className={cn("w-[34%] space-y-1.5 p-2", escura ? "" : "border-r border-linha bg-white")} style={escura ? { background: r["FS-09.01"] === "marca" ? mix(cor) : "#0C2A43" } : undefined}>
            <div className="mb-2.5 h-2.5 w-3/4 rounded" style={{ background: escura ? "rgba(255,255,255,.5)" : "#cbd5e1" }} />
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className="h-2.5 rounded" style={{ background: i === 1 ? (escura ? "rgba(255,255,255,.18)" : `${cor}22`) : escura ? "rgba(255,255,255,.1)" : "#eef2f7", borderLeft: i === 1 ? `3px solid ${cor}` : undefined }} />
            ))}
          </div>
          <div className="flex-1 space-y-1.5 bg-[#F4F7FB] p-2">
            <div className="h-3 w-1/2 rounded bg-white" />
            <div className="h-14 rounded bg-white" />
            <div className="ml-auto h-3 w-2/5 rounded" style={{ background: cor }} />
          </div>
        </div>
        <div className="mt-3 flex items-center justify-between">
          <span className="font-semibold">{escura ? "Escura" : "Clara"}</span>
          <span className={cn("flex size-6 items-center justify-center rounded-full border-2", ativo ? "border-[var(--acento)] bg-[var(--acento)] text-white" : "border-linha-forte")}>{ativo && <Check />}</span>
        </div>
      </button>
    );
  };
  return <div className="grid grid-cols-2 gap-3">{mini("escura")}{mini("clara")}</div>;
}

/** Tom escuro da cor da marca, para sidebar escura com marca própria. */
export function mix(hex: string) {
  const c = hex.replace("#", "");
  if (c.length !== 6) return "#0C2A43";
  return `#${[0, 2, 4].map((i) => Math.round(parseInt(c.slice(i, i + 2), 16) * 0.32 + 12).toString(16).padStart(2, "0")).join("")}`;
}

/* ───────────────────────── Mensagens do sistema (FS-06.08) */
const ETIQUETAS = ["[nome do cliente]", "[nome do atendente]", "[horário de atendimento]"];
export function MensagensSistema({ valor, definir, r }: PropsEspecial) {
  const v = (valor as Record<string, string> | undefined) ?? {};
  const [editando, setEditando] = useState<string | null>(null);
  const [ok, setOk] = useState<Record<string, boolean>>({});
  return (
    <div className="space-y-3">
      {MENSAGENS_SISTEMA.map((m, i) => {
        const t = mensagemSistema(m.chave, r);
        const aberto = editando === m.chave;
        return (
          <motion.div key={m.chave} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.07 }} className="rounded-[var(--radius-cartao)] border border-linha bg-superficie p-4 shadow-cartao">
            <p className="mb-2.5 flex items-center gap-2 text-sm font-semibold text-texto-suave">
              <Icone nome={m.icone} size={17} className="text-roxo" /> {m.titulo}
            </p>
            {aberto ? (
              <div>
                <textarea autoFocus value={v[m.chave] ?? t} maxLength={300} rows={3} onChange={(e) => definir({ ...v, [m.chave]: e.target.value })} className={cn(classeEntrada, "text-[15px]")} />
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  {ETIQUETAS.map((et) => (
                    <button key={et} type="button" onClick={() => definir({ ...v, [m.chave]: `${v[m.chave] ?? t} ${et}` })} className="rounded-full bg-roxo-suave px-2.5 py-1 text-xs font-semibold text-roxo-escuro">
                      + {et.slice(1, -1)}
                    </button>
                  ))}
                  <span className="ml-auto text-xs text-texto-fraco tabular-nums">{(v[m.chave] ?? t).length}/300</span>
                </div>
                <button type="button" onClick={() => setEditando(null)} className="mt-3 rounded-full bg-[var(--acento)] px-4 py-2 text-sm font-semibold text-white">Pronto</button>
              </div>
            ) : (
              <>
                <div className="max-w-[94%] rounded-2xl rounded-tl-md bg-roxo-suave px-3.5 py-2.5 text-[15px] leading-snug text-[#2b2266]">
                  {t.split(/(\[[^\]]+\])/).map((p, j) => (p.startsWith("[") ? <span key={j} className="rounded bg-white/70 px-1 font-semibold text-roxo-escuro">{p.slice(1, -1)}</span> : p))}
                </div>
                <div className="mt-3 flex gap-2">
                  <button type="button" onClick={() => setOk({ ...ok, [m.chave]: true })} className={cn("inline-flex min-h-10 items-center gap-1.5 rounded-full px-3.5 text-sm font-medium ring-1 transition", ok[m.chave] ? "bg-sucesso-suave text-sucesso ring-[#bfe3cf]" : "text-texto-suave ring-linha hover:ring-linha-forte")}>
                    {ok[m.chave] && <Check />} Está ótimo
                  </button>
                  <button type="button" onClick={() => setEditando(m.chave)} className="inline-flex min-h-10 items-center gap-1.5 rounded-full px-3.5 text-sm font-medium text-texto-suave ring-1 ring-linha hover:ring-linha-forte">
                    <Icone nome="RiEdit2Line" size={15} /> Quero mudar
                  </button>
                </div>
              </>
            )}
          </motion.div>
        );
      })}
      <p className="text-xs text-texto-fraco">Na prévia ao lado, as etiquetas aparecem com exemplos ({preencherEtiquetas("[nome do cliente]", r)}, {preencherEtiquetas("[nome do atendente]", r)}).</p>
    </div>
  );
}

/* ───────────────────────── Régua do follow-up (FS-08.01) */
/** Intervalo máximo entre lembretes: 23 h (Lucas, 2026-12-14). */
const LIMITE_INTERVALO = 23 * 60;
const PRESETS: { nome: string; v: Regua; recomendado?: boolean }[] = [
  { nome: "Leve", v: { primeira: 30, segunda: LIMITE_INTERVALO, tentativas: 2 } },
  { nome: "Recomendado", v: { primeira: 45, segunda: 180, tentativas: 3 }, recomendado: true },
  { nome: "Insistente", v: { primeira: 10, segunda: 60, tentativas: 4 } },
];
const OPCOES_1 = [5, 10, 15, 30, 45, 60];
const OPCOES_2 = [30, 60, 120, 180, 240, LIMITE_INTERVALO];
export function ReguaFollowup({ valor, definir }: PropsEspecial) {
  const bruto = valor as Regua;
  const v: Regua = { ...bruto, segunda: Math.min(bruto.segunda, LIMITE_INTERVALO) };
  const marcas = Array.from({ length: v.tentativas }, (_, i) => (i === 0 ? v.primeira : v.primeira + v.segunda * i));
  const total = marcas[marcas.length - 1] || 1;
  return (
    <div className="space-y-4 rounded-[var(--radius-cartao)] border border-linha bg-superficie p-4 shadow-cartao">
      <div className="inline-flex gap-1 rounded-2xl bg-fundo-2 p-1">
        {PRESETS.map((p) => {
          const ativo = p.v.primeira === v.primeira && p.v.segunda === v.segunda && p.v.tentativas === v.tentativas;
          return (
            <button key={p.nome} type="button" onClick={() => definir(p.v)} className={cn("relative min-h-10 rounded-xl px-3.5 text-sm font-medium", ativo ? "text-texto" : "text-texto-suave")}>
              {ativo && <motion.span layoutId="preset-regua" className="absolute inset-0 rounded-xl bg-superficie shadow-cartao" />}
              <span className="relative">{p.nome}</span>
            </button>
          );
        })}
      </div>
      <div className="relative mx-3 h-16">
        <div className="absolute inset-x-0 top-9 h-1 rounded-full bg-fundo-2" />
        <div className="absolute left-0 top-[30px] flex -translate-x-1/2 flex-col items-center">
          <span className="size-3 rounded-full bg-texto-fraco ring-4 ring-white" />
          <span className="mt-1 text-[11px] text-texto-fraco">parou</span>
        </div>
        {marcas.map((m, i) => (
          <motion.div
            key={i}
            className="absolute top-0 flex -translate-x-1/2 flex-col items-center"
            initial={false}
            animate={{ left: `${10 + Math.sqrt(m / total) * 90}%` }}
            transition={{ type: "spring", stiffness: 300, damping: 30 }}
          >
            <span className="mb-1.5 whitespace-nowrap text-[11px] font-semibold text-roxo tabular-nums">{minutosHumanos(m)}</span>
            <span className="flex size-5 items-center justify-center rounded-full bg-roxo text-[10px] font-bold text-white ring-4 ring-white">{i + 1}</span>
          </motion.div>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="text-sm">
          <span className="mb-1 block text-texto-suave">1ª mensagem após</span>
          <select value={v.primeira} onChange={(e) => definir({ ...v, primeira: Number(e.target.value) })} className={entradaPequena}>
            {OPCOES_1.map((o) => <option key={o} value={o}>{minutosHumanos(o)}</option>)}
          </select>
        </label>
        <label className="text-sm">
          <span className="mb-1 block text-texto-suave">Próximas a cada</span>
          <select value={v.segunda} onChange={(e) => definir({ ...v, segunda: Number(e.target.value) })} className={entradaPequena}>
            {OPCOES_2.map((o) => <option key={o} value={o}>{minutosHumanos(o)}</option>)}
          </select>
        </label>
        <label className="text-sm">
          <span className="mb-1 block text-texto-suave">No máximo</span>
          <select value={v.tentativas} onChange={(e) => definir({ ...v, tentativas: Number(e.target.value) })} className={entradaPequena}>
            {[1, 2, 3, 4, 5].map((o) => <option key={o} value={o}>{o} {o === 1 ? "tentativa" : "tentativas"}</option>)}
          </select>
        </label>
      </div>
    </div>
  );
}
