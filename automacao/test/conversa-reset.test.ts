import assert from "node:assert/strict";
import test from "node:test";
import { identificarComando } from "../src/conversa/agente/comandos.js";
import { criarTurnoWebhook } from "../src/conversa/agente/turno-webhook.js";
import type { MensagemRecebida } from "../src/conversa/entrada.js";

const comando = { chave:"automacao.comando_reset", valor:"reiniciar" };
const confirmacao = { chave:"automacao.comando_reset_texto_confirmacao", valor:"Contexto zerado." };
const mensagem: MensagemRecebida = {
  provedor:"meta",instancia:"hml",telefone:"5511999990001",mensagemId:"wamid.fixture",
  mensagemRespondidaId:null,conteudo:{tipo:"texto",texto:" REINICIAR "},
};

function cenario(status = "EM_IA", falhaMemoria = false) {
  const passos: string[] = [];
  const inesperado = async () => { throw new Error("OPERACAO_INESPERADA"); };
  const processar = criarTurnoWebhook({SYNAPSE_TOKEN_INTERNO:"fixture"},{
    modelos:{modeloRouter:"router",modeloInstitucional:"inst",modeloTriagem:"triagem"},
    memoria:{historico:inesperado,registrarTurno:inesperado,async resetar(lead,atendimento) {
      assert.equal(lead,"lead-fixture");
      assert.equal(atendimento,"atual");
      passos.push("limpar");
      if (falhaMemoria) throw new Error("BANCO_FORA");
    }},
    agente:{prompts:{listarPrompts:inesperado},modelo:{responderComBanco:inesperado},
      canal:{async enviar(telefone,texto) {
        assert.equal(telefone,mensagem.telefone);
        assert.equal(texto,confirmacao.valor);
        passos.push("enviar");
        return "wamid.confirmacao";
      }}},
    http:{async chamar(url,headers,corpo) {
      assert.equal(headers["X-Synapse-Token"],"fixture");
      if (url.endsWith("/automation-config")) {
        passos.push("config");
        return {parametros:[comando,confirmacao]};
      }
      if (url.includes("/mensagens-recebidas/atendimento")) {
        assert.equal(new URL(url).searchParams.get("idExterno"),mensagem.mensagemId);
        passos.push("vinculo");
        return {atendimentoId:"atual",leadId:"lead-fixture",ativo:status!=="FINALIZADO",status};
      }
      if (url.endsWith("/atual/envios-automacao/reservas")) {
        assert.deepEqual(corpo,{chave:"conversa:job"});
        passos.push("reserva");
        return {chave:"conversa:job",atendimentoId:"atual",novaReserva:true};
      }
      if (url.endsWith("/atual/mensagens-enviadas")) {
        assert.deepEqual(corpo,{wamid:"wamid.confirmacao",tipo:"TEXTO",conteudo:confirmacao.valor,
          chaveDeEnvio:"conversa:job",origemTipo:"RESPOSTA_IA",origemExecucaoId:"ia_job"});
        passos.push("registro");
        return {};
      }
      return inesperado();
    }},
  });
  return {passos,executar:()=>processar("job",mensagem,d=>passos.push(d))};
}

test("reset so reconhece o literal vigente e respeita a prioridade do reset geral", () => {
  const padrao = {...comando,valor:"#reset"};
  assert.deepEqual(identificarComando(" #RESET ",[padrao]), {
    tipo:"reset",confirmacao:"Certo, reiniciei o contexto deste atendimento. Como posso ajudar?",
  });
  assert.deepEqual(identificarComando(" #reset ",[comando]),{tipo:"ignorado"});
  assert.deepEqual(identificarComando("#reset",[]),{tipo:"ignorado"});
  assert.deepEqual(identificarComando("#reset",[{...padrao,valor:" "}]),{tipo:"ignorado"});
  assert.deepEqual(identificarComando("#resetar",[padrao]),{tipo:"ignorado"});
  assert.deepEqual(identificarComando("pode reiniciar",[comando]),{tipo:"mensagem"});
  assert.deepEqual(identificarComando("#reset",[padrao,{chave:"automacao.comando_reset_geral",valor:"#reset"}]),
    {tipo:"ignorado"});
  assert.throws(()=>identificarComando("#reset",[padrao,padrao]),/CONFIGURACAO_RESET_INVALIDA/);
});

test("reset limpa a sessao antes de confirmar e nao repete a devolucao do CRM", async () => {
  const {passos,executar} = cenario();
  assert.equal(await executar(),"RESET_CONFIRMADO");
  assert.deepEqual(passos,["config","vinculo","limpar","RESET_MEMORIA_LIMPA","vinculo","reserva","enviar",
    "ENVIO_ACEITO_PELO_PROVEDOR","registro","REGISTRO_CONCLUIDO_NO_CRM"]);
});

test("reset nao limpa sessao fora da IA nem envia confirmacao se a limpeza falhar", async () => {
  for (const status of ["EM_ATENDIMENTO","FINALIZADO"]) {
    const {passos,executar} = cenario(status);
    assert.equal(await executar(),"ATENDIMENTO_FORA_DA_IA");
    assert.deepEqual(passos,["config","vinculo"]);
  }
  const {passos,executar} = cenario("EM_IA",true);
  await assert.rejects(executar(),/RESET_MEMORIA_NAO_LIMPA/);
  assert.deepEqual(passos,["config","vinculo","limpar"]);
});
