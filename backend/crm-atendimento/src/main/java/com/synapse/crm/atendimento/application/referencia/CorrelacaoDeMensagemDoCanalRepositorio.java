package com.synapse.crm.atendimento.application.referencia;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

import com.synapse.crm.atendimento.application.MensagemRepositorio.StatusDeEntregaAplicado;
import com.synapse.crm.atendimento.domain.canal.IdentidadeDeMensagemDoCanal;
import com.synapse.crm.atendimento.domain.canal.TradutorDeCanal.StatusComIdentidade;

/** Porta aditiva; nao reescreve IDs ou referencias legadas. */
public interface CorrelacaoDeMensagemDoCanalRepositorio {
    /** Resolve a chave persistida, nunca inferindo alias; exige mesma carteira/conversa e namespace. */
    Optional<IdentidadeDeMensagemDoCanal> resolverCitacao(UUID mensagemResposta, Instant enviadaEm, UUID atendimentoDestino,
            String provedor, String instancia);
    /** False preserva o vinculo anterior; conflito nao deve desfazer um aceite externo. */
    boolean registrar(IdentidadeDeMensagemDoCanal identidade, UUID mensagemId, Instant enviadoEm, UUID atendimentoId);
    void observar(StatusComIdentidade status);
    /**
     * Aplica o status observado a mensagem correlacionada.
     *
     * @param motivoDaFalha codigo estavel da falha observada agora (E251); {@code null} quando nao ha,
     *     caso do status guardado antes da correlacao: nele a falha cai no codigo generico
     */
    Optional<StatusDeEntregaAplicado> aplicar(IdentidadeDeMensagemDoCanal identidade, String motivoDaFalha);

    default Optional<StatusDeEntregaAplicado> aplicar(IdentidadeDeMensagemDoCanal identidade) {
        return aplicar(identidade, null);
    }
}
