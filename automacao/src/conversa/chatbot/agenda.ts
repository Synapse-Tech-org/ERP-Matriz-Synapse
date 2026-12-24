export interface HorarioAgenda {
  data: string; inicio: string; fim: string; grade: string; profissional: string;
}

export interface PacienteAgenda {
  cpf: string; nome: string; telefone: string;
}

export interface ConsultaAgenda {
  id: string;
  inicio: string;
  profissionalId: string;
  profissionalNome: string;
  procedimento: string;
  status: "marcado" | "confirmado" | "cancelado" | "encerrado" | "desconhecido";
  canceladoEm?: string;
}

export interface AgendaClinica {
  readonly origem: string;
  identificar(cpf: string): Promise<{ nome: string; telefone?:string } | null>;
  cadastrar(paciente: PacienteAgenda): Promise<void>;
  horarios(data: string, profissional: string): Promise<HorarioAgenda[]>;
  consultas(cpf: string, de: string, ate: string): Promise<ConsultaAgenda[]>;
  criar(horario: HorarioAgenda, cpf: string, convenio: string, procedimento: string): Promise<string>;
  confirmar(id: string): Promise<void>;
  cancelar(id: string): Promise<void>;
  remarcar(id: string, horario: HorarioAgenda, inicio: Date): Promise<void>;
}

export const normalizar = (valor: string) => valor.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
export function telefoneLocal(valor:string) {
  const numero=valor.replace(/\D/g,"");
  const local=/^55\d{10,11}$/.test(numero) ? numero.slice(2) : numero;
  return local.replace(/^(\d{2})9(\d{8})$/,"$1$2");
}
export function cpfValido(valor: string) {
  const cpf = valor.trim().replace(/[.\-\s]/g, "");
  if (!/^\d{11}$/.test(cpf) || /^(\d)\1+$/.test(cpf)) return null;
  for (const tamanho of [9,10]) {
    const soma = [...cpf.slice(0,tamanho)].reduce((s,n,i)=>s+Number(n)*(tamanho+1-i),0);
    if (Number(cpf[tamanho]) !== (soma*10)%11%10) return null;
  }
  return cpf;
}

export function dataLocal(data: Date, fuso: string) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA",{timeZone:fuso,year:"numeric",month:"2-digit",day:"2-digit"})
    .formatToParts(data).map(i=>[i.type,i.value]));
  return p.year+"-"+p.month+"-"+p.day;
}

export function inicioLocal(data: string, hora: string, fuso: string) {
  const iso = data+"T"+hora.slice(0,5)+":00";
  const inicio = Date.parse(iso+"Z");
  if (!Number.isFinite(inicio)) throw new Error("AGENDA_DATA_INVALIDA");
  const formato = new Intl.DateTimeFormat("en-US",{timeZone:fuso,timeZoneName:"longOffset"});
  const montar = (t: number) => new Date(iso+(formato.formatToParts(new Date(t))
    .find(p=>p.type==="timeZoneName")?.value.slice(3)||"Z"));
  return montar(montar(inicio).getTime());
}

export function formatarConsulta(inicio: string, fuso: string) {
  const data = new Date(inicio);
  const opcoes = {timeZone:fuso} as const;
  return {data:new Intl.DateTimeFormat("pt-BR",opcoes).format(data),
    hora:new Intl.DateTimeFormat("pt-BR",{...opcoes,hour:"2-digit",minute:"2-digit"}).format(data),
    dia_semana:new Intl.DateTimeFormat("pt-BR",{...opcoes,weekday:"long"}).format(data)};
}
