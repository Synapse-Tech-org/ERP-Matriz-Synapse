import type { Campo, Respostas } from "./tipos";
import { CAPITULOS } from "./perguntas";
import { ramoDe } from "./ramos";

/** Valores estruturados dos componentes especiais. */

export interface Setor {
  nome: string;
  icone: string;
  ativo: boolean;
  pessoas: number;
  procuram: string;
  sugestao: string;
}

export interface DiaSemana {
  dia: string;
  curto: string;
  aberto: boolean;
  inicio: string;
  fim: string;
}

export interface Horario {
  dias: DiaSemana[];
  almoco: boolean;
  almocoInicio: string;
  almocoFim: string;
}

export interface Pessoa {
  nome: string;
  whatsapp: string;
  setor?: string;
}

export interface Gestao {
  gestor: Pessoa;
  subgestor: Pessoa | null;
  atendentes: Pessoa[];
}

export interface Etapa {
  id: string;
  nome: string;
  gatilho: string;
}

export interface ItemFaq {
  pergunta: string;
  resposta: string;
}

export interface Regua {
  primeira: number; // minutos
  segunda: number; // minutos
  tentativas: number;
}

export interface MensagemSistema {
  chave: string;
  titulo: string;
  texto: string;
  editando?: boolean;
}

export interface Arquivos {
  arquivos: string[];
  depois: boolean;
}

export const SETORES_SUGERIDOS: Omit<Setor, "ativo" | "pessoas" | "procuram">[] = [
  { nome: "Vendas", icone: "RiShoppingCart2Line", sugestao: "orçamento, preço, disponibilidade de produto" },
  { nome: "Suporte / Assistência técnica", icone: "RiCustomerService2Line", sugestao: "defeito, garantia, manutenção" },
  { nome: "Financeiro / Cobrança", icone: "RiMoneyDollarCircleLine", sugestao: "boleto, nota fiscal, segunda via" },
  { nome: "Pós-venda / SAC", icone: "RiHeartLine", sugestao: "troca, reclamação, acompanhamento" },
  { nome: "Agendamento", icone: "RiCalendarLine", sugestao: "marcar, remarcar, horário disponível" },
  { nome: "Orçamentos", icone: "RiFileList2Line", sugestao: "cotação, medidas, projeto" },
  { nome: "Compras / Fornecedores", icone: "RiTruckLine", sugestao: "fornecedor, proposta comercial" },
  { nome: "Administrativo / RH", icone: "RiBriefcaseLine", sugestao: "currículo, vaga, documentos" },
  { nome: "Diretoria", icone: "RiVipCrownLine", sugestao: "parcerias, assuntos estratégicos" },
];

const DIAS = [
  ["Segunda", "Seg"],
  ["Terça", "Ter"],
  ["Quarta", "Qua"],
  ["Quinta", "Qui"],
  ["Sexta", "Sex"],
  ["Sábado", "Sáb"],
  ["Domingo", "Dom"],
] as const;

export const COLUNAS_ITENS = [
  "Preços",
  "Estoque/disponibilidade",
  "Prazo de entrega",
  "Formas de pagamento",
  "Endereço e horário",
  "Marcas/produtos que vendem",
  "Promoções",
  "Agendar visita/consulta",
  "Status de pedido",
];

function padraoEspecial(componente: string, id: string, r: Respostas): unknown {
  switch (componente) {
    case "setores":
      return SETORES_SUGERIDOS.map((s, i) => ({ ...s, ativo: i < 2, pessoas: i === 0 ? 3 : i === 1 ? 2 : 1, procuram: "" }));
    case "semana":
      return {
        dias: DIAS.map(([dia, curto], i) => ({ dia, curto, aberto: i < 5, inicio: "08:00", fim: "18:00" })),
        almoco: false,
        almocoInicio: "12:00",
        almocoFim: "13:00",
      } satisfies Horario;
    case "pessoas":
      return {
        gestor: { nome: (r["FS-00.03.nome"] as string) ?? "", whatsapp: (r["FS-00.03.whatsapp"] as string) ?? "" },
        subgestor: null,
        atendentes: [],
      } satisfies Gestao;
    case "funil":
      return ramoDe(r).funil.map((e, i) => ({ id: `e${i}`, nome: e.nome, gatilho: e.gatilho }));
    case "gatilhos":
      return undefined; // os gatilhos vivem dentro das etapas (FS-07.01)
    case "faq":
      return ramoDe(r).faq.map((pergunta) => ({ pergunta, resposta: "" }));
    case "bolhas":
      return ["", "", "", "", ""];
    case "colunas":
      return { pode: COLUNAS_ITENS.filter((c) => c !== "Preços" && c !== "Estoque/disponibilidade"), equipe: ["Preços", "Estoque/disponibilidade"] };
    case "cor":
      return "#B4232F";
    case "sidebar":
      return "escura";
    case "regua":
      return { primeira: 15, segunda: 120, tentativas: 3 } satisfies Regua;
    case "volume":
      return { dia: 20, mes: 440 };
    case "mensagens":
      return undefined; // gerado a partir do tom (ver mensagensSistema)
    case "lista":
      return id === "FS-05.02.nome" ? "" : [];
    case "profissionais":
      return [{ nome: "", especialidade: "" }];
    case "tipos-consulta":
      return [{ nome: "", orientacao: "" }];
    default:
      return undefined;
  }
}

export function padraoDoCampo(campo: Campo, r: Respostas): unknown {
  switch (campo.tipo) {
    case "opcoes":
    case "segmentado": {
      if (campo.id === "FS-02.02") {
        const n = (r["FS-02.01"] as number | undefined) ?? 5;
        return n <= 4 ? "nao" : "sim";
      }
      return campo.opcoes.find((o) => o.recomendado)?.valor;
    }
    case "interruptor":
      return campo.padrao;
    case "deslizante":
      return campo.padrao;
    case "chips":
      return campo.padrao ?? [];
    case "texto":
      return typeof campo.padrao === "function" ? campo.padrao(r) : campo.padrao;
    case "arquivo":
      return { arquivos: [], depois: false } satisfies Arquivos;
    case "especial":
      return padraoEspecial(campo.componente, campo.id, r);
    default:
      return undefined;
  }
}

const TODOS_OS_CAMPOS: Campo[] = CAPITULOS.flatMap((c) => c.perguntas.flatMap((p) => p.campos));

/** Respostas + padrões recomendados. É o que a prévia e as condições enxergam. */
export function comPadroes(r: Respostas): Respostas {
  // duas passadas: alguns padrões dependem de outros (ex.: FS-02.02 depende de FS-02.01)
  const base: Respostas = { ...r };
  for (const campo of TODOS_OS_CAMPOS) {
    if (base[campo.id] === undefined) {
      const v = padraoDoCampo(campo, base);
      if (v !== undefined) base[campo.id] = v;
    }
  }
  return base;
}

export function valorDe<T = unknown>(r: Respostas, campo: Campo): T {
  return (r[campo.id] ?? padraoDoCampo(campo, r)) as T;
}

export function minutosHumanos(m: number) {
  if (m < 60) return `${m} min`;
  if (m < 1440) return `${Math.round(m / 60)} h`;
  const d = Math.round(m / 1440);
  return d === 1 ? "1 dia" : `${d} dias`;
}
