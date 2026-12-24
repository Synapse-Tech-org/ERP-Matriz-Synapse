import { randomUUID } from "node:crypto";
import type { MensagemRecebida } from "../entrada.js";
import { identificarComando } from "../agente/comandos.js";
import { CpfDoLeadCrm } from "../crm/cpf-do-lead.js";
import { cpfValido, dataLocal, formatarConsulta, inicioLocal, normalizar, telefoneLocal,
  type AgendaClinica, type ConsultaAgenda } from "./agenda.js";
import { mensagem, type CatalogoChatbot, type ChaveTexto, type DadosChatbot,
  type OpcaoChatbot, type ServicoChatbot } from "./configuracao.js";
import type { CrmChatbot, SaidaChatbot, VinculoChatbot } from "./crm.js";
import type { EstadoChatbot, EstadoPostgresChatbot } from "./estado.js";

export const prefixoChatbot = "chatbot:";
export const acoesLembrete = {confirmar_presenca:"confirmar",cancelar_por_ausencia:"cancelar",
  reagendar_agendamento:"remarcar"} as const;
export const ehCliqueChatbot = (opcao:string) => opcao.startsWith(prefixoChatbot) || Object.hasOwn(acoesLembrete,opcao);
const diaMs=86400000;
const resumirTitulo=(s:string)=>[...s].slice(0,24).join("");

export class JornadaChatbot {
  constructor(private readonly dados: DadosChatbot, private readonly estado: EstadoPostgresChatbot,
    private readonly crm: CrmChatbot, private readonly ficha: CpfDoLeadCrm,
    private readonly agenda: AgendaClinica | undefined,
    private readonly parametros: () => Promise<readonly Record<string,unknown>[]>) {}

