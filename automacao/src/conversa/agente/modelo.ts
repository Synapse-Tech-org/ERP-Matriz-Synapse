import type { ObservacaoHttp, TransporteJson } from '../../followup/http.js';
import { objeto, texto } from '../json.js';
import { lerPrompts, preencherContexto, type Parametro } from './prompts.js';
import { instrucoesPerfil } from './perfil.js';
import { destinoDaFerramenta, ferramentaTransferencia, ferramentaTransferenciaSetor, setorDaFerramenta,
  type SolicitarTransferencia } from './transferencia.js';
import { lerIntencao, promptComContratoDeIntencao } from './intencao.js';
import { diagnosticarHttp } from '../diagnostico-http.js';
import type { RegistrarDecisaoConversa } from '../decisoes.js';
import { normalizarFala, type CaminhoModelo, type DiagnosticoTurno } from '../diagnostico-turno.js';
import type { Atendente } from './opcoes-transferencia.js';
import type { SetorTriagem } from '../crm/equipe.js';
import { ferramentaComInformacoes, separarInformacoes } from './informacoes-chatbot.js';
import { resumoTransferenciaHabilitado } from './configuracao-resumo-transferencia.js';

interface RoteamentoSetor {
  listar(): Promise<readonly SetorTriagem[]>;
  transferir(id: string | undefined, informacoes?: string): Promise<void>;
}

export interface DadosAtendimento {
  faq:unknown; equipe:readonly Atendente[]; triagem?:unknown; instrucao_operacional_transferencia?:string;
  data_hora_atual?:string; faq_horario?:unknown; atendente_escolhido?:unknown;
  saudacao_inicial?:string;
  roteamentoSetor?: RoteamentoSetor;
}

type Fala = { role:'user'|'assistant'; content:string };
type RespostaModelo = { intencao:string; texto:string } | { intencao:string; transferencia:true };
export interface ConfiguracaoModelo {
  modeloRouter:string; modeloInstitucional:string; modeloTriagem:string;
  global:string; router:string; institucional:string; triagem:string;
  contexto:string; contextoInstitucional:string;
}
export class ModeloDeAtendimento {
  constructor(private readonly http: TransporteJson, private readonly urlBase: string, private readonly token: string,
    private readonly contextoCrmNoPrompt = false, private readonly cardChatbot = false) {}

  async responderComBanco(repositorio: { listarPrompts(): Promise<Parametro[]> },
    modelos: Pick<ConfiguracaoModelo, 'modeloRouter'|'modeloInstitucional'|'modeloTriagem'>,
    mensagem:string, historico:unknown[], contexto:DadosAtendimento, instrucaoTurno = '',
    transferir?: SolicitarTransferencia, registrar?: RegistrarDecisaoConversa, diagnostico?: DiagnosticoTurno) {
    // Uma leitura por mensagem: as duas chamadas usam a mesma configuracao.
    const parametros = await repositorio.listarPrompts();
    const prompts = lerPrompts(parametros);
    prompts.global = [prompts.global, instrucoesPerfil(parametros),instrucaoTurno].filter(Boolean).join('\n');
    return this.responder({...modelos,...prompts}, mensagem, historico, contexto, transferir, registrar, diagnostico,
      this.cardChatbot && resumoTransferenciaHabilitado(parametros));
  }

