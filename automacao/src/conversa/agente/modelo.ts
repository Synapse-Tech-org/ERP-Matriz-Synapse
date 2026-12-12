import type { ObservacaoHttp, TransporteJson } from '../../followup/http.js';
import { objeto, texto } from '../json.js';
import { lerPrompts, preencherContexto, type Parametro } from './prompts.js';
import { instrucoesPerfil } from './perfil.js';
import { destinoDaFerramenta, ferramentaTransferencia, ferramentaTransferenciaSetor, setorDaFerramenta,
  type TransferirAtendimento } from './transferencia.js';
import { lerIntencao, promptComContratoDeIntencao } from './intencao.js';
import { diagnosticarHttp } from '../diagnostico-http.js';
import type { RegistrarDecisaoConversa } from '../decisoes.js';
import { normalizarFala, type CaminhoModelo, type DiagnosticoTurno } from '../diagnostico-turno.js';
import { instrucoesConsultivas, omitirCpf, type JornadaConsultiva } from './jornada-consultiva.js';
import type { Atendente } from './opcoes-transferencia.js';
import type { SetorTriagem } from '../crm/equipe.js';

interface RoteamentoSetor {
  listar(): Promise<readonly SetorTriagem[]>;
  transferir(id: string | undefined): Promise<void>;
}

export interface DadosAtendimento {
  faq:unknown; equipe:readonly Atendente[]; triagem?:unknown; instrucao_operacional_transferencia?:string;
  data_hora_atual?:string; faq_horario?:unknown; atendente_escolhido?:unknown;
  saudacao_inicial?:string;
  roteamentoSetor?: RoteamentoSetor;
  consultiva?: JornadaConsultiva;
}

type Fala = { role:'user'|'assistant'; content:string };
type RespostaModelo = { intencao:string; texto:string } | { intencao:string; transferencia:true };
export interface ConfiguracaoModelo {
  modeloRouter:string; modeloInstitucional:string; modeloTriagem:string;
  global:string; router:string; institucional:string; triagem:string;
  contexto:string; contextoInstitucional:string;
}
export class ModeloDeAtendimento {
  constructor(private readonly http: TransporteJson, private readonly urlBase: string, private readonly token: string) {}

  async responderComBanco(repositorio: { listarPrompts(): Promise<Parametro[]> },
    modelos: Pick<ConfiguracaoModelo, 'modeloRouter'|'modeloInstitucional'|'modeloTriagem'>,
    mensagem:string, historico:unknown[], contexto:DadosAtendimento, instrucaoTurno = '',
    transferir?: TransferirAtendimento, registrar?: RegistrarDecisaoConversa, diagnostico?: DiagnosticoTurno) {
    // Uma leitura por mensagem: as duas chamadas usam a mesma configuracao.
    const parametros = await repositorio.listarPrompts();
    const prompts = lerPrompts(parametros);
    const perfil = contexto.consultiva ? parametros.filter(p=>p.chave!=="ia.perfil.nome") : parametros;
    prompts.global = [prompts.global, instrucoesPerfil(perfil),instrucaoTurno].filter(Boolean).join('\n');
    return this.responder({...modelos,...prompts}, mensagem, historico, contexto, transferir, registrar, diagnostico);
  }

