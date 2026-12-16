import type { ObservacaoHttp, TransporteJson } from '../../followup/http.js';
import { objeto, texto } from '../json.js';
import { lerFalasMemoria, type Fala } from './memoria.js';
import { lerSaidaResponses } from './responses.js';
import { lerPrompts, preencherContexto, type Parametro } from './prompts.js';
import { instrucoesPerfil, mesclarPerfil } from './perfil.js';
import { destinoDaFerramenta, ferramentaTransferencia, ferramentaTransferenciaSetor, setorDaFerramenta,
  ferramentaPedirEscolhaSetor, validarEscolhaSetor,
  type SolicitarTransferencia } from './transferencia.js';
import { formatoIntencao, lerIntencao } from './intencao.js';
import { diagnosticarHttp } from '../diagnostico-http.js';
import type { RegistrarDecisaoConversa } from '../decisoes.js';
import { normalizarFala, type CaminhoModelo, type DiagnosticoTurno } from '../diagnostico-turno.js';
import type { Atendente } from './opcoes-transferencia.js';
import type { SetorTriagem } from '../crm/equipe.js';
import { ferramentaComInformacoes, separarInformacoes } from './informacoes-chatbot.js';
import { resumoTransferenciaHabilitado } from './configuracao-resumo-transferencia.js';
import { instrucoesDaResposta, lerRegrasPrompt, type EstadoOperacionalPrompt } from './regras-prompt.js';

interface RoteamentoSetor {
  listar(): Promise<readonly SetorTriagem[]>;
  transferir(id: string | undefined, informacoes?: string): Promise<void>;
  pedirEscolha?(informacoes?: string): Promise<void>;
}

export interface DadosAtendimento {
  faq:unknown; equipe:readonly Atendente[]; triagem?:unknown;
  data_hora_atual?:string; faq_horario?:unknown; atendente_escolhido?:unknown;
  saudacao_inicial?:string;
  estado_atendimento?: EstadoOperacionalPrompt;
  roteamentoSetor?: RoteamentoSetor;
  // Perfil vindo do CRM (ia.perfil.*): sobrescreve o do banco da automacao e nao entra no template.
  perfilCrm?: readonly {chave:string;valor:string}[];
}

type RespostaModelo = { intencao:string; texto:string } | { intencao:string; transferencia:true };
export interface ConfiguracaoModelo {
  modeloRouter:string; modeloInstitucional:string; modeloTriagem:string;
  global:string; router:string; institucional:string; triagem:string;
  contexto:string; contextoInstitucional:string;
  regras?: ReturnType<typeof lerRegrasPrompt>;
}
export class ModeloDeAtendimento {
  constructor(private readonly http: TransporteJson, private readonly urlBase: string, private readonly token: string,
    private readonly contextoCrmNoPrompt = false, private readonly cardChatbot = false,
    private readonly triagemResponses = false) {}

  async responderComBanco(repositorio: { listarPrompts(): Promise<Parametro[]> },
    modelos: Pick<ConfiguracaoModelo, 'modeloRouter'|'modeloInstitucional'|'modeloTriagem'>,
    mensagem:string, historico:unknown[], contexto:DadosAtendimento,
    transferir?: SolicitarTransferencia, registrar?: RegistrarDecisaoConversa, diagnostico?: DiagnosticoTurno) {
    // Uma leitura por mensagem: as duas chamadas usam a mesma configuracao.
    const { perfilCrm = [], ...dadosContexto } = contexto;
    const parametros = mesclarPerfil(await repositorio.listarPrompts(),perfilCrm);
    const prompts = lerPrompts(parametros);
    prompts.global = [prompts.global, instrucoesPerfil(parametros)].filter(Boolean).join('\n');
    return this.responder({...modelos,...prompts,regras:lerRegrasPrompt(parametros)}, mensagem, historico, dadosContexto, transferir, registrar, diagnostico,
      this.cardChatbot && resumoTransferenciaHabilitado(parametros));
  }

