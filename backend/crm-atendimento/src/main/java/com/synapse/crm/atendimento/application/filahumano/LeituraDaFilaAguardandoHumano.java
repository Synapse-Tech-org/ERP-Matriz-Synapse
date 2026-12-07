package com.synapse.crm.atendimento.application.filahumano;

import java.time.Instant;
import java.util.Collection;
import java.util.Map;
import java.util.UUID;

/**
 * O que as listagens precisam saber da fila. Separada da escrita para as telas nao dependerem de quem enfileira.
 *
 * <p>Os dois metodos de leitura existem porque as duas listagens rodam em pools (e transacoes) diferentes, e a RLS
 * vale por transacao: ler pelo pool errado abriria outra conexao, sem o contexto de quem pediu.
 */
public interface LeituraDaFilaAguardandoHumano {

    /** Chave {@code ia.distribuicao.fila_aguardando_humano}, guardada em memoria por poucos segundos. */
    boolean habilitada();

    /** Entre os informados, os que esperam agora (ativos na fila, ainda na IA e sem atendente) e desde quando. */
    Map<UUID, Instant> aguardandoDesdeNoPoolDoChat(Collection<UUID> atendimentoIds);

    Map<UUID, Instant> aguardandoDesdeNoPoolGeral(Collection<UUID> atendimentoIds);

    /** Para quem monta uma listagem sem a fila: nada espera e nada e consultado. */
    LeituraDaFilaAguardandoHumano DESLIGADA = new LeituraDaFilaAguardandoHumano() {
        @Override
        public boolean habilitada() {
            return false;
        }

        @Override
        public Map<UUID, Instant> aguardandoDesdeNoPoolDoChat(Collection<UUID> atendimentoIds) {
            return Map.of();
        }

        @Override
        public Map<UUID, Instant> aguardandoDesdeNoPoolGeral(Collection<UUID> atendimentoIds) {
            return Map.of();
        }
    };
}
