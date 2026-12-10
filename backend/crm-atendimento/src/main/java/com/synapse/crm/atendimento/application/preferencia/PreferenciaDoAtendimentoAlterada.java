package com.synapse.crm.atendimento.application.preferencia;

import java.util.UUID;

/**
 * O usuario mudou uma marca pessoal de card. Depois do commit, as outras abas e aparelhos dele revalidam a lista pela
 * fila pessoal. Sem o atendimento nem a marca: o aviso so invalida.
 */
public record PreferenciaDoAtendimentoAlterada(UUID usuarioId) {}
