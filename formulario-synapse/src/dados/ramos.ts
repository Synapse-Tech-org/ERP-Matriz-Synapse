import type { Respostas } from "./tipos";

/** Tabela de exemplos por ramo (02-roteiro-de-perguntas.md, fim do documento). */

export type RamoId = "loja" | "industria" | "clinica" | "imobiliaria" | "servicos" | "outro";

export interface EtapaModelo {
  nome: string;
  gatilho: string;
}

export interface Ramo {
  id: RamoId;
  nome: string;
  icone: string;
  primeiraMensagem: string;
  outrasMensagens: string[];
  faq: string[];
  funil: EtapaModelo[];
  /** Pergunta usada nas demos de tamanho de resposta. */
  perguntaDemo: string;
}

export const RAMOS: Record<RamoId, Ramo> = {
  loja: {
    id: "loja",
    nome: "Loja / vendas",
    icone: "RiStore2Line",
    primeiraMensagem: "Boa tarde, vocês têm buffet térmico?",
    outrasMensagens: ["Qual o valor do freezer horizontal?", "Vocês entregam em Taguatinga?", "Tem na cor inox?", "Aceita PIX?"],
    faq: ["Qual o prazo de entrega?", "Vocês fazem frete?", "Aceitam cartão e PIX?", "Vocês têm loja física?"],
    funil: [
      { nome: "Novo contato", gatilho: "Assim que o cliente manda a primeira mensagem" },
      { nome: "Triagem", gatilho: "Quando a assistente está entendendo o que ele quer" },
      { nome: "Entendendo a necessidade", gatilho: "Quando um vendedor assume e começa a perguntar detalhes" },
      { nome: "Orçamento enviado", gatilho: "Quando o orçamento foi enviado ao cliente" },
      { nome: "Negociação", gatilho: "Quando o cliente começa a discutir valores ou condições" },
      { nome: "Venda", gatilho: "Quando o pagamento foi confirmado" },
      { nome: "Pós-venda", gatilho: "Depois da entrega, para garantia e satisfação" },
    ],
    perguntaDemo: "Qual o prazo de entrega?",
  },
  industria: {
    id: "industria",
    nome: "Indústria / B2B",
    icone: "RiBuilding2Line",
    primeiraMensagem: "Preciso de orçamento de 20 m² de vidro temperado 8 mm",
    outrasMensagens: ["Vocês faturam para CNPJ?", "Qual o prazo de produção?", "Fazem instalação em Goiânia?", "Tem espelho bisotado?"],
    faq: ["Qual o prazo de produção?", "Vocês atendem minha cidade?", "Faturam para CNPJ?", "Fazem instalação?"],
    funil: [
      { nome: "Novo contato", gatilho: "Assim que o cliente manda a primeira mensagem" },
      { nome: "Levantamento", gatilho: "Quando estamos colhendo medidas e especificações" },
      { nome: "Orçamento", gatilho: "Quando o orçamento foi enviado" },
      { nome: "Negociação", gatilho: "Quando o cliente discute preço, prazo ou condições" },
      { nome: "Pedido fechado", gatilho: "Quando o pedido foi confirmado e faturado" },
      { nome: "Produção/Entrega", gatilho: "Enquanto o pedido está sendo produzido ou entregue" },
      { nome: "Pós-venda", gatilho: "Depois da entrega, para garantia e novos pedidos" },
    ],
    perguntaDemo: "Qual o prazo de produção?",
  },
  clinica: {
    id: "clinica",
    nome: "Clínica / saúde",
    icone: "RiStethoscopeLine",
    primeiraMensagem: "Oi, queria marcar uma consulta com a Dra. Ana",
    outrasMensagens: ["Vocês aceitam Unimed?", "Quanto custa a consulta particular?", "Tem horário sábado?", "Preciso de jejum para o exame?"],
    faq: ["Vocês aceitam convênio?", "Qual o valor da consulta?", "Onde fica a clínica?", "Quanto tempo dura a consulta?"],
    funil: [
      { nome: "Novo contato", gatilho: "Assim que o paciente manda a primeira mensagem" },
      { nome: "Agendamento", gatilho: "Quando estamos procurando um horário" },
      { nome: "Agendado", gatilho: "Quando a consulta foi marcada" },
      { nome: "Confirmado", gatilho: "Quando o paciente confirmou presença" },
      { nome: "Atendido", gatilho: "Depois que a consulta aconteceu" },
      { nome: "Retorno", gatilho: "Quando o paciente precisa voltar" },
    ],
    perguntaDemo: "Quanto tempo dura a consulta?",
  },
  imobiliaria: {
    id: "imobiliaria",
    nome: "Imobiliária",
    icone: "RiHome4Line",
    primeiraMensagem: "Tenho interesse no apartamento do anúncio",
    outrasMensagens: ["Aceita financiamento?", "Qual o valor do condomínio?", "Posso visitar no sábado?", "Aceita carro na troca?"],
    faq: ["Aceita financiamento?", "Qual o valor do condomínio?", "Posso visitar o imóvel?", "Aceita permuta?"],
    funil: [
      { nome: "Novo contato", gatilho: "Assim que o cliente manda a primeira mensagem" },
      { nome: "Qualificação", gatilho: "Quando estamos entendendo perfil, renda e região" },
      { nome: "Visita agendada", gatilho: "Quando a visita ao imóvel foi marcada" },
      { nome: "Proposta", gatilho: "Quando o cliente fez uma proposta" },
      { nome: "Fechamento", gatilho: "Quando o contrato foi assinado" },
      { nome: "Pós-venda", gatilho: "Depois da entrega das chaves" },
    ],
    perguntaDemo: "Qual o valor do condomínio?",
  },
  servicos: {
    id: "servicos",
    nome: "Prestação de serviços",
    icone: "RiToolsLine",
    primeiraMensagem: "Vocês fazem manutenção de ar-condicionado?",
    outrasMensagens: ["Atendem no Guará?", "Quanto custa a visita técnica?", "Tem garantia o serviço?", "Consegue vir amanhã?"],
    faq: ["Vocês atendem minha região?", "Tem garantia?", "Quanto custa a visita?", "Qual o prazo?"],
    funil: [
      { nome: "Novo contato", gatilho: "Assim que o cliente manda a primeira mensagem" },
      { nome: "Diagnóstico", gatilho: "Quando estamos entendendo o problema" },
      { nome: "Orçamento", gatilho: "Quando o orçamento foi enviado" },
      { nome: "Aprovado", gatilho: "Quando o cliente aprovou o orçamento" },
      { nome: "Execução", gatilho: "Enquanto o serviço está sendo feito" },
      { nome: "Pós-serviço", gatilho: "Depois do serviço, para garantia e avaliação" },
    ],
    perguntaDemo: "Qual o prazo para o serviço?",
  },
  outro: {
    id: "outro",
    nome: "Outro",
    icone: "RiApps2Line",
    primeiraMensagem: "Olá, gostaria de mais informações",
    outrasMensagens: ["Qual o valor?", "Vocês atendem minha cidade?", "Qual o horário de vocês?", "Aceita PIX?"],
    faq: ["Qual o horário de atendimento?", "Onde vocês ficam?", "Quais as formas de pagamento?", "Qual o prazo?"],
    funil: [
      { nome: "Novo contato", gatilho: "Assim que o cliente manda a primeira mensagem" },
      { nome: "Triagem", gatilho: "Quando a assistente está entendendo o que ele quer" },
      { nome: "Proposta", gatilho: "Quando a proposta foi enviada" },
      { nome: "Negociação", gatilho: "Quando o cliente discute valores ou condições" },
      { nome: "Fechado", gatilho: "Quando o negócio foi fechado" },
      { nome: "Pós-venda", gatilho: "Depois da entrega" },
    ],
    perguntaDemo: "Qual o prazo?",
  },
};

