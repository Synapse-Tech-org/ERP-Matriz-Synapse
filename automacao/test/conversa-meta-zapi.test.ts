import assert from 'node:assert/strict';
import test from 'node:test';
import Fastify from 'fastify';
import type { MensagemRecebida } from '../src/conversa/entrada.js';
import { EntradaMeta } from '../src/conversa/meta.js';
import { registrarWebhookConversa } from '../src/conversa/webhook.js';
import { EntradaZApi } from '../src/conversa/z-api.js';

test('Meta separa mensagens do lote e preserva a identidade do clique, nao dos status', () => {
  const from = '5511999990000';
  const messages = [
    { from, id: 'a', type: 'text', text: { body: 'Nao' } },
    { from, id: 'b', type: 'interactive', context: { id: 'menu' },
      interactive: { type: 'list_reply', list_reply: { id: 'fila', title: 'Equipe' } } },
    { from, id: 'c', group_id: 'grupo', type: 'text', text: { body: 'ignorar' } },
  ];
  const changes = ['outro', 'canal'].map(numero => ({ field: 'messages',
    value: { metadata: { phone_number_id: numero }, messages, statuses: [{ id: 's' }] } }));
  const eventos = new EntradaMeta('canal').normalizar({ object: 'whatsapp_business_account', entry: [{ changes }] });
  assert.deepEqual(eventos.map(e => e.mensagemId), ['a', 'b']);
  assert.equal(eventos[1]?.mensagemRespondidaId, 'menu');
  assert.deepEqual(eventos[1]?.conteudo, { tipo: 'clique', origem: 'lista', opcaoId: 'fila', rotulo: 'Equipe' });
});

test('Z-API nao confunde um clique com texto nem processa callbacks de entrega ou eco', () => {
  const adaptador = new EntradaZApi('teste');
  const msg = { instanceId: 'teste', type: 'ReceivedCallback', fromMe: false, messageId: 'clique',
    referenceMessageId: 'pergunta', momment: 1, phone: '5511999990000', text: { message: 'Nao' },
    buttonsResponseMessage: { buttonId: 'recusar', message: 'Nao' } };
  const [evento] = adaptador.normalizar(msg);
  assert.equal(evento?.mensagemRespondidaId, 'pergunta');
  assert.deepEqual(evento?.conteudo, { tipo: 'clique', origem: 'botao', opcaoId: 'recusar', rotulo: 'Nao' });
  for (const alteracao of [{ type: 'DeliveryCallback' }, { fromMe: true }, { instanceId: 'outra' },
    { isGroup: true }, { buttonsResponseMessage: {} }, { pollVote: {} }]) {
    assert.deepEqual(adaptador.normalizar({ ...msg, ...alteracao }), []);
  }
});

const callbackZApi = { instanceId: 'teste', type: 'ReceivedCallback', fromMe: false, messageId: 'clique',
  referenceMessageId: 'followup', momment: 1, phone: '5511999990000' };
const recusa = { tipo: 'clique', origem: 'botao', opcaoId: 'ev06_followup_nao', rotulo: 'Nao' };

test('Z-API le buttonReply como clique, preservando ID e referencia', () => {
  const adaptador = new EntradaZApi('teste');
  for (const buttonReply of [{id:recusa.opcaoId,text:recusa.rotulo},
    {buttonId:recusa.opcaoId,message:recusa.rotulo},
    {selectedButtonId:recusa.opcaoId,selectedDisplayText:recusa.rotulo}]) {
    const [evento] = adaptador.normalizar({...callbackZApi,buttonReply});
    assert.equal(evento?.mensagemId,'clique');
    assert.equal(evento?.mensagemRespondidaId,'followup');
    assert.deepEqual(evento?.conteudo,recusa);
  }
  for (const campos of [{buttonReply: {text:'Nao'}}, {buttonReply: {id:recusa.opcaoId}},
    {buttonReply: {id:recusa.opcaoId,buttonId:'outro',text:'Nao'}},
    {buttonReply: {id:recusa.opcaoId,text:'Nao'}, buttonsResponseMessage: {buttonId:'outro',message:'Sim'}}]) {
    assert.deepEqual(adaptador.normalizar({...callbackZApi,...campos,text:{message:'Nao'}}),[]);
  }
});

test('webhook autenticado enfileira buttonReply com referencia ao follow-up', async t => {
  const app = Fastify();
  t.after(() => app.close());
  const recebidas: MensagemRecebida[] = [];
  registrarWebhookConversa(app,() => ({token:'fixture',adaptador:new EntradaZApi('teste'),numeros:null,
    enfileirar:async (_id,m) => { recebidas.push(m); return true; },registrarDescartes:async () => {}}));
  const resposta = await app.inject({method:'POST',url:'/internal/v1/conversa/eventos',
    headers:{'x-synapse-webhook-token':'fixture','x-synapse-evento-id':'11111111-1111-4111-8111-111111111111'},
    payload:{...callbackZApi,buttonReply:{id:recusa.opcaoId,title:recusa.rotulo}}});
  assert.equal(resposta.statusCode,202);
  assert.equal(recebidas.length,1);
  assert.equal(recebidas[0]?.mensagemRespondidaId,'followup');
  assert.deepEqual(recebidas[0]?.conteudo,recusa);
});
