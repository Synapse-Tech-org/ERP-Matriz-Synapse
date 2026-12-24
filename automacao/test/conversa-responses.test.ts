import test from 'node:test';
import assert from 'node:assert/strict';
import { modeloOpenAI } from '../src/conversa/agente/openai.js';
import { DiagnosticoTurno } from '../src/conversa/diagnostico-turno.js';

const config = {modeloRouter:'router',modeloInstitucional:'faq',modeloTriagem:'gpt-6-luna',
  global:'global',router:'rotear',institucional:'faq',triagem:'triagem',contexto:'contexto',contextoInstitucional:'info'};
const chamada = {type:'function_call',status:'completed',call_id:'call_123',name:'transferir_atendimento',
  arguments:JSON.stringify({atendenteId:null,informacoes:{solicitacao:'Cervejeira',cpfInformado:null}})};
const final = {type:'message',role:'assistant',phase:'final_answer',status:'completed',
  content:[{type:'output_text',text:'Qual equipamento?'}]};
function caso(output:unknown[], tenant='disbrel', institucional=false, status='completed') {
  const urls:string[] = [];
  const cards: (string|undefined)[] = [];
  const diagnostico = new DiagnosticoTurno();
  const modelo = modeloOpenAI({OPENAI_API_KEY:'fixture',SYNAPSE_TENANT_CODIGO:tenant},{
    async chamar(url,_headers,body) {
      urls.push(url);
      if (url.endsWith('/chat/completions')) return {choices:[{finish_reason:'stop',message:{
        content:urls.length===1 ? (institucional?'DUVIDA_INSTITUCIONAL':'TRIAGEM_OU_TRANSFERENCIA') : 'chat'}}]};
      const b = body as {input:{content:string}[]; tools:{name:string}[]; store:boolean; tool_choice:string; reasoning:unknown};
      assert.equal(b.input.at(-1)?.content,'mensagem privada');
      assert.equal(b.tools[0]?.name,'transferir_atendimento');
      assert.equal(b.store,false);
      assert.equal(b.tool_choice,'auto');
      assert.deepEqual(b.reasoning,{effort:'none'});
      return {id:'resp_1234567890',output,status};
    }
  },true,true);
  const executar = () => modelo.responder(config,'mensagem privada',[],{faq:[],equipe:[]},
    async (_id,card)=>{cards.push(card);},undefined,diagnostico,true);
  return {executar,urls,cards,diagnostico};
}

test('Disbrel: somente a triagem usa Responses; painel mascara input e identifica o retorno',async()=>{
  const c = caso([{type:'reasoning'},{...final,phase:'commentary'},final]);
  assert.deepEqual(await c.executar(),{intencao:'TRIAGEM_OU_TRANSFERENCIA',texto:'Qual equipamento?'});
  assert.deepEqual(c.urls,['https://api.openai.com/v1/chat/completions','https://api.openai.com/v1/responses']);
  const eventos = c.diagnostico.eventos();
  const pedido = eventos.find(e=>e.caminho==='OPENAI_TRIAGEM' && e.pedido)?.pedido;
  assert.equal(pedido?.endpoint,'/v1/responses');
  assert.ok(Array.isArray(pedido.corpo?.input));
  assert.doesNotMatch(JSON.stringify(eventos),/mensagem privada/);
  assert.equal(eventos.at(-1)?.conclusaoOpenAi,'resp_1234567890');
  for (const outro of [caso([],'disbrel',true),caso([],'outro')]) {
    await outro.executar();
    assert.equal(outro.urls.length,2);
    assert.ok(outro.urls.every(u=>u.endsWith('/chat/completions')));
  }
});

test('Responses: funcao encaminha uma vez com os dados para o card',async()=>{
  const c = caso([chamada]);
  assert.deepEqual(await c.executar(),{intencao:'TRIAGEM_OU_TRANSFERENCIA',transferencia:true});
  assert.equal(c.cards.length,1);
  assert.match(c.cards[0]!,/Cervejeira/);
});

test('Responses: nao transfere em caso de retorno incompleto ou ambiguo',async()=>{
  for (const c of [caso([chamada],'disbrel',false,'incomplete'),caso([chamada,chamada]),
    caso([final,final]),caso([]),caso([{...chamada,name:'outra'}])]) {
    await assert.rejects(c.executar,/AGENTE_RESPOSTA_INCOMPLETA|FERRAMENTA_NAO_PERMITIDA/);
    assert.deepEqual(c.cards,[]);
  }
});
