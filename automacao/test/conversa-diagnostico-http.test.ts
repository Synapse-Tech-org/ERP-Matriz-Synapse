import assert from "node:assert/strict";
import test from "node:test";
import { causaOpenAI, diagnosticarHttp, diagnosticoEnvioConversa, diagnosticoHttpConversa } from "../src/conversa/diagnostico-http.js";
import { HttpJson, FalhaIntegracao } from "../src/followup/http.js";
import { ModeloDeAtendimento } from "../src/conversa/agente/modelo.js";
import { codigoSeguro } from "../src/conversa/runtime.js";

test("a segunda chamada ao modelo distingue triagem e preserva apenas a causa permitida", async () => {
  const http = new HttpJson(1000,async (_url,req) => {
    const pedido = JSON.parse(String(req?.body));
    if (pedido.model==="router")
      return Response.json({choices:[{finish_reason:"stop",message:{content:"TRIAGEM_OU_TRANSFERENCIA"}}]});
    assert.ok(pedido.tools);
    return Response.json({error:{code:"unsupported_parameter",message:"DADO_PRIVADO"}},{status:400});
  },causaOpenAI);
  const modelo = new ModeloDeAtendimento(http,"https://fixture.invalid","fixture");
  await assert.rejects(modelo.responder({
    modeloRouter:"router",modeloTriagem:"triagem",modeloInstitucional:"faq",
    global:"global",router:"router",triagem:"triagem",institucional:"faq",
    contexto:"contexto",contextoInstitucional:"contexto",
  },"teste",[],{faq:[],equipe:[]},async ()=>assert.fail("nao deve transferir")), erro => {
    assert.equal(codigoSeguro(erro),"OPENAI_TRIAGEM_HTTP_400_PARAMETRO_NAO_SUPORTADO");
    assert.doesNotMatch(String(erro),/DADO_PRIVADO/);
    return true;
  });
});

test("429 da OpenAI distingue saldo, cota, gastos e frequencia sem expor o corpo", async () => {
  for (const [code,type,causa] of [
    ["credit_balance_exhausted","insufficient_quota","SALDO_ESGOTADO"],
    ["rate_limit_exceeded","requests","LIMITE_DE_REQUISICOES"],
    [null,"insufficient_quota","COTA_INSUFICIENTE"],
    ["billing_hard_limit_reached",null,"LIMITE_DE_GASTOS"],
    ["privado","desconhecido",""],
  ] as const) {
    const http = new HttpJson(1000,async()=>Response.json({error:{code,type,message:"DADO_PRIVADO"}},{status:429}),causaOpenAI);
    const esperado = "OPENAI_ROUTER_HTTP_429"+(causa ? "_"+causa : "");
    await assert.rejects(diagnosticarHttp("OPENAI_ROUTER",()=>http.chamar("https://fixture.invalid",{},{})),
      {message:esperado});
    assert.equal(diagnosticoHttpConversa(esperado),true);
  }
});

test("causa desconhecida nao vaza e o status do CRM continua disponivel para o retry", async () => {
  assert.equal(causaOpenAI({error:{code:"SEGREDO",message:"DADO_PRIVADO"}}),undefined);
  assert.equal(diagnosticoHttpConversa("OPENAI_ROUTER_HTTP_400_SEGREDO"),false);
  await assert.rejects(diagnosticarHttp("CRM_BUSCA_ATENDIMENTO",async ()=>{
    throw new FalhaIntegracao("DADO_PRIVADO",404);
  }), erro => {
    assert.ok(erro instanceof FalhaIntegracao);
    assert.equal(erro.status,404);
    assert.equal(codigoSeguro(erro),"CRM_BUSCA_ATENDIMENTO_HTTP_404");
    return true;
  });
});
test("diagnostico de envio diferencia HTTP, contrato e erros desconhecidos sem dados externos", () => {
  for (const [erro, codigo] of [
    [new Error("HTTP_400"), "PROVEDOR_LISTA_HTTP_400"],
    [new Error("EVOLUTION_SEM_COMPROVANTE"), "PROVEDOR_LISTA_EVOLUTION_SEM_COMPROVANTE"],
    [new Error("url com dados privados"), "PROVEDOR_LISTA_ENVIO_SEM_COMPROVANTE"],
  ] as const) {
    assert.equal(diagnosticoEnvioConversa("LISTA", erro).message, codigo);
    assert.ok(diagnosticoHttpConversa(codigo));
  }
});
