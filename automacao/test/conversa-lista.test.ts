import assert from "node:assert/strict";
import test from "node:test";
import { canalLista } from "../src/conversa/envio-lista.js";
import { opcoesTransferencia } from "../src/conversa/agente/opcoes-transferencia.js";
import type { ConfiguracaoProvedor } from "../src/followup/provedores/contratos.js";

test("lista usa operacao e ID de opcao de cada provedor, sem enviar fora da lista de teste", async () => {
  const base = "https://provedor.invalid", token = "fixture", telefone = "5511999990001";
  const canais: ConfiguracaoProvedor[] = [
    {tipo:"meta",base,token,numero:"num"},
    {tipo:"evolution",base,token,instancia:"hml"},
    {tipo:"z-api",base,token,instancia:"hml",clientToken:"fixture"},
  ];
  for (const config of canais) {
    const lista = {texto:"Escolha",titulo:"Atendentes",botao:"Ver",opcoes:[{id:"op1",titulo:"Ana"}]};
    let chamadas = 0;
    const canal = canalLista(config,{chamar:async (url,_headers,corpo)=>{
      chamadas++;
      if (config.tipo==="meta") {
        assert.equal(url,base+"/num/messages");
        assert.match(JSON.stringify(corpo),/"interactive":\{"type":"list".*"id":"op1"/);
        return {messages:[{id:"meta"}]};
      }
      if (config.tipo==="evolution") {
        assert.equal(url,base+"/message/sendList/hml");
        assert.deepEqual(corpo,{
          number:telefone,title:"Atendentes",description:"Escolha",buttonText:"Ver",footerText:"",
          sections:[{title:"Atendentes",rows:[{title:"Ana",rowId:"op1"}]}],
        });
        return {key:{fromMe:true,id:"evolution"}};
      }
      assert.ok(url.endsWith("/send-option-list"));
      assert.match(JSON.stringify(corpo),/"optionList".*"id":"op1"/);
      return {messageId:"z-api"};
    }}, new Set([telefone]));
    await assert.rejects(canal.enviar("5511999990002",lista),/NUMERO_NAO_PERMITIDO/);
    assert.equal(await canal.enviar(telefone,lista),config.tipo);
    assert.equal(chamadas,1);
  }
});

test("opcao nao pode mudar de atendimento ou ser usada depois do vencimento", () => {
  const agora = Date.parse("2026-11-30T15:00:00Z");
  const usuarioId = "11111111-1111-4111-8111-111111111111";
  const titular = opcoesTransferencia("fixture",["at1"],agora);
  const id = titular.listar([{usuarioId,nome:"Ana"}])[0]!.id;
  assert.equal(titular.resolver(id),usuarioId);
  assert.equal(opcoesTransferencia("fixture",["at2"],agora).resolver(id),null);
  assert.equal(opcoesTransferencia("fixture",["at1"],agora+31*60_000).resolver(id),null);
});
