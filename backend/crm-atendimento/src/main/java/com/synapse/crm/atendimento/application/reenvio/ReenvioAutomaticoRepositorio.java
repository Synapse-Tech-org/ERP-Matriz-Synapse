package com.synapse.crm.atendimento.application.reenvio;

import java.time.Duration;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

/**
 * Porta do reenvio automatico (E251). Sem tabela nova: o agendamento e uma linha da propria outbox de
 * envio, com {@code proxima_tentativa_em} no futuro — o mesmo mecanismo duravel que ja sobrevive a
 * restart e e disputado por mais de uma replica com {@code SKIP LOCKED}.
 */
public interface ReenvioAutomaticoRepositorio {

    /**
     * Le a mensagem e <b>trava a linha</b> ate o fim da transacao: duas execucoes concorrentes para a mesma
     * mensagem se enfileiram aqui, e a segunda ja encontra o reenvio marcado. Vazio se a mensagem nao existe.
     */
    Optional<MensagemParaReenvio> bloquearParaReenvio(UUID mensagemId);

    /**
     * Cria a nova tentativa a partir do envio original: copia da linha da outbox, com id deterministico
     * (a mesma mensagem nunca gera duas linhas), devida em {@code agora + atraso}. Na mesma transacao a
     * mensagem volta a {@code PENDENTE} — a unica excecao ao "falha e terminal" — e recebe a marca de que
     * houve reenvio automatico.
     *
     * @return {@code false} quando a linha ja existia (outra execucao agendou antes); nada e alterado
     */
    boolean agendar(MensagemParaReenvio mensagem, Instant agora, Duration atraso);
}
