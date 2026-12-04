import assert from "node:assert/strict";
import test from "node:test";
import { criarTurnoWebhook } from "../src/conversa/agente/turno-webhook.js";
import type { PendenciaAtendente, PendenciasAtendente } from "../src/conversa/agente/pendencia-atendente.js";
import type { MensagemRecebida } from "../src/conversa/entrada.js";
import type { ListaConversa } from "../src/conversa/envio-lista.js";
import { FalhaIntegracao } from "../src/followup/http.js";

const lead = "dddddddd-1111-4111-8111-111111111111";
const anterior = "aaaaaaaa-1111-4111-8111-111111111111";
const novo = "bbbbbbbb-1111-4111-8111-111111111111";
const atendente = "cccccccc-1111-4111-8111-111111111111";
const comando: MensagemRecebida = { provedor:"meta", instancia:"teste", telefone:"5511999990000",
  mensagemId:"m1", mensagemRespondidaId:null, conteudo:{tipo:"texto",texto:" #SAIR "} };

function montar(falharEnvio = false) {
  const passos: string[] = [];
  let lista: ListaConversa | undefined;
  let pendencia: PendenciaAtendente | null = null;
  let finalizado = false;
  let transferido = false;
  const pendencias: PendenciasAtendente = {
    async abrir(contato,p) { assert.equal(contato.leadId,lead); passos.push("abrir"); pendencia = p; },
    async aberta() { return pendencia; },
    async reivindicar() { passos.push("reivindicar"); return true; },
    async resolver(_id,concluida) { assert.equal(concluida,true); passos.push("resolver"); pendencia = null; },
    async limparCiclo(id) { assert.equal(id,anterior); passos.push("limpar"); },
  };
  const turno = criarTurnoWebhook({SYNAPSE_TOKEN_INTERNO:"interno"},{
    pendencias,
    suprimirAvaliacao:async id => {assert.equal(id,anterior);passos.push("suprimir avaliacao");},
    memoria:{historico:async()=>[],registrarTurno:async()=>{throw new Error("Nao deve usar IA");},
      resetar:async()=>{throw new Error("#sair usa a limpeza do ciclo, nao o reset");}},
    modelos:{modeloRouter:"router",modeloInstitucional:"inst",modeloTriagem:"triagem"},
    agente:{canal:{enviar:async()=>{throw new Error("Nao deve enviar texto sem aviso");}},
      prompts:{listarPrompts:async()=>[]},modelo:{responderComBanco:async()=>{throw new Error("Nao deve usar IA");}}},
    listas:{enviar:async(_telefone,l) => {
      passos.push("enviar");
      if (falharEnvio) throw new FalhaIntegracao("HTTP_400",400);
      lista = l; return "aceite";
    }},
    http:{chamar:async(url,headers,corpo)=>{
      const caminho = new URL(url);
      if (caminho.searchParams.has("idExterno")) {
        const primeiro = caminho.searchParams.get("idExterno")==="m1";
        return {leadId:lead,atendimentoId:primeiro?anterior:novo,
          ativo:primeiro ? !finalizado : true,
          status:primeiro || transferido ? "EM_ATENDIMENTO" : "EM_IA"};
      }
      if (url.endsWith("/atendentes/disponiveis")) return [{usuarioId:atendente,nome:"Ana"}];
      if (url.endsWith("/automation-config")) return {parametros:[{chave:"transferencia.por_lista",valor:"false"}]};
      if (url.endsWith("/reservas")) {
        passos.push("reserva"); return {atendimentoId:anterior,novaReserva:true,...corpo as object};
      }
      if (url.endsWith("/mensagens-enviadas")) { passos.push("registro"); return {}; }
      if (url.endsWith("/"+anterior+"/finalizar")) {
        assert.ok(headers["Idempotency-Key"]);
        passos.push("finalizar"); finalizado = true;
        return {leadId:lead,atendimentoId:anterior,status:"FINALIZADO"};
      }
      if (url.endsWith("/faq/ativas") || url.endsWith("/mensagens-sistema")) return [];
      if (url.endsWith("/"+novo+"/transferir")) {
        assert.equal(finalizado,true);
        assert.deepEqual(corpo,{atendenteId:atendente});
        transferido = true; passos.push("transferir");
        return {atendimentoId:novo,atendenteId:atendente,status:"EM_ATENDIMENTO"};
      }
      throw new Error("ROTA_INESPERADA");
    }},
  });
  return {turno,passos,opcao:()=>lista?.opcoes[0]?.id};
}

test("#sair envia lista com atendente humano, finaliza e transfere somente o novo atendimento", async () => {
  const { turno,passos,opcao } = montar();
  assert.equal(await turno("saida",comando),"SAIR_AGUARDANDO_ESCOLHA_ATENDENTE");
  assert.deepEqual(passos,["reserva","enviar","abrir","registro","suprimir avaliacao","finalizar","limpar"]);
  const opcaoId = opcao()!;
  const clique: MensagemRecebida = {...comando,mensagemId:"m2",
    conteudo:{tipo:"clique",origem:"lista",opcaoId,rotulo:"Ana"}};
  assert.equal(await turno("clique",clique),"TRANSFERIDO_NO_CRM");
  assert.deepEqual(passos.slice(-3),["reivindicar","transferir","resolver"]);
  await turno("repetido",clique);
  assert.equal(passos.filter(p=>p==="transferir").length,1);
});

test("#sair sem aceite da lista nao encerra o atendimento e nao abre pendencia", async () => {
  const { turno,passos } = montar(true);
  await assert.rejects(turno("saida",comando),/PROVEDOR_LISTA_HTTP_400/);
  assert.deepEqual(passos,["reserva","enviar"]);
});
