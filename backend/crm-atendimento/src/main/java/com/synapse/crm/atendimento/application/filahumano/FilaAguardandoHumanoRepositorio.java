package com.synapse.crm.atendimento.application.filahumano;

import java.time.Instant;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import com.synapse.crm.atendimento.domain.filahumano.MotivoSaidaDaFila;

/**
 * Escrita da fila "aguardando humano". Toda operacao exige a transacao do pool do chat em contexto de servico, a
 * mesma que segura o lock de distribuicao da Automacao.
 */
public interface FilaAguardandoHumanoRepositorio extends LeituraDaFilaAguardandoHumano {

    Optional<Instant> entradaAtivaDesde(UUID atendimentoId);

    /**
     * Coloca na fila, ou, se ja estiver, mantem a posicao e passa a valer o setor pedido agora. Chame com o lock de
     * distribuicao em maos.
     */
    Entrada entrar(UUID atendimentoId, UUID setorId, Instant quando);

    /**
     * O ativo mais antigo ainda nao visto nesta rodada, travado ({@code FOR UPDATE SKIP LOCKED}). Itens de um setor
     * sem destino ficam de fora, a menos que o atendimento ja tenha saido da IA: esses precisam ser fechados.
     */
    Optional<ItemDaFila> proximoParaProcessar(
            Set<UUID> itensVistos, Set<UUID> setoresSemDestino, boolean semSetorSemDestino);

    /** @param atendenteDestinoId so preenchido quando o motivo e {@code DISTRIBUIDO} */
    void encerrar(UUID itemId, MotivoSaidaDaFila motivo, UUID atendenteDestinoId, Instant quando);

    record Entrada(Instant aguardandoDesde, boolean primeiraVez) {}

    /** @param setorId {@code null} quando a Automacao nao pediu setor */
    record ItemDaFila(UUID id, UUID atendimentoId, UUID setorId, Instant entrouEm) {}
}
