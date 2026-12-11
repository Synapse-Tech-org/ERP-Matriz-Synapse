package com.synapse.crm.equipe.application.ferias;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.Collectors;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.synapse.crm.equipe.application.usuario.AlcadaSobreIntegrantes;
import com.synapse.crm.equipe.application.usuario.EquipeRepositorio;
import com.synapse.crm.equipe.domain.ferias.Ferias;
import com.synapse.crm.equipe.domain.usuario.Usuario;

/**
 * Agenda de ferias e substituto de um integrante. So GESTOR e ADMINISTRADOR: {@code equipe.editar} pode ser delegada
 * ao SUBGESTOR, e esta acao fica de fora da delegacao.
 *
 * <p>As datas sao dias inteiros e inclusivos no fuso da instancia; o banco guarda {@code [inicio, fim)}.
 */
@Service
public class FeriasDaEquipeUseCase {

    private static final String SO_GESTAO =
            "hasAnyRole('GESTOR','ADMINISTRADOR') and @capacidades.permite('equipe.editar')";
    /** Ate quanto tempo depois de terminado um periodo ainda aparece na ficha. */
    private static final Duration PASSADOS_RECENTES = Duration.ofDays(365);

    public enum Situacao {
        PASSADO,
        ATUAL,
        FUTURO
    }

    public record PeriodoNaFicha(UUID id, LocalDate dataInicio, LocalDate dataFim, Situacao situacao) {}

    public record Ficha(
            boolean habilitada, String fuso, List<PeriodoNaFicha> periodos, Ferias.Substituto substituto) {}

    private final FeriasRepositorio ferias;
    private final EquipeRepositorio equipe;
    private final AlcadaSobreIntegrantes alcada;
    private final Clock relogio;
    private final ZoneId fuso;

    public FeriasDaEquipeUseCase(
            FeriasRepositorio ferias,
            EquipeRepositorio equipe,
            AlcadaSobreIntegrantes alcada,
            Clock relogio,
            ZoneId fuso) {
        this.ferias = ferias;
        this.equipe = equipe;
        this.alcada = alcada;
        this.relogio = relogio;
        this.fuso = fuso;
    }

    /** Vazio quando o usuario nao existe. Com a chave desligada a ficha vem sem dados. */
    @PreAuthorize(SO_GESTAO)
    @Transactional(readOnly = true)
    public Optional<Ficha> consultar(UUID usuarioId) {
        return equipe.porId(usuarioId).map(usuario -> ficha(usuarioId));
    }

    @PreAuthorize(SO_GESTAO)
    @Transactional
    public Optional<Ficha> agendar(UUID usuarioId, LocalDate dataInicio, LocalDate dataFim) {
        exigirHabilitada();
        if (dataFim.isBefore(dataInicio) || dataFim.isBefore(LocalDate.ofInstant(relogio.instant(), fuso))) {
            throw new FeriasRecusadaException(FeriasRecusadaException.Motivo.PERIODO_INVALIDO);
        }
        return equipe.porId(usuarioId).filter(FeriasDaEquipeUseCase::recebeAtendimento).map(usuario -> {
            ferias.agendar(usuarioId, inicioDoDia(dataInicio), inicioDoDia(dataFim.plusDays(1)), autor());
            return ficha(usuarioId);
        });
    }

    @PreAuthorize(SO_GESTAO)
    @Transactional
    public Optional<Ficha> cancelar(UUID usuarioId, UUID periodoId) {
        exigirHabilitada();
        return ferias.cancelar(usuarioId, periodoId, autor(), relogio.instant())
                ? Optional.of(ficha(usuarioId))
                : Optional.empty();
    }

    /** {@code destino} nulo = ninguem: entregar normalmente a quem esta de ferias. */
    @PreAuthorize(SO_GESTAO)
    @Transactional
    public Optional<Ficha> definirSubstituto(UUID usuarioId, Ferias.Destino destino, UUID substitutoId) {
        exigirHabilitada();
        if (equipe.porId(usuarioId).filter(FeriasDaEquipeUseCase::recebeAtendimento).isEmpty()) {
            return Optional.empty();
        }
        ferias.definirSubstituto(usuarioId, substituto(usuarioId, destino, substitutoId), autor(), relogio.instant());
        return Optional.of(ficha(usuarioId));
    }

    /** Selo "Ferias ate": para quem ve a equipe ou escolhe um destino. Vazio com a chave desligada. */
    @PreAuthorize("isAuthenticated()")
    @Transactional(readOnly = true)
    public Map<UUID, LocalDate> vigentes() {
        if (!ferias.habilitada()) {
            return Map.of();
        }
        return ferias.vigentes().entrySet().stream()
                .collect(Collectors.toUnmodifiableMap(Map.Entry::getKey, item -> ultimoDia(item.getValue())));
    }

    private Ferias.Substituto substituto(UUID usuarioId, Ferias.Destino destino, UUID substitutoId) {
        if (destino == null) {
            return null;
        }
        if (destino == Ferias.Destino.RODIZIO) {
            return new Ferias.Substituto(usuarioId, destino, null);
        }
        boolean valido = substitutoId != null
                && !substitutoId.equals(usuarioId)
                && equipe.porId(substitutoId).filter(FeriasDaEquipeUseCase::recebeAtendimento).isPresent();
        if (!valido) {
            throw new FeriasRecusadaException(FeriasRecusadaException.Motivo.SUBSTITUTO_INVALIDO);
        }
        return new Ferias.Substituto(usuarioId, destino, substitutoId);
    }

    private Ficha ficha(UUID usuarioId) {
        if (!ferias.habilitada()) {
            return new Ficha(false, fuso.getId(), List.of(), null);
        }
        Instant agora = relogio.instant();
        List<PeriodoNaFicha> periodos = ferias.periodos(usuarioId, agora.minus(PASSADOS_RECENTES)).stream()
                .map(periodo -> naFicha(periodo, agora))
                .toList();
        return new Ficha(true, fuso.getId(), periodos, ferias.substitutoDe(usuarioId).orElse(null));
    }

    private PeriodoNaFicha naFicha(Ferias.Periodo periodo, Instant agora) {
        Situacao situacao = periodo.ativoEm(agora)
                ? Situacao.ATUAL
                : periodo.inicio().isAfter(agora) ? Situacao.FUTURO : Situacao.PASSADO;
        return new PeriodoNaFicha(
                periodo.id(), LocalDate.ofInstant(periodo.inicio(), fuso), ultimoDia(periodo.fim()), situacao);
    }

    private LocalDate ultimoDia(Instant fimExclusivo) {
        return LocalDate.ofInstant(fimExclusivo.minusNanos(1), fuso);
    }

    private Instant inicioDoDia(LocalDate dia) {
        return dia.atStartOfDay(fuso).toInstant();
    }

    private void exigirHabilitada() {
        if (!ferias.habilitada()) {
            throw new FeriasRecusadaException(FeriasRecusadaException.Motivo.FUNCIONALIDADE_DESABILITADA);
        }
    }

    private UUID autor() {
        return alcada.atual().id();
    }

    private static boolean recebeAtendimento(Usuario usuario) {
        return usuario.ativo() && !usuario.usuarioTeste() && usuario.papel().recebeAtendimento();
    }
}
