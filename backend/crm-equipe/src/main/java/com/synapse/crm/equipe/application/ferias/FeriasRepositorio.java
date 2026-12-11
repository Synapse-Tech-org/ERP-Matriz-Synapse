package com.synapse.crm.equipe.application.ferias;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import com.synapse.crm.equipe.domain.ferias.Ferias;

public interface FeriasRepositorio {

    /** Chave {@code ia.distribuicao.ferias_substituicao}. */
    boolean habilitada();

    /** Periodos nao cancelados que terminam depois de {@code desde}, do mais antigo ao mais novo. */
    List<Ferias.Periodo> periodos(UUID usuarioId, Instant desde);

    /** Quem esta de ferias agora e ate quando. */
    Map<UUID, Instant> vigentes();

    /** Lanca {@link FeriasRecusadaException} com {@code SOBREPOSICAO} quando cruza um periodo ativo. */
    UUID agendar(UUID usuarioId, Instant inicio, Instant fim, UUID autorId);

    /** So cancela o que ainda nao terminou; {@code false} quando nao ha o que cancelar. */
    boolean cancelar(UUID usuarioId, UUID periodoId, UUID autorId, Instant agora);

    Optional<Ferias.Substituto> substitutoDe(UUID usuarioId);

    /** {@code null} remove a configuracao; as duas operacoes ficam no historico. */
    void definirSubstituto(UUID usuarioId, Ferias.Substituto substituto, UUID autorId, Instant agora);

    /**
     * As mesmas perguntas, na transacao do chat: sao as leituras da distribuicao da Automacao.
     */
    boolean emFeriasNaDistribuicao(UUID usuarioId);

    Optional<Ferias.Substituto> substitutoNaDistribuicao(UUID usuarioId);
}