  private async completar(etapa:CaminhoModelo, model:string, sistema:string, entrada:Fala, historico:Fala[],
    dados:Fala | undefined, diagnostico?: DiagnosticoTurno, transferir?: TransferirAtendimento, equipe:readonly Atendente[] = [],
    setor?: { opcoes: readonly SetorTriagem[]; transferir: RoteamentoSetor['transferir'] },
    consultiva?: JornadaConsultiva, registrar?: RegistrarDecisaoConversa) {
    if (!model.trim() || !sistema.trim()) throw new Error('AGENTE_CONFIGURACAO_INCOMPLETA');
    // Luna aceita function calling no Chat Completions apenas sem reasoning.
    const funcao = ferramentaTransferencia.function;
    const ids = [...new Set(equipe.map(a => a.usuarioId))];
    const ferramenta = ids.length <= 100 ? {...ferramentaTransferencia,function:{...funcao,
      parameters:{...funcao.parameters,properties:{atendenteId:{...funcao.parameters.properties.atendenteId,
        enum:[null,...ids]}}}}} : ferramentaTransferencia;
    const ferramentasBase = setor ? [ferramenta, ferramentaTransferenciaSetor] : [ferramenta];
    const ferramentas = transferir ? {tools: consultiva ? ferramentasBase.map(t => ({...t,function:{...t.function,
      parameters:{...t.function.parameters,properties:{...t.function.parameters.properties,
        necessidade:{type:'string',description:'Trecho da fala do cliente que identifica produto ou problema.'}},
        required:[...t.function.parameters.required,'necessidade']}}})) : ferramentasBase,parallel_tool_calls:false} : {};
    const raciocinio = model === 'gpt-6-luna' && (transferir || consultiva) ? {reasoning_effort:"none" as const} : {};
    const falas = [...(dados ? [dados] : []), ...historico, entrada];
    if (diagnostico) {
      const chaveEntrada = normalizarFala(entrada.content);
      diagnostico.registrar("MODELO_PEDIDO", {
        mensagens: falas.length + 1, historicoCliente: historico.filter(f => f.role==='user').length,
        historicoIa: historico.filter(f => f.role==='assistant').length,
        historicoIgualEntrada: historico.filter(f => f.role==='user' && normalizarFala(f.content)===chaveEntrada).length,
        caracteresEntrada: entrada.content.length, caracteresSistema: sistema.length,
        caracteresContexto: dados?.content.length ?? 0, ferramentas: transferir ? (setor ? 2 : 1) : 0,
      }, { caminho: etapa, pedido: {
        endpoint:"/v1/chat/completions",modelo:model,instrucoes:sistema,
        mensagens:[{papel:"system",origem:"sistema",caracteres:sistema.length},
          ...(dados ? [{papel:"user",origem:"contexto_crm",caracteres:dados.content.length} as const] : []),
          ...historico.map(f => ({papel:f.role,origem:"historico" as const,caracteres:f.content.length})),
          {papel:entrada.role,origem:"mensagem_atual",caracteres:entrada.content.length}],
        ferramentas:transferir ? ferramentasBase.map(f=>f.function.name) : [],
        ...(raciocinio.reasoning_effort ? {raciocinio:raciocinio.reasoning_effort} : {}),
      } });
    }
    const observar = diagnostico && (({ requisicao, ...medidas }: ObservacaoHttp) =>
      diagnostico.registrar("MODELO_HTTP", medidas, { caminho:etapa, ...(requisicao ? { requisicaoOpenAi:requisicao } : {}) }));
    const r = objeto(await diagnosticarHttp(etapa, () => this.http.chamar(this.urlBase.replace(/\/$/,'') + '/chat/completions',
      {Authorization:'Bearer '+this.token},{model,messages:[{role:'system',content:sistema},...falas],
        ...ferramentas,...raciocinio}, observar)));
    const primeira = objeto(Array.isArray(r.choices)?r.choices[0]:null);
    const mensagem = objeto(primeira.message);
    const resposta = texto(mensagem.content);
    diagnostico?.resultadoModelo(etapa, Array.isArray(r.choices) ? r.choices.length : 0,
      primeira.finish_reason === 'tool_calls', resposta, r.id);
    if (primeira.finish_reason === 'tool_calls') {
      if (consultiva && !transferir) {
        registrar?.('TRIAGEM_COLETA_PENDENTE');
        return 'Qual produto voc\u00ea procura ou em qual equipamento precisa de suporte?';
      }
      const chamadas = mensagem.tool_calls;
      if (!transferir || !Array.isArray(chamadas) || chamadas.length !== 1)
        throw new Error('FERRAMENTA_NAO_PERMITIDA');
      const chamada = objeto(chamadas[0]);
      const funcao = objeto(chamada.function);
      if (chamada.type !== 'function') throw new Error('FERRAMENTA_NAO_PERMITIDA');
      let argumentos = funcao.arguments;
      if (consultiva) {
        let dados: Record<string,unknown> = {};
        try { dados = objeto(JSON.parse(typeof argumentos==='string' ? argumentos : 'null')); } catch { /* Argumento invalido. */ }
        const { necessidade, ...destino } = dados;
        if (!consultiva.cpfInformado || !consultiva.conferirNecessidade(necessidade)) {
          registrar?.('TRIAGEM_COLETA_PENDENTE');
          return 'Qual produto voc\u00ea procura ou em qual equipamento precisa de suporte?';
        }
        argumentos = JSON.stringify(destino);
      }
      if (setor && funcao.name === ferramentaTransferenciaSetor.function.name) {
        await setor.transferir(setorDaFerramenta(argumentos, setor.opcoes));
        return null;
      }
      if (funcao.name !== ferramentaTransferencia.function.name) throw new Error('FERRAMENTA_NAO_PERMITIDA');
      await transferir(destinoDaFerramenta(argumentos));
      return null;
    }
    if (!resposta || primeira.finish_reason !== 'stop') throw new Error('AGENTE_RESPOSTA_INCOMPLETA');
    return consultiva ? omitirCpf(resposta) : resposta;
  }

