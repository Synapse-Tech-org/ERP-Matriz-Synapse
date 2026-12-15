import type { Campo, Capitulo, Pergunta, Respostas } from "./tipos";
import { CAPITULOS } from "./perguntas";
import { valorDe, type Arquivos, type Gestao, type ItemFaq, type Setor } from "./padroes";

/** Passos do formulário: abertura → (capa → perguntas → fechamento) × capítulos → revisão → enviado. */
export type Passo =
  | { tipo: "abertura"; chave: "abertura" }
  | { tipo: "capa"; chave: string; capitulo: Capitulo }
  | { tipo: "pergunta"; chave: string; capitulo: Capitulo; pergunta: Pergunta; indice: number; total: number }
  | { tipo: "fim"; chave: string; capitulo: Capitulo }
  | { tipo: "revisao"; chave: "revisao" }
  | { tipo: "enviado"; chave: "enviado" };

export const texto = (t: string | ((r: Respostas) => string) | undefined, r: Respostas) =>
  typeof t === "function" ? t(r) : (t ?? "");

export function capitulosVisiveis(r: Respostas) {
  return CAPITULOS.filter((c) => !c.quando || c.quando(r));
}

export function perguntasVisiveis(c: Capitulo, r: Respostas) {
  return c.perguntas.filter((p) => !p.quando || p.quando(r));
}

export function camposVisiveis(p: Pergunta, r: Respostas) {
  return p.campos.filter((c) => !c.quando || c.quando(r));
}

export function montarPassos(r: Respostas): Passo[] {
  const passos: Passo[] = [{ tipo: "abertura", chave: "abertura" }];
  for (const capitulo of capitulosVisiveis(r)) {
    const perguntas = perguntasVisiveis(capitulo, r);
    passos.push({ tipo: "capa", chave: `capa:${capitulo.id}`, capitulo });
    perguntas.forEach((pergunta, indice) =>
      passos.push({ tipo: "pergunta", chave: `q:${pergunta.codigo}`, capitulo, pergunta, indice, total: perguntas.length }),
    );
    if (capitulo.microfrase) passos.push({ tipo: "fim", chave: `fim:${capitulo.id}`, capitulo });
  }
  passos.push({ tipo: "revisao", chave: "revisao" }, { tipo: "enviado", chave: "enviado" });
  return passos;
}

const vazio = (s: unknown) => typeof s !== "string" || s.trim() === "";

/** Um campo obrigatório está respondido? */
function campoRespondido(campo: Campo, r: Respostas): boolean {
  const v = valorDe(r, campo);
  switch (campo.tipo) {
    case "texto":
      return !vazio(v);
    case "chips":
      return Array.isArray(v) && v.length > 0;
    case "opcoes":
    case "segmentado":
      return v !== undefined && v !== null && v !== "";
    case "arquivo": {
      const a = v as Arquivos;
      return a.depois || a.arquivos.length >= (campo.meta ?? 1);
    }
    case "especial":
      switch (campo.componente) {
        case "setores":
          return (v as Setor[]).some((s) => s.ativo);
        case "pessoas":
          return !vazio((v as Gestao).gestor.nome);
        case "faq":
          return (v as ItemFaq[]).filter((f) => !vazio(f.pergunta) && !vazio(f.resposta)).length >= 5;
        case "bolhas":
          return (v as string[]).filter((b) => !vazio(b)).length >= 5;
        case "lista":
          return Array.isArray(v) ? v.some((x) => !vazio(x)) : !vazio(v);
        case "profissionais":
          return (v as { nome: string }[]).some((p) => !vazio(p.nome));
        case "tipos-consulta":
          return (v as { nome: string }[]).some((p) => !vazio(p.nome));
        case "funil":
          return (v as unknown[]).length >= 2;
        default:
          return true;
      }
    default:
      return true;
  }
}

/** Mensagem gentil quando falta algo (UI-05). `null` = pode seguir. */
export function validar(p: Pergunta, r: Respostas): string | null {
  if (!p.obrigatoria) return null;
  if (p.enviarDepois && r[`${p.codigo}.depois`] === true) return null;
  for (const campo of camposVisiveis(p, r)) {
    if (campo.opcional || campo.tipo === "nota" || campo.tipo === "interruptor" || campo.tipo === "deslizante") continue;
    if (!campoRespondido(campo, r)) {
      if (campo.tipo === "especial" && campo.componente === "faq") return "Faltam algumas: com 5 perguntas respondidas ela já se vira bem 🙂";
      if (campo.tipo === "especial" && campo.componente === "bolhas") return "Escreva as 5 mensagens, do jeitinho que o cliente manda 🙂";
      if (campo.tipo === "arquivo") return "Envie os 3 atendimentos ou marque que vai mandar pelo WhatsApp 🙂";
      return "Essa a gente precisa saber 🙂";
    }
  }
  return null;
}