  private async completar(etapa:Exclude<CaminhoModelo,'OPENAI_IMAGEM'>, model:string, sistema:string, entrada:Fala, historico:Fala[],
    dados:string | undefined, diagnostico?: DiagnosticoTurno, transferir?: SolicitarTransferencia, equipe:readonly Atendente[] = [],
    setor?: Pick<RoteamentoSetor, 'transferir' | 'pedirEscolha'> & { opcoes: readonly SetorTriagem[] },
    resumoAtivo = false) {
    if (!model.trim() || !sistema.trim()) throw new Error('AGENTE_CONFIGURACAO_INCOMPLETA');
    // Luna aceita function calling no Chat Completions apenas sem reasoning.
    const funcao = ferramentaTransferencia.function;
    const ids = [...new Set(equipe.map(a => a.usuarioId))];
    const ferramenta = ids.length <= 100 ? {...ferramentaTransferencia,function:{...funcao,
      parameters:{...funcao.parameters,properties:{atendenteId:{...funcao.parameters.properties.atendenteId,
        enum:[null,...ids]}}}}} : ferramentaTransferencia;
    const ferramentasDeTransferencia = transferir ? [ferramenta,
      ...(setor ? [ferramentaTransferenciaSetor] : []),
      ...(setor?.pedirEscolha ? [ferramentaPedirEscolhaSetor] : []),
    ] : [];
    const ferramentasBase = resumoAtivo ? ferramentasDeTransferencia.map(ferramentaComInformacoes) : ferramentasDeTransferencia;
    const ferramentas = transferir ? {tools:ferramentasBase,parallel_tool_calls:false} : {};
    const raciocinio = transferir && model === 'gpt-6-luna' ? {reasoning_effort:"none" as const} : {};
    const contextoCrmEm = dados === undefined ? undefined : this.contextoCrmNoPrompt ? 'system' : 'user';
    // Delimita o contexto configurado no CRM sem incluir falas do cliente no sistema.
    const promptFinal = contextoCrmEm === 'system' && dados !== undefined
      ? sistema + '\n\n<contexto_crm>\n' + dados.replace(/<\/?contexto_crm>/gi, tag => tag.replace('<','&lt;')) + '\n</contexto_crm>'
      : sistema;
    const falaContexto: Fala[] = contextoCrmEm === 'user' && dados !== undefined ? [{role:'user',content:dados}] : [];
    const falas = [...falaContexto, ...historico, entrada];
    const falasPedido = etapa === 'OPENAI_ROUTER' && historico.length
      ? falas.map((fala,i) => i === 0 ? {...fala,content:'Mensagens anteriores:\n'+fala.content}
        : i === falas.length-1 ? {...fala,content:'Mensagem atual:\n'+fala.content} : fala)
      : falas;
    const usarResponses = this.triagemResponses && etapa === 'OPENAI_TRIAGEM';
    const rota = usarResponses ? '/responses' : '/chat/completions';
    const messages = [{role:'system',content:promptFinal},...falasPedido];
    const corpo = usarResponses ? {
      model, input:messages, store:false,
      ...(transferir ? {tools:ferramentasBase.map(f=>({type:f.type,...f.function})),
        tool_choice:'auto',parallel_tool_calls:false} : {}),
      ...(raciocinio.reasoning_effort ? {reasoning:{effort:raciocinio.reasoning_effort}} : {}),
    } : {model,messages,
      ...ferramentas,...raciocinio,...(etapa === 'OPENAI_ROUTER' ? {response_format:formatoIntencao} : {})};
    if (diagnostico) {
      const chaveEntrada = normalizarFala(entrada.content);
      diagnostico.registrar("MODELO_PEDIDO", {
        mensagens: falas.length + 1, historicoCliente: historico.filter(f => f.role==='user').length,
        historicoIa: historico.filter(f => f.role==='assistant').length,
        historicoIgualEntrada: historico.filter(f => f.role==='user' && normalizarFala(f.content)===chaveEntrada).length,
        caracteresEntrada: entrada.content.length, caracteresSistema: promptFinal.length,
        caracteresContexto: dados?.length ?? 0, ferramentas: ferramentasBase.length,
      }, { caminho: etapa, pedido: {
        endpoint:`/v1${rota}`,modelo:model,instrucoes:sistema,
        ...(contextoCrmEm ? {contextoCrmEm} : {}),
        mensagens:[{papel:"system",origem:"sistema",caracteres:promptFinal.length},
          ...falaContexto.map(f => ({papel:f.role,origem:"contexto_crm" as const,caracteres:f.content.length})),
          ...historico.map((f,i) => ({papel:f.role,origem:"historico" as const,
            caracteres:falasPedido[falaContexto.length+i]!.content.length})),
          {papel:entrada.role,origem:"mensagem_atual",caracteres:falasPedido.at(-1)!.content.length}],
        ferramentas:ferramentasBase.map(f=>f.function.name),
        corpo,
        ...(raciocinio.reasoning_effort ? {raciocinio:raciocinio.reasoning_effort} : {}),
      } });
    }
    const observar = diagnostico && (({ requisicao, ...medidas }: ObservacaoHttp) =>
      diagnostico.registrar("MODELO_HTTP", medidas, { caminho:etapa, ...(requisicao ? { requisicaoOpenAi:requisicao } : {}) }));
    const r = objeto(await diagnosticarHttp(etapa, () => this.http.chamar(this.urlBase.replace(/\/$/,'') + rota,
      {Authorization:'Bearer '+this.token},corpo,observar)));
    const primeira = usarResponses ? lerSaidaResponses(r) : objeto(Array.isArray(r.choices)?r.choices[0]:null);
    const mensagem = objeto(primeira.message);
    const resposta = texto(mensagem.content);
    diagnostico?.resultadoModelo(etapa, usarResponses ? 1 : Array.isArray(r.choices) ? r.choices.length : 0,
      primeira.finish_reason === 'tool_calls', resposta, r.id);
    if (primeira.finish_reason === 'tool_calls') {
      const chamadas = mensagem.tool_calls;
      if (!transferir || !Array.isArray(chamadas) || chamadas.length !== 1)
        throw new Error('FERRAMENTA_NAO_PERMITIDA');
      const chamada = objeto(chamadas[0]);
      const funcao = objeto(chamada.function);
      if (chamada.type !== 'function') throw new Error('FERRAMENTA_NAO_PERMITIDA');
      const {argumentos,conteudo} = separarInformacoes(funcao.arguments,resumoAtivo,
        [...historico,entrada].filter(f => f.role === 'user').map(f => f.content));
      if (setor?.pedirEscolha && funcao.name === ferramentaPedirEscolhaSetor.function.name) {
        validarEscolhaSetor(argumentos);
        await setor.pedirEscolha(conteudo);
        return null;
      }
      if (setor && funcao.name === ferramentaTransferenciaSetor.function.name) {
        const destino = setorDaFerramenta(argumentos, setor.opcoes);
        if (conteudo) await setor.transferir(destino,conteudo);
        else await setor.transferir(destino);
        return null;
      }
      if (funcao.name !== ferramentaTransferencia.function.name) throw new Error('FERRAMENTA_NAO_PERMITIDA');
      const destino = destinoDaFerramenta(argumentos);
      if (conteudo) await transferir(destino,conteudo);
      else await transferir(destino);
      return null;
    }
    if (!resposta || primeira.finish_reason !== 'stop') throw new Error('AGENTE_RESPOSTA_INCOMPLETA');
    return resposta;
  }

