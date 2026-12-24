import { describe, expect, it } from "vitest";

import { ServicoDeNotificacoesTempoReal } from "./servico-notificacoes-tempo-real";
import type { NotificacaoTempoReal } from "./types";

const silenciados = new Set(["atendimento-silenciado"]);
const contexto = {
  usuarioId: "usuario-atual",
  conversaAtiva: null,
  somHabilitado: true,
  visualHabilitado: true,
  chatInternoHabilitado: true,
  atendimentosSilenciados: silenciados,
};

function mensagemDoCliente(atendimentoId: string, mensagemId: string): NotificacaoTempoReal {
  return {
    tipo: "NOVA_MENSAGEM",
    eventoId: `evento-${mensagemId}`,
    dados: {
      atendimentoId, leadId: "lead-1", leadNome: "Maria", mensagemId, remetenteTipo: "LEAD", remetenteId: "lead-1",
      tipo: "TEXTO", conteudo: "Olá", midiaMetadados: null, enviadoEm: "2026-12-10T12:00:00Z",
    },
  } as NotificacaoTempoReal;
}

function transferenciaRecebida(atendimentoId: string): NotificacaoTempoReal {
  return {
    tipo: "TRANSFERENCIA_RECEBIDA",
    eventoId: "evento-transferencia",
    dados: { atendimentoId, leadId: "lead-1", leadNome: "Maria", quemTransferiu: "outro-usuario", ocorridoEm: "2026-12-10T12:00:00Z" },
  } as NotificacaoTempoReal;
}

describe("conversa silenciada (E244)", () => {
  it("mensagem do cliente em conversa silenciada não toca som nem mostra aviso, mas a lista continua atualizando", () => {
    const decisao = new ServicoDeNotificacoesTempoReal().decidir(mensagemDoCliente("atendimento-silenciado", "m1"), { ...contexto, agora: 1_000 });

    expect(decisao).toMatchObject({ exibir: false, tocar: false, atualizarAtendimentos: true });
  });

  it("a mesma mensagem em conversa não silenciada toca e mostra", () => {
    const decisao = new ServicoDeNotificacoesTempoReal().decidir(mensagemDoCliente("outro-atendimento", "m1"), { ...contexto, agora: 1_000 });

    expect(decisao).toMatchObject({ exibir: true, tocar: true });
  });

  it("transferência recebida continua tocando mesmo com a conversa silenciada", () => {
    const decisao = new ServicoDeNotificacoesTempoReal().decidir(transferenciaRecebida("atendimento-silenciado"), { ...contexto, agora: 1_000 });

    expect(decisao).toMatchObject({ exibir: true, tocar: true });
  });

  it("a mensagem silenciada não gasta a janela de som: a próxima de outra conversa ainda toca", () => {
    const servico = new ServicoDeNotificacoesTempoReal();
    servico.decidir(mensagemDoCliente("atendimento-silenciado", "m1"), { ...contexto, agora: 1_000 });

    const seguinte = servico.decidir(mensagemDoCliente("outro-atendimento", "m2"), { ...contexto, agora: 1_100 });

    expect(seguinte?.tocar).toBe(true);
  });

  it("sem a lista de silenciados (contexto antigo), nada muda", () => {
    const semLista = { ...contexto, atendimentosSilenciados: undefined };
    const decisao = new ServicoDeNotificacoesTempoReal().decidir(mensagemDoCliente("atendimento-silenciado", "m1"), { ...semLista, agora: 1_000 });

    expect(decisao).toMatchObject({ exibir: true, tocar: true });
  });
});