  private async completar(etapa:CaminhoModelo, model:string, sistema:string, entrada:Fala, historico:Fala[],
    dados:string | undefined, diagnostico?: DiagnosticoTurno, transferir?: SolicitarTransferencia, equipe:readonly Atendente[] = [],
    setor?: { opcoes: readonly SetorTriagem[]; transferir: RoteamentoSetor['transferir'] }, resumoAtivo = false) {
    if (!model.trim() || !sistema.trim()) throw new Error('AGENTE_CONFIGURACAO_INCOMPLETA');
    // Luna aceita function calling no Chat Completions apenas sem reasoning.
    const funcao = ferramentaTransferencia.function;
    const ids = [...new Set(equipe.map(a => a.usuarioId))];
    const ferramenta = ids.length <= 100 ? {...ferramentaTransferencia,function:{...funcao,
      parameters:{...funcao.parameters,properties:{atendenteId:{...funcao.parameters.properties.atendenteId,
        enum:[null,...ids]}}}}} : ferramentaTransferencia;
    const ferramentasDeTransferencia = transferir ? (setor ? [ferramenta, ferramentaTransferenciaSetor] : [ferramenta]) : [];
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
    if (diagnostico) {
      const chaveEntrada = normalizarFala(entrada.content);
      diagnostico.registrar("MODELO_PEDIDO", {
        mensagens: falas.length + 1, historicoCliente: historico.filter(f => f.role==='user').length,
        historicoIa: historico.filter(f => f.role==='assistant').length,
        historicoIgualEntrada: historico.filter(f => f.role==='user' && normalizarFala(f.content)===chaveEntrada).length,
        caracteresEntrada: entrada.content.length, caracteresSistema: promptFinal.length,
        caracteresContexto: dados?.length ?? 0, ferramentas: ferramentasBase.length,
      }, { caminho: etapa, pedido: {
        endpoint:"/v1/chat/completions",modelo:model,instrucoes:sistema,
        ...(contextoCrmEm ? {contextoCrmEm} : {}),
        mensagens:[{papel:"system",origem:"sistema",caracteres:promptFinal.length},
          ...falaContexto.map(f => ({papel:f.role,origem:"contexto_crm" as const,caracteres:f.content.length})),
          ...historico.map(f => ({papel:f.role,origem:"historico" as const,caracteres:f.content.length})),
          {papel:entrada.role,origem:"mensagem_atual",caracteres:entrada.content.length}],
        ferramentas:ferramentasBase.map(f=>f.function.name),
        ...(raciocinio.reasoning_effort ? {raciocinio:raciocinio.reasoning_effort} : {}),
      } });
    }
    const observar = diagnostico && (({ requisicao, ...medidas }: ObservacaoHttp) =>
      diagnostico.registrar("MODELO_HTTP", medidas, { caminho:etapa, ...(requisicao ? { requisicaoOpenAi:requisicao } : {}) }));
    const r = objeto(await diagnosticarHttp(etapa, () => this.http.chamar(this.urlBase.replace(/\/$/,'') + '/chat/completions',
      {Authorization:'Bearer '+this.token},{model,messages:[{role:'system',content:promptFinal},...falas],
        ...ferramentas,...raciocinio}, observar)));
    const primeira = objeto(Array.isArray(r.choices)?r.choices[0]:null);
    const mensagem = objeto(primeira.message);
    const resposta = texto(mensagem.content);
    diagnostico?.resultadoModelo(etapa, Array.isArray(r.choices) ? r.choices.length : 0,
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
    if (!config.router.trim()) throw new Error('AGENTE_CONFIGURACAO_INCOMPLETA');
    const intencao = lerIntencao(await this.completar('OPENAI_ROUTER',config.modeloRouter,
      promptComContratoDeIntencao(config.router),entrada,[],undefined,diagnostico));
    registrar?.(`ROUTER_${intencao}`);
    const falas: Fala[] = [];
    for (const bruto of historico) {
      const m = objeto(bruto);
      const conteudo = texto(m.content ?? objeto(m.data).content);
      if (conteudo && (m.type==='human' || m.type==='ai')) falas.push({role:m.type==='ai'?'assistant':'user',content:conteudo});
    }
    const institucional = intencao==='DUVIDA_INSTITUCIONAL';
    registrar?.(institucional ? 'CAMINHO_INSTITUCIONAL' : intencao === 'OUTRO'
      ? 'CAMINHO_TRIAGEM_SEM_FERRAMENTA' : 'CAMINHO_TRIAGEM');
    const regras = institucional?config.institucional:config.triagem;
    if (!regras.trim() || !config.global.trim()) throw new Error('PROMPTS_ATENDIMENTO_AUSENTES');
    const { roteamentoSetor, ...dadosCrm } = contexto;
    const podeTransferir = intencao === 'TRIAGEM_OU_TRANSFERENCIA';
    // Somente a triagem de transferencia precisa do catalogo de setores.
    const setores = podeTransferir && transferir
      ? await roteamentoSetor?.listar() ?? [] : [];
    const setor = setores.length && roteamentoSetor ? { opcoes:setores, transferir:roteamentoSetor.transferir } : undefined;
    // O contexto e montado com dados do CRM, sem usar falas da conversa.
    const preenchido = institucional
      ? preencherContexto(config.contextoInstitucional,{faq:contexto.faq,faq_horario:contexto.faq_horario,
          saudacao_inicial:contexto.saudacao_inicial ?? ""})
      : preencherContexto(config.contexto,dadosCrm);
    const dados = [preenchido,
      podeTransferir && ("LISTA_DE_ATENDENTES: " + JSON.stringify(contexto.equipe)),
      setor && ("LISTA_DE_SETORES: " + JSON.stringify(setor.opcoes)),
      typeof contexto.faq_horario==="string" && contexto.faq_horario && ("Expediente vigente: "+contexto.faq_horario),
      !institucional && contexto.instrucao_operacional_transferencia].filter(Boolean).join("\n");
    // Uma frase gerada nao confirma uma mudanca no CRM. A confirmacao usa
    // apenas a mensagem de sistema, depois do retorno da ferramenta.
    const politicaTransferencia = '\nNunca afirme que um atendimento foi transferido em uma resposta de texto.';
    const politicaNominal = podeTransferir
      ? '\nEm pedido nominal, analise a conversa e compare com LISTA_DE_ATENDENTES. Copie o ID exato do unico correspondente. Se nao houver correspondencia unica, peca esclarecimento sem transferir nem acionar o rodizio.'
      : '';
    const politicaSetor = setor
      ? '\nPara atendimento humano sem nome, interprete o assunto da conversa usando LISTA_DE_SETORES. Se houver um unico setor adequado, chame transferir_para_setor com seu ID. Se nao houver setor claro, chame transferir_atendimento com atendenteId null.'
      : '';
    const saudacao = contexto.saudacao_inicial
      ? '\nNa primeira resposta de texto, comece com esta saudacao, adaptando apenas a pontuacao: ' + contexto.saudacao_inicial
      : '';
    // A saida Other segue para o texto da triagem, sem autorizar uma acao no CRM.
    const resposta = await this.completar(institucional?'OPENAI_INSTITUCIONAL':'OPENAI_TRIAGEM',
      institucional?config.modeloInstitucional:config.modeloTriagem,
      config.global+'\n'+regras+politicaTransferencia+politicaNominal+politicaSetor+saudacao,entrada,falas,dados,
      diagnostico,podeTransferir ? transferir : undefined,contexto.equipe,setor,resumoAtivo);
    return resposta === null ? {intencao,transferencia:true} : {intencao,texto:resposta};
  }
}
