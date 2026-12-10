package com.synapse.crm.equipe.domain.ferias;

import java.time.Instant;
import java.util.UUID;

/** Ferias agendadas e quem assume durante elas. */
public final class Ferias {

    private Ferias() {}

    /** Intervalo {@code [inicio, fim)}. */
    public record Periodo(UUID id, UUID usuarioId, Instant inicio, Instant fim) {

        public boolean ativoEm(Instant instante) {
            return !instante.isBefore(inicio) && instante.isBefore(fim);
        }
    }

    public enum Destino {
        RODIZIO,
        USUARIO
    }

    /** {@code substitutoId} so existe com {@link Destino#USUARIO}. */
    public record Substituto(UUID usuarioId, Destino destino, UUID substitutoId) {

        public Substituto {
            if ((destino == Destino.USUARIO) != (substitutoId != null)) {
                throw new IllegalArgumentException("substitutoId acompanha somente o destino USUARIO");
            }
        }
    }

    /** O que fazer com uma transferencia direta para este usuario, agora. */
    public record Decisao(Tipo tipo, UUID substitutoId) {

        public enum Tipo {
            /** Chave desligada ou usuario trabalhando: transferencia de sempre. */
            SEM_FERIAS,
            /** De ferias e sem substituto configurado: entrega a ele mesmo, avisando. */
            DE_FERIAS_SEM_SUBSTITUTO,
            PARA_SUBSTITUTO,
            /** Configurado como rodizio, ou o substituto tambem esta de ferias. */
            PARA_RODIZIO
        }

        public static final Decisao SEM_FERIAS = new Decisao(Tipo.SEM_FERIAS, null);
        public static final Decisao DE_FERIAS_SEM_SUBSTITUTO = new Decisao(Tipo.DE_FERIAS_SEM_SUBSTITUTO, null);
        public static final Decisao PARA_RODIZIO = new Decisao(Tipo.PARA_RODIZIO, null);

        public static Decisao paraSubstituto(UUID substitutoId) {
            return new Decisao(Tipo.PARA_SUBSTITUTO, substitutoId);
        }
    }
}