  async responder(config: ConfiguracaoModelo, mensagem:string, historico:unknown[], contexto: DadosAtendimento,
    transferir?: TransferirAtendimento, registrar?: RegistrarDecisaoConversa, diagnostico?: DiagnosticoTurno): Promise<RespostaModelo> {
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
    const { roteamentoSetor, consultiva, ...dadosCrm } = contexto;
    const podeTransferir = intencao === 'TRIAGEM_OU_TRANSFERENCIA' && (!consultiva || consultiva.cpfInformado);
    // Somente a triagem de transferencia precisa do catalogo de setores.
    const setores = podeTransferir && transferir
      ? await roteamentoSetor?.listar() ?? [] : [];
    const setor = setores.length && roteamentoSetor ? { opcoes:setores, transferir:roteamentoSetor.transferir } : undefined;
    // Dados do CRM nao sao instrucoes de sistema nem autorizam executar ferramentas.
    const preenchido = institucional
      ? preencherContexto(config.contextoInstitucional,{faq:contexto.faq,faq_horario:contexto.faq_horario,
          saudacao_inicial:contexto.saudacao_inicial ?? ""})
      : preencherContexto(config.contexto,dadosCrm);
    const dados:Fala = {role:'user',content:[preenchido,
      podeTransferir && ("LISTA_DE_ATENDENTES: " + JSON.stringify(contexto.equipe)),
      setor && ("LISTA_DE_SETORES: " + JSON.stringify(setor.opcoes)),
      typeof contexto.faq_horario==="string" && contexto.faq_horario && ("Expediente vigente: "+contexto.faq_horario),
      !institucional && (!consultiva || podeTransferir) && contexto.instrucao_operacional_transferencia].filter(Boolean).join("\n")};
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
    const regrasConsultivas = consultiva && !institucional ? '\n'+instrucoesConsultivas(consultiva.cpfInformado) :
      consultiva ? '\nNao use nome proprio para se apresentar e nao repita CPF do cliente.' : '';
    // A saida Other segue para o texto da triagem, sem autorizar uma acao no CRM.
    const resposta = await this.completar(institucional?'OPENAI_INSTITUCIONAL':'OPENAI_TRIAGEM',
      institucional?config.modeloInstitucional:config.modeloTriagem,
      config.global+'\n'+regras+politicaTransferencia+politicaNominal+politicaSetor+saudacao+regrasConsultivas,entrada,falas,dados,
      diagnostico,podeTransferir ? transferir : undefined,contexto.equipe,setor,consultiva,registrar);
    return resposta === null ? {intencao,transferencia:true} : {intencao,texto:resposta};
  }
}
