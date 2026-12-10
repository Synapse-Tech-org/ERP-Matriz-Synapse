package com.synapse.crm.atendimento.application;

/**
 * Porta para a janela de expediente da instância ({@code alerta.horario_cliente.*}). Quem a interpreta é o mesmo
 * componente que já decide se um alerta pode ir ao cliente; este módulo não relê as chaves.
 */
public interface ExpedienteDoAtendimento {

    boolean dentroDoExpedienteAgora();
}
