import assert from "node:assert/strict";
import test from "node:test";
import cookie from "@fastify/cookie";
import Fastify from "fastify";
import { registrarSetorDoVinculo } from "../src/operacao/setor-do-vinculo.js";

const vendas = "11111111-1111-4111-8111-111111111111";
const suporte = "22222222-2222-4222-8222-222222222222";
const chave = "ia.distribuicao.setor_do_vinculo";
const config = "/api/v1/automacao/config";
const rota = "/distribuicao/setor-do-vinculo";
const headers = {cookie:"synapse_automacao=sessao",origin:"https://painel.local"};

test("painel valida setores e grava somente a chave do CRM com o token da sessao", async t=>{
  const app = Fastify();
  t.after(()=>app.close());
  await app.register(cookie);
  let papel = "ADMINISTRADOR", valor = "", chamadas = 0, existe = true;
  app.addHook("onRequest",async req=>{ req.usuarioPainel = {id:"1",nome:"Fixture",papel}; });
  registrarSetorDoVinculo(app,"https://crm.local",async id=> {
    assert.equal(id,"sessao");
    return "token-da-sessao";
  },async (url,op)=>{
    chamadas++;
    const destino = new URL(String(url));
    assert.equal(destino.origin,"https://crm.local");
    assert.equal(new Headers(op?.headers).get("authorization"),"Bearer token-da-sessao");
    assert.equal(op?.redirect,"error");
    if (destino.pathname==="/api/v1/setores") return Response.json({setores:[
      {id:vendas,nome:"Comercial",ativo:true,recebeDaTriagem:true,interno:"privado"},
      {id:suporte,nome:"Suporte",ativo:true,recebeDaTriagem:false},
    ],atribuicoes:[{usuarioId:"privado"}]});
    if (destino.pathname===config) return Response.json(existe ? [{chave,valor}] : []);
    assert.equal(destino.pathname,config+"/"+chave);
    assert.equal(op?.method,"PUT");
    valor = JSON.parse(String(op?.body)).valor;
    return Response.json({chave,valor});
  });
  const resposta = await app.inject({url:rota,headers});
  assert.deepEqual(resposta.json(),{setorId:"",setores:[{id:vendas,nome:"Comercial"}]});
  const salvar = (setorId:string, origem=headers.origin) =>
    app.inject({url:rota,method:"PUT",headers:{...headers,origin:origem},payload:{setorId}});
  assert.equal((await salvar(suporte)).statusCode,400);
  assert.equal((await salvar(vendas)).statusCode,204);
  assert.equal((await app.inject({url:rota,headers})).json().setorId,vendas);
  assert.equal((await salvar("")).statusCode,204);
  assert.equal(valor,"");
  const antes = chamadas;
  assert.equal((await salvar("Vendas")).statusCode,400);
  assert.equal((await salvar(vendas,"")).statusCode,403);
  papel = "ATENDENTE";
  assert.equal((await salvar(vendas)).statusCode,403);
  assert.equal(chamadas,antes);
  papel = "ADMINISTRADOR";
  existe = false;
  assert.equal((await app.inject({url:rota,headers})).statusCode,404);
});