export function ramoDe(r: Respostas): Ramo {
  const id = r["FS-00.04"] as RamoId | undefined;
  return RAMOS[id ?? "loja"] ?? RAMOS.loja;
}

export function ehClinica(r: Respostas) {
  return r["FS-00.04"] === "clinica";
}

/** Nome que a assistente usa ao falar da empresa: nome fantasia > razão social > exemplo. */
export function nomeEmpresa(r: Respostas): string {
  const fantasia = (r["FS-00.02.fantasia"] as string | undefined)?.trim();
  const nome = (r["FS-00.02"] as string | undefined)?.trim();
  return fantasia || nome || "Sua Empresa";
}

export function nomeAssistente(r: Respostas): string {
  if (r["FS-05.02"] === "nome") {
    const n = (r["FS-05.02.nome"] as string | undefined)?.trim();
    if (n) return n;
  }
  return "Assistente virtual";
}

/** Saudação da assistente montada com tom, emojis e cumprimento por horário. */
export function saudacao(r: Respostas, periodo: "manha" | "tarde" | "noite" = "manha"): string {
  const custom = (r["FS-05.05.texto"] as string | undefined)?.trim();
  if (custom) return custom;
  const empresa = nomeEmpresa(r);
  const tom = (r["FS-05.03"] as string) ?? "equilibrado";
  const emojis = (r["FS-05.04"] as string) ?? "moderacao";
  const porHorario = r["FS-05.05"] !== false;
  const temNome = r["FS-05.02"] === "nome";
  const quem = temNome ? `Sou a ${nomeAssistente(r)}, assistente virtual,` : "Sou a assistente virtual";
  const cumprimento = porHorario ? { manha: "Bom dia", tarde: "Boa tarde", noite: "Boa noite" }[periodo] : "Olá";

  if (tom === "formal") {
    return `${cumprimento}. Seja bem-vindo à ${empresa}. ${quem} e estou à disposição para ajudá-lo. Em que posso ser útil?`;
  }
  if (tom === "proximo") {
    const oi = porHorario ? `${cumprimento}a!` : "Oii!";
    const emoji = emojis === "nunca" ? "" : " 😊";
    return `${oi}${emoji} Que bom ter você aqui na ${empresa}! ${quem} e vou cuidar de você. Me conta, o que você está procurando?`;
  }
  const extra = emojis === "vontade" ? " 👋" : "";
  return `${cumprimento}!${extra} Bem-vindo à ${empresa}. ${quem} e vou te ajudar por aqui. O que você procura hoje?`;
}
