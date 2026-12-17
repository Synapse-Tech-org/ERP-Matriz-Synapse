import type { Pool, PoolClient } from "pg";
import { objeto, texto } from "../json.js";

export interface OpcaoChatbot { id: string; titulo: string }
export interface ProfissionalChatbot extends OpcaoChatbot { convenios: string[] }
export interface ServicoChatbot extends OpcaoChatbot {
  acao: "agendar" | "humano" | "confirmar" | "cancelar" | "remarcar" | "encerrar";
  procedimento?: string;
  profissionais: ProfissionalChatbot[];
  atendenteId?: string;
  setorId?: string;
}

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const escolhas = (v: unknown) => Array.isArray(v) ? v : [];
function lista<T>(v: unknown, converter: (r: Record<string,unknown>) => T & OpcaoChatbot) {
  const itens = escolhas(v).map(item=>converter(objeto(item)));
  if (!itens.length || itens.length>10 || new Set(itens.map(i=>i.id)).size!==itens.length)
    throw new Error("CHATBOT_CATALOGO_INVALIDO");
  return itens;
}
function opcao(r: Record<string,unknown>) {
  const id = texto(r.id), titulo = texto(r.titulo);
  if (!id || !/^[\w-]{1,80}$/.test(id) || !titulo || [...titulo].length>24)
    throw new Error("CHATBOT_OPCAO_INVALIDA");
  return {id,titulo};
}
function servico(r: Record<string,unknown>): ServicoChatbot {
  const {acao} = r;
  if (acao!=="agendar" && acao!=="humano" && acao!=="confirmar" && acao!=="cancelar" &&
      acao!=="remarcar" && acao!=="encerrar") throw new Error("CHATBOT_ACAO_INVALIDA");
  const atendenteId = texto(r.atendenteId), setorId = texto(r.setorId), procedimento = texto(r.procedimento);
  if ((r.atendenteId!=null && !uuid.test(atendenteId ?? "")) || (r.setorId!=null && !uuid.test(setorId ?? "")) ||
    (atendenteId && setorId) || (acao==="agendar" && !procedimento)) throw new Error("CHATBOT_SERVICO_INVALIDO");
  const profissionais = acao==="agendar" ? lista(r.profissionais,p=>{
    const convenios = escolhas(p.convenios).map(v=>typeof v==="string" ? v.trim() : "");
    if (!convenios.length || convenios.length>10 || convenios.some(v=>!v || [...v].length>100) ||
      new Set(convenios).size!==convenios.length) throw new Error("CHATBOT_CONVENIO_INVALIDO");
    return {...opcao(p),convenios};
  }) : [];
  return {...opcao(r),acao,profissionais,...(procedimento ? {procedimento} : {}),
    ...(atendenteId ? {atendenteId} : {}),...(setorId ? {setorId} : {})};
}

export function lerConfiguracao(valor: string) {
  let r: Record<string,unknown>;
  try { r=objeto(JSON.parse(valor)); } catch { throw new Error("CHATBOT_CONFIG_INVALIDA"); }
  const fuso = texto(r.fuso) || "America/Sao_Paulo";
  new Intl.DateTimeFormat("pt-BR",{timeZone:fuso});
  const agenda = texto(r.agenda) ?? null;
  const servicos = lista(r.servicos,servico);
  if (!agenda && servicos.some(s=>s.acao!=="humano" && s.acao!=="encerrar"))
    throw new Error("CHATBOT_AGENDA_OBRIGATORIA");
  return {fuso,agenda,servicos,lembrete72h:r.lembrete72h===true,lembrete24h:r.lembrete24h===true,
    rodizio72h:r.rodizio72h===true,reconciliar:r.reconciliar===true};
}

export const chavesTexto = [
  "chatbot_configuracao","chatbot_menu_principal","chatbot_cpf_solicitar","chatbot_nome_solicitar",
  "chatbot_profissional_solicitar","chatbot_convenio_solicitar","chatbot_horario_solicitar","chatbot_consulta_solicitar",
  "chatbot_sem_agenda","chatbot_agendado","chatbot_confirmado","chatbot_cancelado","chatbot_remarcado","chatbot_encerrado",
  "chatbot_transferencia_confirmada","chatbot_transferencia_indisponivel","chatbot_transferencia_aguardando_atendente",
  "chatbot_transferencia_aguardando_fora_expediente","chatbot_opcao_invalida","chatbot_falha",
  "lembrete_agendamento_72h","confirmacao_agendamento_24h",
] as const;
export type ChaveTexto = typeof chavesTexto[number];
export type CatalogoChatbot = Awaited<ReturnType<DadosChatbot["catalogo"]>>;
export type LeadAgenda = { leadId:string; atendimentoId:string; telefone:string; nome:string; cpf:string };

