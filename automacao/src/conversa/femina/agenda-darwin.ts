import { FalhaIntegracao, HttpJson } from "../../followup/http.js";
import { objeto, texto } from "../json.js";
import { inicioLocal, normalizar, type AgendaClinica, type ConsultaAgenda } from "../chatbot/agenda.js";
import { AgendaDarwin, type OperacaoDarwin } from "./darwin.js";

const cpfFormatado = (cpf: string) => cpf.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/,"$1.$2.$3-$4");
const nome = (v: unknown): string => texto(v) ?? texto(objeto(v).name) ?? "";
function registros(v: unknown): Record<string,unknown>[] {
  if (Array.isArray(v)) return v.flatMap(registros);
  const r = objeto(v);
  for (const chave of ["data","body","items","schedules","results","content"]) {
    if (Array.isArray(r[chave]) || (r[chave] && typeof r[chave]==="object"))
      return registros(r[chave]);
  }
  return Object.keys(r).length ? [r] : [];
}

function lerConsulta(r: Record<string,unknown>, fuso: string): ConsultaAgenda[] {
  const id = texto(r.scheduleId ?? r.schedule_id ?? r.id);
  const dia = texto(r.startDate ?? r.scheduleDate ?? r.date ?? r.dateTime);
  const hora = texto(r.time ?? r.startTime);
  if (!id || !dia) return [];
  const inicio = hora ? inicioLocal(dia.slice(0,10),hora,fuso)
    : /(?:Z|[+-]\d{2}:\d{2})$/.test(dia) ? new Date(dia) : inicioLocal(dia.slice(0,10),dia.slice(11),fuso);
  if (!Number.isFinite(inicio.getTime())) return [];
  const estado = normalizar(nome(r.statusName ?? r.status ?? r.scheduleStatus));
  const confirmacao = normalizar(nome(r.confirmationStatus ?? objeto(r.confirmation).status));
  const confirmado = (s:string) => /^(?:confirmad[oa]|confirmed|presenca confirmada)$/.test(s);
  const profissional = objeto(r.professional ?? objeto(r.timetable).professional);
  const procedimentos = r.scheduleProcedures ?? r.schedule_procedures ?? r.insuranceProcedures;
  const relacao = objeto(Array.isArray(procedimentos) ? procedimentos[0] : null);
  const cancelamento = texto(r.canceledAt ?? r.cancelledAt ?? r.cancelationDate);
  return [{
    id,inicio:inicio.toISOString(),
    profissionalId:texto(r.professionalId ?? r.professional_id ?? profissional.id) ?? "",
    profissionalNome:nome(r.professionalName ?? r.professional_name ?? profissional),
    procedimento:nome(r.procedureName ?? r.serviceName ?? relacao.procedureName ?? relacao.procedures ?? relacao.procedure ?? r.procedure),
    status:/cancel|exclu|remov|delet/.test(estado) ? "cancelado"
      : /atendid|em atendimento|finaliz/.test(estado) ? "encerrado"
      : r.confirmed===true || confirmado(estado) || confirmado(confirmacao) ? "confirmado"
      : /marcad|agendad|scheduled/.test(estado) ? "marcado" : "desconhecido",
    ...(cancelamento && /(?:Z|[+-]\d{2}:\d{2})$/.test(cancelamento) && Number.isFinite(Date.parse(cancelamento))
      ? {canceladoEm:new Date(cancelamento).toISOString()} : {}),
  }];
}

export function adaptarDarwin(http: OperacaoDarwin, fuso: string): AgendaClinica {
  const agenda = new AgendaDarwin(http);
  const ler = async (cpf: string) => {
    let r: unknown;
    try { r = await http("GET","/api/patients/find/cpf",{consulta:{cpf:cpfFormatado(cpf)}}); }
    catch (e) { if (e instanceof FalhaIntegracao && e.status===404) return null; throw e; }
    const exatos = registros(r).filter(p=>String(p.cpf ?? "").replace(/\D/g,"")===cpf);
    if (exatos.length>1) throw new Error("DARWIN_PACIENTE_AMBIGUO");
    if (exatos[0]) {
      const telefone=texto(exatos[0].phoneNumber ?? exatos[0].phone);
      return {nome:nome(exatos[0].name ?? exatos[0].fullName),...(telefone ? {telefone} : {})};
    }
    if (registros(r).length) throw new Error("DARWIN_IDENTIFICACAO_INCONCLUSIVA");
    return null;
  };
  return {
    origem:"DARWIN", identificar:ler,
    async cadastrar(p) {
      if (await ler(p.cpf)) return;
      const numero = p.telefone.replace(/^(55\d{2})([6-9]\d{7})$/,(_m,ddd,local)=>ddd+"9"+local);
      const phoneNumber = /^55\d{11}$/.test(numero) ? "55 ("+numero.slice(2,4)+") "+numero.slice(4) : undefined;
      await http("POST","/api/patients/create",{corpo:{cpf:cpfFormatado(p.cpf),name:p.nome,...(phoneNumber ? {phoneNumber} : {})}});
      if (!await ler(p.cpf)) throw new Error("DARWIN_CADASTRO_NAO_CONFIRMADO");
    },
    horarios:(data,profissional)=>agenda.listarDia(data,profissional),
    async consultas(cpf,de,ate) {
      const r = await http("GET","/api/schedules/list/patient",{consulta:{cpf:cpfFormatado(cpf),startDate:de,endDate:ate}});
      return registros(r).flatMap(r=>lerConsulta(r,fuso));
    },
    criar:(h,cpf,convenio,procedimento)=>agenda.agendarPacienteIdentificado(h,cpf,convenio,procedimento,""),
    async confirmar(id) { await agenda.confirmar(id); },
    async cancelar(id) { await agenda.cancelar(id); },
    async remarcar(id,h,inicio) { await agenda.remarcar(id,h,inicio); },
  };
}

export function conectarDarwin(env: NodeJS.ProcessEnv, fuso: string) {
  if (env.DARWIN_HABILITADO!=="true") throw new Error("DARWIN_DESABILITADO");
  const token = env.DARWIN_TOKEN?.trim();
  const base = new URL(env.DARWIN_URL || "https://developers.darwin.med.br");
  if (base.protocol!=="https:" || base.username || base.password || !token) throw new Error("DARWIN_CONFIG_INVALIDA");
  const transportes = new Map<string,HttpJson>();
  return adaptarDarwin(async (metodo,caminho,{corpo,consulta}) => {
    let http = transportes.get(metodo);
    if (!http) {
      http = new HttpJson(10000,(url,opts)=>fetch(url,{...opts,method:metodo}));
      transportes.set(metodo,http);
    }
    const url = new URL(caminho,base);
    url.search = new URLSearchParams(consulta).toString();
    const resposta = await http.chamar(url.toString(),{Authorization:"Bearer "+token},corpo);
    const r = objeto(resposta);
    if (r.error || r.erro || r.success===false || r.sucesso===false || Number(r.statusCode)>=400)
      throw new Error("DARWIN_RECUSOU_OPERACAO");
    return resposta;
  },fuso);
}