  async executar(id:string, m:MensagemRecebida) {
    const texto=m.conteudo.tipo==="texto" ? m.conteudo.texto.trim() : "";
    const v=await this.crm.vinculo(m,true), chave="chatbot:"+id;
    const comando=texto.startsWith("#") ? identificarComando(texto,await this.parametros()) : undefined;
    if (comando?.tipo==="reset" && v.ativo && ["EM_IA","EM_ATENDIMENTO"].includes(v.status)) {
      if (v.status!=="EM_IA") await this.crm.reset(v,chave+":reset");
      await this.estado.limpar(v.leadId);
      await this.estado.encerrarEspera(v.leadId);
      await this.crm.enviar(v,m.telefone,chave,{texto:comando.confirmacao});
      return "CHATBOT_RESET_CONFIRMADO";
    }
    if (m.conteudo.tipo==="midia" || (comando && comando.tipo!=="mensagem")) return "CHATBOT_ENTRADA_IGNORADA";
    if (!v.ativo || !["EM_IA","EM_ATENDIMENTO"].includes(v.status)) return "ATENDIMENTO_FORA_DA_IA";
    const estado=await this.estado.ler(v);
    const cliqueAgenda=m.conteudo.tipo==="clique" && Object.hasOwn(acoesLembrete,m.conteudo.opcaoId);
    const remarcandoLembrete=estado?.etapa==="horario" && estado.origemLembrete===true &&
      m.conteudo.tipo==="clique" && estado.opcoes?.some(o=>m.conteudo.tipo==="clique" && o.id===m.conteudo.opcaoId);
    if (v.status!=="EM_IA" && !cliqueAgenda && !remarcandoLembrete) return "ATENDIMENTO_FORA_DA_IA";
    const cfg=await this.dados.catalogo();
    const conferirVinculo=async ()=>{
      const agora=await this.crm.vinculo(m);
      if (agora.atendimentoId!==v.atendimentoId || agora.leadId!==v.leadId || !agora.ativo || agora.status!==v.status)
        throw new Error("ATENDIMENTO_MUDOU");
    };
    let envioIniciado=false;
    const enviar=async (saida:SaidaChatbot, novo?: EstadoChatbot)=>{
      await conferirVinculo();
      envioIniciado=true;
      await this.crm.enviar(v,m.telefone,chave,saida,
        novo ? mensagemId=>this.estado.salvar(v,{...novo,mensagemId}) : undefined);
    };
    const falar=(k:ChaveTexto,valores?:Record<string,string>,novo?:EstadoChatbot)=>
      enviar({texto:mensagem(cfg,k,valores)},novo);
    const menu=async (k:ChaveTexto,novo:EstadoChatbot,opcoes:OpcaoChatbot[])=>{
      const lote=prefixoChatbot+randomUUID()+":";
      const visiveis=opcoes.map(({id,titulo})=>({id:lote+id,titulo:resumirTitulo(titulo)}));
      await enviar({texto:mensagem(cfg,k),opcoes:visiveis,botao:"Ver opcoes"},{...novo,opcoes:visiveis});
    };
    const abrirMenu=()=>menu("chatbot_menu_principal",{etapa:"menu"},cfg.servicos);
    const cpfDaFicha=async ()=>{
      const cpf=await this.dados.cpf(v.leadId);
      return cpf ? cpfValido(cpf) : null;
    };
    const agenda=()=>{
      if (!this.agenda || normalizar(this.agenda.origem)!==cfg.agenda) throw new Error("CHATBOT_AGENDA_INDISPONIVEL");
      return this.agenda;
    };
    const hoje=()=>dataLocal(new Date(),cfg.fuso);
    const listarConsultas=(cpf:string)=>agenda().consultas(cpf,hoje(),dataLocal(new Date(Date.now()+90*diaMs),cfg.fuso));
    const encaminhar=async (s:ServicoChatbot)=>{
      await conferirVinculo();
      const r=await this.crm.encaminhar(v,chave+":transferencia",s);
      if (r.resultado==="TRANSFERIDO") {
        await this.estado.limpar(v.leadId);
        envioIniciado=true;
        if (cfg.mensagens.has("chatbot_transferencia_confirmada"))
          await this.crm.enviar(v,m.telefone,chave,{texto:mensagem(cfg,"chatbot_transferencia_confirmada",{atendente:r.nome ?? ""})});
      } else if (r.resultado==="AGUARDANDO") {
        await this.estado.limpar(v.leadId);
        const k=r.dentroDoExpediente ? "chatbot_transferencia_aguardando_atendente" : "chatbot_transferencia_aguardando_fora_expediente";
        if (r.primeiraVez && cfg.mensagens.has(k)) await falar(k);
      } else await falar("chatbot_transferencia_indisponivel",undefined,{etapa:"menu"});
      return "CHATBOT_"+r.resultado;
    };
    const oferecerHorarios=async (e:EstadoChatbot,profissional:string)=>{
      const dias=[hoje(),dataLocal(new Date(Date.now()+diaMs),cfg.fuso)];
      const todos=(await Promise.all(dias.map(d=>agenda().horarios(d,profissional)))).flat()
        .filter(h=>h.profissional===profissional && inicioLocal(h.data,h.inicio,cfg.fuso).getTime()>Date.now())
        .sort((a,b)=>(a.data+a.inicio).localeCompare(b.data+b.inicio)).slice(0,10);
      if (!todos.length) { await falar("chatbot_sem_agenda",undefined,{etapa:"menu"}); return; }
      await menu("chatbot_horario_solicitar",{...e,etapa:"horario",profissional,horarios:todos},
        todos.map((h,i)=>({id:String(i),titulo:h.data.slice(8)+"/"+h.data.slice(5,7)+" "+h.inicio})));
    };
    const modificar=async (acao:"confirmar"|"cancelar"|"remarcar", c:ConsultaAgenda, cpf:string, peloLembrete=false)=>{
      if (acao==="remarcar") {
        if (!c.profissionalId) throw new Error("CHATBOT_CONSULTA_SEM_PROFISSIONAL");
        await oferecerHorarios({etapa:"horario",cpf,remarcar:c,
          ...(peloLembrete ? {origemLembrete:true as const} : {})},c.profissionalId);
        return "CHATBOT_MENU_REMARCACAO";
      }
      await conferirVinculo();
      // Nao repetir a escrita da agenda se a confirmacao por WhatsApp falhar.
      await this.estado.limpar(v.leadId);
      if (acao==="confirmar") {
        await agenda().confirmar(c.id);
        await this.estado.concluirLembrete(agenda().origem,c.id);
        await falar("chatbot_confirmado",formatarConsulta(c.inicio,cfg.fuso),{etapa:"menu"});
      } else {
        await agenda().cancelar(c.id);
        await this.estado.observar(agenda().origem,v,c.id,c.inicio);
        await this.crm.cancelamento(agenda().origem,v,c);
        await this.estado.checada(agenda().origem,c.id,true);
        await falar("chatbot_cancelado",formatarConsulta(c.inicio,cfg.fuso),{etapa:"menu"});
      }
      return "CHATBOT_AGENDA_ATUALIZADA";
    };
    const aposCpf=async (s:ServicoChatbot,cpf:string)=>{
      const anterior=await cpfDaFicha();
      if (anterior && anterior!==cpf) {
        await falar("chatbot_cpf_solicitar",undefined,{etapa:"cpf",servico:s.id});
        return "CHATBOT_CPF_DIVERGENTE";
      }
      await conferirVinculo();
      const paciente=s.acao==="humano" ? null : await agenda().identificar(cpf);
      // Nao abrir uma agenda existente a outro numero so porque ele digitou o CPF.
      if (!anterior && paciente && (!paciente.telefone || telefoneLocal(paciente.telefone)!==telefoneLocal(m.telefone)))
        throw new Error("CHATBOT_PACIENTE_IDENTIDADE_NAO_CONFIRMADA");
      if (!paciente && s.acao!=="agendar" && s.acao!=="humano") {
        await falar("chatbot_sem_agenda",undefined,{etapa:"menu"});
        return "CHATBOT_PACIENTE_NAO_LOCALIZADO";
      }
      if (!anterior) await this.ficha.registrar(v.leadId,chave,cpf);
      if (s.acao==="humano") return encaminhar(s);
      if (s.acao==="agendar") {
        if (!paciente) await falar("chatbot_nome_solicitar",undefined,{etapa:"nome",servico:s.id,cpf});
        else await menu("chatbot_profissional_solicitar",{etapa:"profissional",servico:s.id,cpf},s.profissionais);
      } else {
        const cs=(await listarConsultas(cpf)).filter(c=>["marcado","confirmado"].includes(c.status) &&
          !(s.acao==="confirmar" && c.status==="confirmado") && Date.parse(c.inicio)>Date.now()).slice(0,10);
        if (cs.length) await menu("chatbot_consulta_solicitar",{etapa:"consulta",servico:s.id,cpf,consultas:cs},
          cs.map((c,i)=>{const d=formatarConsulta(c.inicio,cfg.fuso);return {id:String(i),titulo:d.data+" "+d.hora};}));
        else await falar("chatbot_sem_agenda",undefined,{etapa:"menu"});
      }
      return "CHATBOT_AGENDA_EM_CONVERSA";
    };

    try {
      const entrada=m.conteudo;
      if (entrada.tipo==="clique" && Object.hasOwn(acoesLembrete,entrada.opcaoId)) {
        const p=await this.estado.pendente(v,m.mensagemRespondidaId);
        if (!p || p.origem!==agenda().origem || !m.mensagemRespondidaId) return "CHATBOT_LEMBRETE_SEM_CONTEXTO";
        const cpf=await cpfDaFicha();
        if (!cpf) return "CHATBOT_LEMBRETE_SEM_CPF";
        const dia=dataLocal(new Date(p.inicio),cfg.fuso);
        const c=(await agenda().consultas(cpf,dia,dia)).find(a=>a.id===p.consultaId &&
          Date.parse(a.inicio)===Date.parse(p.inicio) && ["marcado","confirmado"].includes(a.status));
        if (!c || !await this.estado.consumir(v,p)) return "CHATBOT_LEMBRETE_JA_TRATADO";
        const acao=acoesLembrete[entrada.opcaoId as keyof typeof acoesLembrete];
        if (acao==="confirmar" && c.status==="confirmado") {
          await falar("chatbot_confirmado",formatarConsulta(c.inicio,cfg.fuso));
          return "CHATBOT_AGENDA_JA_CONFIRMADA";
        }
        return await modificar(acao,c,cpf,true);
      }
      if (!estado || /^(menu|voltar)$/.test(normalizar(texto))) {
        if (entrada.tipo==="clique") return "CHATBOT_CLIQUE_EXPIRADO";
        await abrirMenu();
        return "CHATBOT_MENU";
      }
      if (entrada.tipo==="clique" && (!entrada.opcaoId.startsWith(prefixoChatbot) ||
        (m.mensagemRespondidaId && m.mensagemRespondidaId!==estado.mensagemId))) return "CHATBOT_CLIQUE_EXPIRADO";
      const opcoes=(estado.opcoes ?? []).filter(o=>entrada.tipo==="clique" ? o.id===entrada.opcaoId :
        normalizar(o.titulo)===normalizar(texto));
      const opcao=opcoes.length===1 ? opcoes[0]?.id.split(":").at(-1) : undefined;
      const s=cfg.servicos.find(s=>s.id===(estado.etapa==="menu" ? opcao : estado.servico));
      const cpf=estado.cpf;
      if (estado.etapa==="menu") {
        if (!s) { await abrirMenu(); return "CHATBOT_MENU"; }
        if (s.acao==="encerrar") {
          await falar("chatbot_encerrado");
          await this.crm.finalizar(v,chave+":finalizar");
          await this.estado.limpar(v.leadId);
          return "CHATBOT_ENCERRADO";
        }
        const salvo=await cpfDaFicha();
        if (salvo) return await aposCpf(s,salvo);
        await falar("chatbot_cpf_solicitar",undefined,{etapa:"cpf",servico:s.id});
        return "CHATBOT_AGUARDANDO_CPF";
      }
      if (estado.etapa==="cpf" && s && entrada.tipo==="texto") {
        const informado=cpfValido(texto);
        if (informado) return await aposCpf(s,informado);
        await falar("chatbot_cpf_solicitar");
        return "CHATBOT_CPF_INVALIDO";
      }
      if (estado.etapa==="nome" && s && cpf && /^[\p{L}][\p{L} .'-]{1,119}$/u.test(texto)) {
        await conferirVinculo();
        await agenda().cadastrar({cpf,nome:texto,telefone:m.telefone});
        await menu("chatbot_profissional_solicitar",{etapa:"profissional",servico:s.id,cpf},s.profissionais);
        return "CHATBOT_PACIENTE_IDENTIFICADO";
      }
      if (estado.etapa==="profissional" && s && cpf) {
        const p=s.profissionais.find(p=>p.id===opcao);
        if (p) {
          await menu("chatbot_convenio_solicitar",{etapa:"convenio",servico:s.id,cpf,profissional:p.id},
            p.convenios.map((c,i)=>({id:String(i),titulo:c})));
          return "CHATBOT_MENU_CONVENIO";
        }
      }
      if (estado.etapa==="convenio" && s && cpf && estado.profissional && opcao!==undefined) {
        const convenio=s.profissionais.find(p=>p.id===estado.profissional)?.convenios[Number(opcao)];
        if (convenio) {
          await oferecerHorarios({...estado,convenio},estado.profissional);
          return "CHATBOT_MENU_HORARIO";
        }
      }
      if (estado.etapa==="consulta" && s && cpf && opcao!==undefined &&
        (s.acao==="confirmar" || s.acao==="cancelar" || s.acao==="remarcar")) {
        const escolhido=estado.consultas?.[Number(opcao)];
        const atual=escolhido && (await listarConsultas(cpf)).find(c=>c.id===escolhido.id && c.inicio===escolhido.inicio &&
          ["marcado","confirmado"].includes(c.status));
        if (atual && !(s.acao==="confirmar" && atual.status==="confirmado")) return await modificar(s.acao,atual,cpf);
      }
      if (estado.etapa==="horario" && cpf && opcao!==undefined) {
        const h=estado.horarios?.[Number(opcao)], remarcacao=estado.remarcar;
        if (h && (remarcacao || (s?.procedimento && estado.convenio))) {
          const inicio=inicioLocal(h.data,h.inicio,cfg.fuso);
          if (!(inicio.getTime()>Date.now())) throw new Error("HORARIO_INDISPONIVEL");
          const a=agenda();
          if (remarcacao && !(await listarConsultas(cpf)).some(c=>c.id===remarcacao.id &&
            c.inicio===remarcacao.inicio && ["marcado","confirmado"].includes(c.status)))
            throw new Error("CHATBOT_CONSULTA_MUDOU");
          await conferirVinculo();
          await this.estado.limpar(v.leadId);
          let consultaId:string;
          if (remarcacao) {
            await a.remarcar(remarcacao.id,h,inicio);
            consultaId=remarcacao.id;
          } else consultaId=await a.criar(h,cpf,estado.convenio!,s!.procedimento!);
          await this.estado.observar(a.origem,v,consultaId,inicio.toISOString());
          await falar(remarcacao ? "chatbot_remarcado" : "chatbot_agendado",
            formatarConsulta(inicio.toISOString(),cfg.fuso),{etapa:"menu"});
          return remarcacao ? "CHATBOT_REMARCADO" : "CHATBOT_AGENDADO";
        }
      }
      if (entrada.tipo==="clique" && !opcao) return "CHATBOT_CLIQUE_EXPIRADO";
      await falar("chatbot_opcao_invalida");
      return "CHATBOT_OPCAO_INVALIDA";
    } catch (e) {
      if (!envioIniciado && cfg.mensagens.has("chatbot_falha")) {
        try { await falar("chatbot_falha"); } catch { /* Preservar a causa original no painel. */ }
      }
      throw e;
    }
  }
}