export class DadosChatbot {
  constructor(private readonly pool: Pool) {}
  private async ler<T>(consulta: (c: PoolClient) => Promise<T>): Promise<T> {
    const c = await this.pool.connect();
    try {
      await c.query("BEGIN READ ONLY");
      await c.query("SELECT set_config('app.papel','SERVICO',true)");
      const r = await consulta(c);
      await c.query("COMMIT");
      return r;
    } catch (e) { await c.query("ROLLBACK"); throw e; }
    finally { c.release(); }
  }
  async catalogo() {
    const r = await this.ler(c=>c.query<{chave:ChaveTexto;conteudo:string}>(
      "SELECT DISTINCT palavra_chave AS chave, btrim(conteudo) AS conteudo FROM public.mensagem_rapida WHERE palavra_chave=ANY($1) AND btrim(conteudo)<>''",
      [chavesTexto]));
    const mensagens = new Map(r.rows.map(r=>[r.chave,r.conteudo]));
    if (r.rows.length!==mensagens.size) throw new Error("CHATBOT_MENSAGEM_DUPLICADA");
    const cfg = mensagens.get("chatbot_configuracao");
    if (!cfg || cfg.length>32000) throw new Error("CHATBOT_CONFIG_AUSENTE");
    return {...lerConfiguracao(cfg),mensagens};
  }
  async pagina(apos: string | null, limite: number, humano: boolean) {
    return (await this.ler(c=>c.query<LeadAgenda>([
      "SELECT l.id AS \"leadId\", a.id AS \"atendimentoId\", l.nome, l.cpf, regexp_replace(l.telefone,'[^0-9]','','g') AS telefone",
      "FROM public.lead l JOIN LATERAL (SELECT id,status FROM public.atendimento WHERE lead_id=l.id",
      "ORDER BY iniciado_em DESC,id DESC LIMIT 1) a ON (a.status='EM_IA' OR ($3 AND a.status='EM_ATENDIMENTO'))",
      "WHERE l.cpf IS NOT NULL AND ($1::uuid IS NULL OR l.id>$1) ORDER BY l.id LIMIT $2",
    ].join(" "),[apos,limite,humano]))).rows;
  }
  async cpf(lead: string) {
    const r = await this.ler(c=>c.query<{cpf:string|null}>("SELECT cpf FROM public.lead WHERE id=$1",[lead]));
    return r.rows[0]?.cpf ?? null;
  }
  async aindaElegivel(l: LeadAgenda, humano: boolean) {
    return (await this.ler(c=>c.query([
      "SELECT 1 FROM public.lead l JOIN LATERAL (SELECT id,status FROM public.atendimento WHERE lead_id=l.id",
      "ORDER BY iniciado_em DESC,id DESC LIMIT 1) a ON a.id=$2 AND (a.status='EM_IA' OR ($5 AND a.status='EM_ATENDIMENTO'))",
      "WHERE l.id=$1 AND l.cpf=$3 AND regexp_replace(l.telefone,'[^0-9]','','g')=$4",
    ].join(" "),[l.leadId,l.atendimentoId,l.cpf,l.telefone,humano]))).rowCount===1;
  }
}

export function mensagem(catalogo: CatalogoChatbot, chave: ChaveTexto, valores: Record<string,string> = {}) {
  const texto = catalogo.mensagens.get(chave)?.replace(/\{\{\s*([^}]+?)\s*\}\}|\{([^}]+)\}/g,
    (original: string,a: string | undefined,b: string | undefined)=>valores[(a ?? b ?? "").trim()] ?? original);
  if (!texto || /\{\{?[^}]+\}/.test(texto) || texto.length>1024) throw new Error("CHATBOT_MENSAGEM_NAO_CONFIGURADA");
  return texto;
}
