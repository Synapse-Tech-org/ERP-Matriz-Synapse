import { normalizarFala } from "../diagnostico-turno.js";
import { objeto, texto } from "../json.js";

const cpfCandidato = /(?<!\d)(?:\d{3}[.\s]?\d{3}[.\s]?\d{3}[-\s]?\d{2})(?!\d)/g;
const marcacao = "[documento omitido]";
const palavrasGenericas = new Set(("a o as os um uma uns umas de da do das dos e ou pra para por que quem qual queria quero quer gostaria tenho tem ter comprar compra adquirir adquiriria adquirindo venda vendas vender saber gostaria preciso precisando precisar necessito produto produtos item itens equipamento equipamentos coisa coisas algo algum alguma alguns algumas novo nova interesse interesado interessado interessada informacao informacoes suporte ajuda ajudar humano atendente pessoa falar conversa conversar falar atendimento atendimentos problema problemas servico servicos precisar meu minha meus minhas me ja sim nao cpf cliente entendido entendi bom boa dia tarde noite olá ola oi").split(" "));

function cpfValido(cpf: string) {
  if (!/^\d{11}$/.test(cpf) || /^(\d)\1+$/.test(cpf)) return false;
  for (const tamanho of [9,10]) {
    const soma = Array.from(cpf.slice(0,tamanho), (n,i) => Number(n)*(tamanho+1-i)).reduce((a,b)=>a+b,0);
    if ((soma*10%11)%10 !== Number(cpf[tamanho])) return false;
  }
  return true;
}

export function omitirCpf(s: string) { return s.replace(cpfCandidato,marcacao); }

export function prepararJornadaConsultiva(mensagem: string, historico: unknown[]) {
  const cpfNesteTurno = [...mensagem.matchAll(cpfCandidato)].some(m => cpfValido(m[0].replace(/\D/g,"")));
  const cpfInformado = cpfNesteTurno || historico.some(bruto => {
    const m = objeto(bruto);
    return m.type==="human" && m.cpfInformado===true;
  });
  const falaAtual = omitirCpf(mensagem);
  const memoria = historico.map(bruto => {
    const m = objeto(bruto);
    const conteudo = texto(m.content ?? objeto(m.data).content);
    return conteudo ? {type:m.type,content:omitirCpf(conteudo)} : bruto;
  });
  const falas = [...memoria.filter(bruto => objeto(bruto).type==="human")
    .map(bruto => objeto(bruto).content).filter((s): s is string => typeof s==="string"),falaAtual]
    .map(normalizarFala);
  const conferirNecessidade = (evidencia: unknown) => {
    if (typeof evidencia!=="string" || evidencia.length>180) return false;
    const frase = normalizarFala(evidencia);
    return frase.split(" ").some(p => /^[\p{L}]{2,}$/u.test(p) && !palavrasGenericas.has(p)) &&
      !/\b(documento omitido|audio transcrito|nao foi possivel ler)\b/.test(frase) &&
      falas.some(f => (" "+f+" ").includes(" "+frase+" "));
  };
  return { cpfInformado, cpfNesteTurno, falaAtual, memoria, conferirNecessidade };
}

export const instrucoesConsultivas = (cpfInformado: boolean) => [
  "Fluxo obrigatorio da Disbrel: nao use nome proprio para se apresentar.",
  "Na saudacao sem pedido, pergunte uma unica vez se a pessoa quer comprar ou precisa de suporte. Nao acrescente 'Como posso ajudar?'.",
  "Em pedido generico, primeiro pergunte qual equipamento, produto ou necessidade concreta. Em suporte, pergunte sobre qual produto ou problema.",
  "Quando entender a necessidade, pergunte o CPF para seguir com o atendimento. Esta e a unica excecao a regra de nao pedir documentos.",
  "Nao repita o CPF, nao peca de novo se o sistema confirmou recebimento e nao afirme que foi salvo no cadastro.",
  "Somente transfira quando a necessidade estiver especificada pelo cliente e o sistema confirmar que o CPF foi informado.",
  "Para acionar a ferramenta, inclua em necessidade um trecho literal da fala do cliente que identifica o produto ou problema, sem dados pessoais.",
  cpfInformado ? "CPF informado e validado para este atendimento." : "CPF valido ainda nao informado neste atendimento.",
].join("\n");

export type JornadaConsultiva = ReturnType<typeof prepararJornadaConsultiva>;
