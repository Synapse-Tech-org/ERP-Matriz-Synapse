package com.synapse.crm.equipe.application.permissao;

import java.time.Clock;
import java.time.Instant;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicLong;

import org.springframework.stereotype.Service;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

import com.synapse.crm.equipe.domain.permissao.PermissoesEfetivas;
import com.synapse.crm.equipe.domain.permissao.PoliticaDePermissoes;
import com.synapse.crm.sharedkernel.identidade.PapelUsuario;
import com.synapse.crm.sharedkernel.permissao.AcessoDeUsuariosAlterado;
import com.synapse.crm.sharedkernel.permissao.ConsultaDeFuncionalidades;
import com.synapse.crm.sharedkernel.permissao.InformarRevisaoDePermissoes;

/**
 * Calcula e guarda as permissoes efetivas por usuario, invalidando por revisao.
 *
 * <p>Cache em memoria por no, isolado por usuario e marcado com a revisao global e as flags com que
 * foi calculado. A cada {@link PoliticaDeRevalidacao#intervaloDeRevalidacao()} (no maximo) o no
 * relê a revisao global e as flags — uma consulta minuscula por no, nao por usuario nem por botao.
 * Revisao diferente = recalculo em lote numa ida ao banco ({@link PermissaoRepositorio#contextoDe}).
 *
 * <p>No mesmo no, {@link #aoAlterarAcesso} derruba o instantaneo depois do commit: a proxima
 * chamada ja ve a revogacao. Em outro no, o aviso antecipa a revalidação; sem aviso o atraso e
 * limitado pelo intervalo configurado. Redis fora do ar nao abre nem fecha nada aqui.
 *
 * <p>Falha de banco propaga (fecha): permissao nunca e presumida.
 */
@Service
public class ResolvedorDePermissoesEfetivas implements InformarRevisaoDePermissoes {

    private final PermissaoRepositorio repositorio;
    private final ConsultaDeFuncionalidades funcionalidades;
    private final PoliticaDeRevalidacao politica;
    private final Clock relogio;

    private final ConcurrentHashMap<UUID, Resolvido> cache = new ConcurrentHashMap<>();
    private volatile Instantaneo instantaneo;
    private final AtomicLong revisaoMinima = new AtomicLong(-1);

    /** Sobe a cada invalidacao: uma leitura de revisao iniciada antes dela nao e guardada. */
    private final AtomicLong geracao = new AtomicLong();
    private final AtomicLong acertos = new AtomicLong();
    private final AtomicLong recalculos = new AtomicLong();
    private final AtomicLong leiturasDaRevisao = new AtomicLong();

    public ResolvedorDePermissoesEfetivas(
            PermissaoRepositorio repositorio,
            ConsultaDeFuncionalidades funcionalidades,
            PoliticaDeRevalidacao politica,
            Clock relogio) {
        this.repositorio = repositorio;
        this.funcionalidades = funcionalidades;
        this.politica = politica;
        this.relogio = relogio;
    }

    /** Efetivas do usuario; vazio se o usuario nao existe. */
    public Optional<Resolvido> de(UUID usuarioId) {
        Instantaneo atual = instantaneoAtual();
        Resolvido entrada = cache.get(usuarioId);
        if (entrada != null && entrada.revisao == atual.revisao && entrada.flags.equals(atual.flags)) {
            acertos.incrementAndGet();
            return Optional.of(entrada);
        }
        recalculos.incrementAndGet();
        Optional<Resolvido> calculado = repositorio.contextoDe(usuarioId).map(contexto -> {
            PermissoesEfetivas efetivas = PoliticaDePermissoes.calcular(
                    contexto.papel(), contexto.perfil(), contexto.excecoes(), atual.flags);
            return new Resolvido(contexto.papel(), contexto.ativo(),
                    contexto.usuarioTeste() ? efetivas.somenteLeitura() : efetivas, atual.revisao, atual.flags);
        });
        calculado.ifPresentOrElse(
                r -> cache.put(usuarioId, r),
                () -> cache.remove(usuarioId));
        return calculado;
    }

    /** Flags vigentes neste no (mesmo instantaneo usado no calculo). */
    public Set<String> flagsHabilitadas() {
        return instantaneoAtual().flags;
    }

    /** Para a leitura explícita de /minhas, inclusive após a reconexão sem o aviso Redis. */
    public void revalidarRevisaoDoBanco() {
        informar(repositorio.revisaoGlobal());
    }

    @Override
    public void informar(long revisao) {
        revisaoMinima.accumulateAndGet(revisao, Math::max);
    }

    /** Depois do commit de qualquer alteracao de acesso: o proximo acesso relê a revisao. */
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    public void aoAlterarAcesso(AcessoDeUsuariosAlterado evento) {
        informar(evento.revisao());
        geracao.incrementAndGet();
        instantaneo = null;
        evento.usuarios().forEach(cache::remove);
    }

    public Metricas metricas() {
        return new Metricas(acertos.get(), recalculos.get(), leiturasDaRevisao.get(), cache.size());
    }

    private Instantaneo instantaneoAtual() {
        Instantaneo atual = instantaneo;
        Instant agora = relogio.instant();
        if (vigente(atual, agora)) {
            return atual;
        }
        synchronized (this) {
            atual = instantaneo;
            if (vigente(atual, agora)) {
                return atual;
            }
            leiturasDaRevisao.incrementAndGet();
            long geracaoDaLeitura = geracao.get();
            Instantaneo novo = new Instantaneo(
                    repositorio.revisaoGlobal(), Set.copyOf(funcionalidades.habilitadas()), agora);
            if (geracao.get() == geracaoDaLeitura) {
                instantaneo = novo;
            }
            return novo;
        }
    }

    private boolean vigente(Instantaneo atual, Instant agora) {
        return atual != null && atual.revisao >= revisaoMinima.get()
                && agora.isBefore(atual.lidoEm.plus(politica.intervaloDeRevalidacao()));
    }

    /** Papel e situacao ATUAIS do banco (nao do JWT) mais as efetivas. */
    public record Resolvido(PapelUsuario papel, boolean ativo, PermissoesEfetivas efetivas,
            long revisao, Set<String> flags) {}

    public record Metricas(long acertos, long recalculos, long leiturasDaRevisao, int usuariosEmCache) {}

    private record Instantaneo(long revisao, Set<String> flags, Instant lidoEm) {}
}