  async responder(config: ConfiguracaoModelo, mensagem:string, historico:unknown[], contexto: DadosAtendimento,
    transferir?: SolicitarTransferencia, registrar?: RegistrarDecisaoConversa, diagnostico?: DiagnosticoTurno,
    resumoAtivo = false): Promise<RespostaModelo> {
    const entrada: Fala = {role:'user',content:mensagem};
    const falas = lerFalasMemoria(historico);
    if (!config.router.trim()) throw new Error('AGENTE_CONFIGURACAO_INCOMPLETA');
    const intencao = lerIntencao(await this.completar('OPENAI_ROUTER',config.modeloRouter,
      [config.router,config.regras?.router].filter(Boolean).join('\n\n'),entrada,falas.slice(-2),undefined,diagnostico));
    registrar?.(`ROUTER_${intencao}`);
    const institucional = intencao==='DUVIDA_INSTITUCIONAL';
    registrar?.(institucional ? 'CAMINHO_INSTITUCIONAL' : 'CAMINHO_TRIAGEM');
    const regras = institucional?config.institucional:config.triagem;
    if (!regras.trim() || !config.global.trim()) throw new Error('PROMPTS_ATENDIMENTO_AUSENTES');
    const { roteamentoSetor, ...dadosCrm } = contexto;
    const ferramentaTriagem = institucional ? undefined : transferir;
    // Somente a triagem de transferencia precisa do catalogo de setores.
    const setores = ferramentaTriagem
      ? await roteamentoSetor?.listar() ?? [] : [];
    const pedirEscolha = contexto.estado_atendimento?.setor_automatico_habilitado ? roteamentoSetor?.pedirEscolha : undefined;
    const setor = setores.length && roteamentoSetor ? {
      opcoes:setores, transferir:roteamentoSetor.transferir, ...(pedirEscolha ? {pedirEscolha} : {}),
    } : undefined;
    const instrucoes = instrucoesDaResposta(config.regras ?? {},{
      estado:contexto.estado_atendimento,saudacao:contexto.saudacao_inicial,institucional,
      transferencia:!!ferramentaTriagem,setor:!!setor,resumo:resumoAtivo,
    });
    // O contexto e montado com dados do CRM, sem usar falas da conversa.
    const preenchido = institucional
      ? preencherContexto(config.contextoInstitucional,{faq:contexto.faq,faq_horario:contexto.faq_horario,
          saudacao_inicial:contexto.saudacao_inicial ?? "",estado_atendimento:contexto.estado_atendimento ?? {}})
      : preencherContexto(config.contexto,{...dadosCrm,instrucao_operacional_transferencia:""});
    const dados = [preenchido,
      !institucional && ("LISTA_DE_ATENDENTES: " + JSON.stringify(contexto.equipe)),
      setor && ("LISTA_DE_SETORES: " + JSON.stringify(setor.opcoes)),
      typeof contexto.faq_horario==="string" && contexto.faq_horario && ("Expediente vigente: "+contexto.faq_horario),
      contexto.estado_atendimento && ("ESTADO_ATENDIMENTO: " + JSON.stringify(contexto.estado_atendimento)),
      contexto.saudacao_inicial && ("SAUDACAO_INICIAL: " + contexto.saudacao_inicial)].filter(Boolean).join("\n");
    const resposta = await this.completar(institucional?'OPENAI_INSTITUCIONAL':'OPENAI_TRIAGEM',
      institucional?config.modeloInstitucional:config.modeloTriagem,
      [config.global,regras,...instrucoes].join('\n'),entrada,falas,dados,
      diagnostico,ferramentaTriagem,contexto.equipe,setor,resumoAtivo);
    return resposta === null ? {intencao,transferencia:true} : {intencao,texto:resposta};
  }
}
