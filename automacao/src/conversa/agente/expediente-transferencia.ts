import { calendario, dentroDoExpediente, type Expediente } from "../../sistematicas/regras.js";
import type { ParametrosConversa } from "./comandos.js";

type Faq = readonly {pergunta:string;resposta:string}[];
const normalizar = (s:string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
const hora = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const dias = ["dom","seg","ter","qua","qui","sex","sab"] as const;

function extrairFaixas(resposta:string):Expediente[] {
  const periodos:Expediente[] = [];
  for (const parte of normalizar(resposta).split(/[,;\n.]|\be (?=sabado|domingo)/)) {
    if (/fechad[oa]s?/.test(parte)) continue;
    const dias = /segunda.*sexta/.test(parte) ? [1,2,3,4,5] :
      /sabado/.test(parte) ? [6] : /domingo/.test(parte) ? [0] : [];
    const horas = [...parte.matchAll(/\b(\d{1,2})(?::(\d{2})|h(\d{2})?)?\b/g)]
      .map(m=>m[1]!.padStart(2,"0")+":"+(m[2]??m[3]??"00"));
    const [inicio,fim] = horas;
    if (dias.length && inicio && fim && hora.test(inicio) && hora.test(fim) && inicio<fim)
      for (const dia of dias) periodos.push({dia,inicio,fim});
  }
  return periodos;
}

function horarioDaFaq(faq:Faq) {
  // Nao confundir horario de instalacao, entrega ou visita com expediente da equipe.
  const candidatos = faq.map(f=>({...f,titulo:normalizar(f.pergunta)}))
    .filter(f=>/\b(horario|expediente)\b/.test(f.titulo))
    .filter(f=>!(/\b(entreg[as]|instalacao|visita|agendamento|feriado)\b/.test(f.titulo)))
    .sort((a,b)=>Number(/atendimento|funcionamento|expediente/.test(b.titulo))-
      Number(/atendimento|funcionamento|expediente/.test(a.titulo)));
  for (const f of candidatos) {
    const periodos = extrairFaixas(f.resposta);
    if (periodos.length) return {periodos,texto:f.resposta};
  }
  return null;
}

export function lerExpedienteFaq(faq:Faq) { return horarioDaFaq(faq)?.periodos ?? []; }

export function lerExpedienteCrm(parametros:ParametrosConversa) {
  const prefixo = "alerta.horario_cliente.";
  const valores = new Map(parametros.filter(p=>typeof p.chave==="string" && p.chave.startsWith(prefixo))
    .map(p=>[String(p.chave).slice(prefixo.length),String(p.valor).trim().toLowerCase()]));
  const padrao = faixa(valores.get("inicio"),valores.get("fim"));
  const periodos:Expediente[] = [];
  for (const [dia,sigla] of dias.entries()) {
    const v = valores.get(sigla);
    if (v==="fechado") continue;
    const partes = v?.match(/^(\d\d:\d\d)-(\d\d:\d\d)$/);
    const janela = faixa(partes?.[1],partes?.[2]) ?? padrao;
    if (!janela) return null;
    periodos.push({dia,...janela});
  }
  // Lista vazia com sete dias fechados tambem e uma configuracao valida.
  return periodos;
}

function faixa(inicio:string|undefined,fim:string|undefined) {
  return inicio && fim && hora.test(inicio) && hora.test(fim) && inicio<fim ? {inicio,fim} : null;
}

export function decidirExpediente(agora:Date,fuso:string,parametros:ParametrosConversa,faq:Faq) {
  const crm = lerExpedienteCrm(parametros);
  const legado = crm===null ? horarioDaFaq(faq) : null;
  const periodos = crm ?? legado?.periodos;
  const fonte = crm!==null ? "CRM" : legado ? "FAQ" : "NAO_CONFIGURADO";
  const texto = crm!==null ? (crm.map(p=>`${dias[p.dia]} ${p.inicio}-${p.fim}`).join("; ") || "Fechado todos os dias")
    : legado?.texto ?? "";
  return { fonte, texto, aberto:periodos ? dentroDoExpediente(calendario(agora,fuso),periodos) : null,
    retorno:periodos ? retornoExpediente(agora,fuso,periodos) : null };
}

export function retornoExpediente(agora:Date,fuso:string,periodos:Expediente[]) {
  const atual = calendario(agora,fuso);
  if (!periodos.length || dentroDoExpediente(atual,periodos)) return null;
  const data = Date.parse(atual.data+"T00:00:00Z");
  const horaMs = (h:string) => (Number(h.slice(0,2))*60+Number(h.slice(3)))*60_000;
  for (let deslocamento=0;deslocamento<8;deslocamento++) {
    const dia = new Date(data+deslocamento*86_400_000);
    const faixas = periodos.filter(p=>p.dia===dia.getUTCDay()).sort((a,b)=>a.inicio.localeCompare(b.inicio));
    for (const faixa of faixas) {
      const alvo = dia.getTime()+horaMs(faixa.inicio);
      let instante = alvo;
      for (let ajuste=0;ajuste<3;ajuste++) {
        const local = calendario(new Date(instante),fuso);
        instante += alvo-(Date.parse(local.data+"T00:00:00Z")+horaMs(local.hora));
      }
      if (instante>agora.getTime()) return new Date(instante+5*60_000);
    }
  }
  return null;
}