/** Resumo legível de uma pergunta, para a revisão. */
export function resumoDaPergunta(p: Pergunta, r: Respostas): string {
  const partes: string[] = [];
  if (p.enviarDepois && r[`${p.codigo}.depois`] === true) return "Vai mandar depois pelo WhatsApp";
  for (const campo of camposVisiveis(p, r)) {
    const v = valorDe(r, campo);
    switch (campo.tipo) {
      case "texto":
        if (!vazio(v)) partes.push(String(v));
        break;
      case "opcoes":
      case "segmentado": {
        const o = campo.opcoes.find((x) => x.valor === v);
        if (o) partes.push(texto(o.titulo, r));
        break;
      }
      case "chips":
        if (Array.isArray(v) && v.length) partes.push((v as string[]).join(" · "));
        break;
      case "interruptor":
        partes.push(`${texto(campo.rotulo, r)}: ${v ? "sim" : "não"}`);
        break;
      case "deslizante":
        partes.push(campo.formatar(v as number));
        break;
      case "arquivo": {
        const a = v as Arquivos;
        if (a.arquivos.length) partes.push(`${a.arquivos.length} arquivo(s)`);
        else if (a.depois) partes.push("Vai mandar depois");
        break;
      }
      case "especial":
        partes.push(resumoEspecial(campo.componente, v));
        break;
    }
  }
  return partes.filter(Boolean).join(" — ") || "Sem resposta";
}

function resumoEspecial(componente: string, v: unknown): string {
  switch (componente) {
    case "setores":
      return (v as Setor[]).filter((s) => s.ativo).map((s) => s.nome).join(" · ");
    case "semana": {
      const h = v as { dias: { curto: string; aberto: boolean; inicio: string; fim: string }[] };
      const abertos = h.dias.filter((d) => d.aberto);
      return abertos.length ? abertos.map((d) => `${d.curto} ${d.inicio}–${d.fim}`).join(" · ") : "Fechado todos os dias";
    }
    case "pessoas": {
      const g = v as Gestao;
      return [g.gestor.nome && `Gestor(a): ${g.gestor.nome}`, g.subgestor?.nome && `Subgestor(a): ${g.subgestor.nome}`, g.atendentes.length ? `${g.atendentes.length} atendente(s)` : ""]
        .filter(Boolean)
        .join(" · ");
    }
    case "funil":
      return (v as { nome: string }[]).map((e) => e.nome).join(" → ");
    case "faq":
      return `${(v as ItemFaq[]).filter((f) => f.resposta.trim()).length} perguntas respondidas`;
    case "bolhas":
      return (v as string[]).filter((b) => b.trim()).map((b) => `“${b}”`).join(" ");
    case "detalhe-integracoes":
      return Object.entries((v as Record<string, string> | undefined) ?? {}).filter(([, t]) => t.trim()).map(([k, t]) => `${k}: ${t}`).join(" · ");
    case "lista":
      return Array.isArray(v) ? (v as string[]).filter((x) => x.trim()).join(" · ") : String(v ?? "");
    case "colunas": {
      const c = v as { pode: string[]; equipe: string[] };
      return `Pode falar: ${c.pode.join(", ")}. Com a equipe: ${c.equipe.join(", ") || "nada"}`;
    }
    case "cor":
      return String(v);
    case "sidebar":
      return v === "clara" ? "Barra lateral clara" : "Barra lateral escura";
    case "regua": {
      const g = v as { primeira: number; segunda: number; tentativas: number };
      return `${g.tentativas} lembretes`;
    }
    case "volume": {
      const g = v as { dia: number; mes: number };
      return `~${g.dia} por dia · ~${g.mes} por mês`;
    }
    case "profissionais":
      return (v as { nome: string; especialidade: string }[]).filter((p) => p.nome).map((p) => `${p.nome}${p.especialidade ? ` · ${p.especialidade}` : ""}`).join(", ");
    case "tipos-consulta":
      return (v as { nome: string }[]).filter((p) => p.nome).map((p) => p.nome).join(", ");
    default:
      return "";
  }
}
