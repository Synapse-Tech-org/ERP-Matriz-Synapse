package com.synapse.crm.atendimento.application.reenvio;

import java.time.Instant;
import java.util.UUID;

/**
 * Retrato da mensagem que falhou, lido com a linha travada, no que importa para decidir o reenvio
 * automatico (E251). So fatos; a decisao e de {@link PoliticaDeReenvioAutomatico}.
 *
 * @param remetenteHumano a mensagem foi escrita por atendente do CRM (inclui a programada); automacao,
 *     campanha e sistema ficam de fora
 * @param possuiEnvioOriginal existe a linha da outbox do envio original: sem ela a mensagem nao saiu do CRM
 * @param reenviadaAutomaticamente ja houve a tentativa automatica desta mensagem (no maximo uma)
 * @param reenviadaManualmente o atendente ja mandou de novo o mesmo conteudo depois desta mensagem
 */
public record MensagemParaReenvio(
        UUID mensagemId,
        Instant enviadoEm,
        UUID atendimentoId,
        UUID leadId,
        boolean remetenteHumano,
        boolean possuiEnvioOriginal,
        boolean falhou,
        boolean reenviadaAutomaticamente,
        boolean reenviadaManualmente,
        boolean atendimentoFinalizado) {}
