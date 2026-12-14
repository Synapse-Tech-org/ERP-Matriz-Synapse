import type { Respostas } from "./tipos";
import type { Horario } from "./padroes";

/** Mensagens do sistema (FS-06.08) já no tom escolhido em FS-05.03. */
export function horarioHumano(r: Respostas) {
  const h = r["FS-03.01"] as Horario | undefined;
  if (!h) return "de segunda a sexta, das 8h às 18h";
  const abertos = h.dias.filter((d) => d.aberto);
  if (!abertos.length) return "em horário combinado";
  const f = (x: string) => x.replace(":00", "h").replace(":30", "h30");
  const primeiro = abertos[0];
  const mesmoHorario = abertos.every((d) => d.inicio === primeiro.inicio && d.fim === primeiro.fim);
  const dias = abertos.length === 1 ? primeiro.dia.toLowerCase() : `de ${primeiro.dia.toLowerCase()} a ${abertos[abertos.length - 1].dia.toLowerCase()}`;
  return mesmoHorario ? `${dias}, das ${f(primeiro.inicio)} às ${f(primeiro.fim)}` : `${dias}, a partir das ${f(primeiro.inicio)}`;
}

export const MENSAGENS_SISTEMA = [
  { chave: "TRANSFERENCIA_PARA_ATENDENTE", titulo: "Quando passa para um atendente", icone: "RiUserShared2Line" },
  { chave: "FORA_DO_EXPEDIENTE", titulo: "Fora do horário", icone: "RiMoonLine" },
  { chave: "SEM_ATENDENTES_DISPONIVEIS", titulo: "Quando não tem ninguém disponível", icone: "RiHourglassLine" },
] as const;

export function mensagemPadrao(chave: string, r: Respostas): string {
  const tom = (r["FS-05.03"] as string) ?? "equilibrado";
  const emoji = r["FS-05.04"] === "nunca" ? "" : " 😉";
  const formal = tom === "formal";
  const proximo = tom === "proximo";
  switch (chave) {
    case "TRANSFERENCIA_PARA_ATENDENTE":
      if (formal) return "Perfeito, [nome do cliente]. A partir de agora, [nome do atendente] dará continuidade ao seu atendimento.";
      if (proximo) return `Prontinho, [nome do cliente]! A [nome do atendente] já vai continuar com você por aqui${emoji}`;
      return `Pronto, [nome do cliente]! A [nome do atendente] já vai continuar com você por aqui.${emoji}`;
    case "FORA_DO_EXPEDIENTE":
      if (formal) return "Nosso atendimento está encerrado no momento. Funcionamos [horário de atendimento]. Sua mensagem foi registrada e será respondida em breve.";
      if (proximo) return `Ah, agora a gente tá fechadinho! Funcionamos [horário de atendimento]. Mas fica tranquilo: sua mensagem já ficou com a equipe${emoji}`;
      return "Nosso atendimento está fechado agora. Funcionamos [horário de atendimento]. Sua mensagem já ficou com a equipe!";
    case "SEM_ATENDENTES_DISPONIVEIS":
      if (formal) return "No momento, todos os nossos atendentes estão ocupados. Sua mensagem está na fila e será respondida assim que possível.";
      if (proximo) return `Nossa equipe tá toda ocupada agora, mas sua mensagem já tá na fila. Já já alguém te responde${emoji}`;
      return "No momento nossa equipe está toda ocupada, mas sua mensagem já está na fila. Já já alguém te responde!";
    default:
      return "";
  }
}

export function mensagemSistema(chave: string, r: Respostas): string {
  const custom = (r["FS-06.08"] as Record<string, string> | undefined)?.[chave];
  return custom?.trim() ? custom : mensagemPadrao(chave, r);
}

/** Troca as etiquetas por valores de exemplo, para a prévia. */
export function preencherEtiquetas(t: string, r: Respostas, extra: Record<string, string> = {}) {
  const valores: Record<string, string> = {
    "nome do cliente": "Maria",
    nome: "Maria",
    "nome do atendente": "Ana",
    atendente: "Ana",
    "horário de atendimento": horarioHumano(r),
    profissional: "Dra. Ana Lima",
    horário: "14h",
    ...extra,
  };
  return t.replace(/\[([^\]]+)\]/g, (m, k: string) => valores[k] ?? m);
}

export function contraste(hex: string) {
  const c = hex.replace("#", "");
  if (c.length !== 6) return 21;
  const [r, g, b] = [0, 2, 4].map((i) => {
    const v = parseInt(c.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  const L = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return 1.05 / (L + 0.05);
}

/** Escurece a cor até ter contraste ≥ 4,5 com branco. */
export function tomLegivel(hex: string) {
  let c = hex.replace("#", "");
  if (c.length !== 6) return hex;
  for (let i = 0; i < 20 && contraste(`#${c}`) < 4.5; i++) {
    c = [0, 2, 4].map((j) => Math.round(parseInt(c.slice(j, j + 2), 16) * 0.9).toString(16).padStart(2, "0")).join("");
  }
  return `#${c}`;
}
