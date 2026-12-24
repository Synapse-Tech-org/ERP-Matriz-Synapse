package com.synapse.crm.atendimento.application.painel;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Supplier;
import java.util.function.ToIntFunction;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.synapse.crm.atendimento.application.filahumano.LeituraDaFilaAguardandoHumano;
import com.synapse.crm.sharedkernel.identidade.UsuarioAutenticado;
import com.synapse.crm.sharedkernel.identidade.UsuarioContext;
import com.synapse.crm.sharedkernel.persistencia.Pools;

/**
 * A lista de conversas que alimenta a tela de Atendimentos.
 *
 * <p>Quem pede nunca escolhe "quero ver de todo mundo" — o papel decide isso, sempre a partir do
 * {@link UsuarioContext}.
 *
 * <p>E225 (PR 5): uma listagem que leva mais que {@code synapse.observabilidade.listagem.lenta-acima-de} (padrao 1 s) grava
 * um WARN {@code [LISTAGEM_PAINEL_LENTA]} com papel, aba, forma da pagina, duracao e o estado do pool do chat naquele
 * instante. A duracao e a da execucao da consulta, ja com a conexao em maos: a espera por conexao aparece em
 * {@code poolEsperando} e no log por minuto do pool. Sem dado pessoal: nem nome, nem id de usuario ou de lead.
 */
@Service
public class ListarAtendimentosVisiveisUseCase {

    static final String MARCADOR_TRUNCADA = "[LISTAGEM_PAINEL_TRUNCADA]";
    static final String MARCADOR_LENTA = "[LISTAGEM_PAINEL_LENTA]";
    private static final Logger log = LoggerFactory.getLogger(ListarAtendimentosVisiveisUseCase.class);

    private final PainelDeAtendimentosRepositorio painel;
    private final UsuarioContext usuarioContext;
    private final MedidorDoPoolDoChat medidorDoPool;
    private final Clock relogio;
    private final Duration limiteDeLentidao;
    private final LeituraDaFilaAguardandoHumano fila;

    @Autowired
    public ListarAtendimentosVisiveisUseCase(
            PainelDeAtendimentosRepositorio painel,
            UsuarioContext usuarioContext,
            MedidorDoPoolDoChat medidorDoPool,
            Clock relogio,
            @Value("${synapse.observabilidade.listagem.lenta-acima-de}") Duration limiteDeLentidao,
            LeituraDaFilaAguardandoHumano fila) {
        this.painel = painel;
        this.usuarioContext = usuarioContext;
        this.medidorDoPool = medidorDoPool;
        this.relogio = relogio;
        this.limiteDeLentidao = limiteDeLentidao;
        this.fila = fila;
    }

    /** Listagem sem a fila "aguardando humano": nada e marcado nem consultado a mais. */
    public ListarAtendimentosVisiveisUseCase(
            PainelDeAtendimentosRepositorio painel,
            UsuarioContext usuarioContext,
            MedidorDoPoolDoChat medidorDoPool,
            Clock relogio,
            Duration limiteDeLentidao) {
        this(painel, usuarioContext, medidorDoPool, relogio, limiteDeLentidao, LeituraDaFilaAguardandoHumano.DESLIGADA);
    }

    /**
     * A lista simples tem teto ({@code synapse.painel.listagem-maxima}). Passou do teto, o corte nao e silencioso: o
     * resultado vem marcado como truncado (o controller devolve {@code X-Lista-Truncada}) e grava-se um WARN
     * {@code [LISTAGEM_PAINEL_TRUNCADA]} com papel, aba e teto — sem dado pessoal.
     */
    @PreAuthorize("isAuthenticated()")
    @Transactional(transactionManager = Pools.CHAT_TRANSACTION_MANAGER, readOnly = true)
    public ListaDoPainel executar(VisaoAtendimento visao) {
        UsuarioAutenticado atual = usuarioContext.atual();
        visao.exigirAcesso(atual);
        boolean restritoAoProprioAtendente = !atual.enxergaTodosOsLeads();
        ListaDoPainel lista = medir(atual, visao, "lista-simples",
                () -> painel.listar(visao, atual.id(), restritoAoProprioAtendente), corte -> corte.cartoes().size());
        if (lista.truncada()) {
            log.warn("{} papel={} aba={} teto={} (a lista tem mais cartoes do que o teto; o resto nao foi devolvido)",
                    MARCADOR_TRUNCADA, atual.papel(), visao, lista.teto());
        }
        return lista;
    }

    @PreAuthorize("isAuthenticated()")
    @Transactional(transactionManager = Pools.CHAT_TRANSACTION_MANAGER, readOnly = true)
    public List<CartaoAtendimento> executarPaginado(VisaoAtendimento visao, int limite,
            boolean depoisSemAtendimentoAberto, Instant depoisDe, UUID depoisDoId) {
        return executarPaginado(visao, limite, depoisSemAtendimentoAberto, depoisDe, depoisDoId, null);
    }

    @PreAuthorize("isAuthenticated()")
    @Transactional(transactionManager = Pools.CHAT_TRANSACTION_MANAGER, readOnly = true)
    public List<CartaoAtendimento> executarPaginado(VisaoAtendimento visao, int limite,
            boolean depoisSemAtendimentoAberto, Instant depoisDe, UUID depoisDoId,
            UUID filtroAtendenteId) {
        UsuarioAutenticado atual = usuarioContext.atual();
        visao.exigirAcesso(atual);
        if (filtroAtendenteId != null && visao == VisaoAtendimento.FINALIZADOS
                && !atual.enxergaTodosOsLeads() && !atual.id().equals(filtroAtendenteId)) {
            throw new org.springframework.security.access.AccessDeniedException(
                    "atendente só pode filtrar os próprios atendimentos finalizados");
        }
        String forma = "paginada limite=" + limite + " cursor=" + (depoisDoId != null ? "sim" : "nao")
                + " filtroAtendente=" + (filtroAtendenteId != null ? "sim" : "nao");
        if (filtroAtendenteId == null) {
            return marcarEspera(medir(atual, visao, forma, () -> painel.listarPaginado(visao, atual.id(),
                    !atual.enxergaTodosOsLeads(), depoisSemAtendimentoAberto, depoisDe, depoisDoId, limite)));
        }
        return marcarEspera(medir(atual, visao, forma, () -> painel.listarPaginado(visao, atual.id(),
                !atual.enxergaTodosOsLeads(), depoisSemAtendimentoAberto, depoisDe, depoisDoId, limite,
                filtroAtendenteId)));
    }

    /**
     * O filtro "Aguardando humano": quem espera na fila, qualquer que seja a aba, com a mesma ordem e o mesmo
     * cursor da listagem paginada. O recorte do que cada um alcanca continua sendo o da RLS.
     */
    @PreAuthorize("isAuthenticated()")
    @Transactional(transactionManager = Pools.CHAT_TRANSACTION_MANAGER, readOnly = true)
    public List<CartaoAtendimento> executarPaginadoAguardandoHumano(VisaoAtendimento visao, int limite,
            boolean depoisSemAtendimentoAberto, Instant depoisDe, UUID depoisDoId) {
        UsuarioAutenticado atual = usuarioContext.atual();
        visao.exigirAcesso(atual);
        String forma = "aguardando-humano limite=" + limite + " cursor=" + (depoisDoId != null ? "sim" : "nao");
        return marcarEspera(medir(atual, visao, forma, () -> painel.listarAguardandoHumano(
                atual.id(), depoisSemAtendimentoAberto, depoisDe, depoisDoId, limite)));
    }

    /** Uma consulta curta pelas ids da pagina; a consulta da listagem fica como estava. */
    private List<CartaoAtendimento> marcarEspera(List<CartaoAtendimento> cartoes) {
        if (cartoes.isEmpty() || !fila.habilitada()) {
            return cartoes;
        }
        Map<UUID, Instant> espera = fila.aguardandoDesdeNoPoolDoChat(
                cartoes.stream().map(CartaoAtendimento::atendimentoExibido).toList());
        return cartoes.stream()
                .map(cartao -> cartao.comAguardandoHumanoDesde(espera.get(cartao.atendimentoExibido())))
                .toList();
    }

    /**
     * E244 (layout V2): a mesma pagina de {@link #executarPaginado}, sem os cartoes fixados pelo usuario — que vem a
     * parte, por {@link #executarFixados}, antes da primeira pagina. Sem o V2 a inbox usa {@link #executarPaginado} e a
     * ordem e exatamente a de antes.
     */
    @PreAuthorize("isAuthenticated()")
    @Transactional(transactionManager = Pools.CHAT_TRANSACTION_MANAGER, readOnly = true)
    public List<CartaoAtendimento> executarPaginadoSemFixados(VisaoAtendimento visao, int limite,
            boolean depoisSemAtendimentoAberto, Instant depoisDe, UUID depoisDoId, UUID filtroAtendenteId) {
        UsuarioAutenticado atual = usuarioContext.atual();
        visao.exigirAcesso(atual);
        if (filtroAtendenteId != null && visao == VisaoAtendimento.FINALIZADOS
                && !atual.enxergaTodosOsLeads() && !atual.id().equals(filtroAtendenteId)) {
            throw new org.springframework.security.access.AccessDeniedException(
                    "atendente só pode filtrar os próprios atendimentos finalizados");
        }
        String forma = "paginada-sem-fixados limite=" + limite + " cursor=" + (depoisDoId != null ? "sim" : "nao")
                + " filtroAtendente=" + (filtroAtendenteId != null ? "sim" : "nao");
        return marcarEspera(medir(atual, visao, forma, () -> painel.listarPaginadoSemFixados(visao, atual.id(),
                !atual.enxergaTodosOsLeads(), depoisSemAtendimentoAberto, depoisDe, depoisDoId, limite,
                filtroAtendenteId)));
    }

    /**
     * E244: os cartoes que o usuario fixou e que pertencem a esta visao (e ao filtro de responsavel), do mais recente
     * para o mais antigo. As paginas de {@link #executarPaginadoSemFixados} nunca os repetem.
     */
    @PreAuthorize("isAuthenticated()")
    @Transactional(transactionManager = Pools.CHAT_TRANSACTION_MANAGER, readOnly = true)
    public List<CartaoAtendimento> executarFixados(VisaoAtendimento visao, UUID filtroAtendenteId) {
        UsuarioAutenticado atual = usuarioContext.atual();
        visao.exigirAcesso(atual);
        if (filtroAtendenteId != null && visao == VisaoAtendimento.FINALIZADOS
                && !atual.enxergaTodosOsLeads() && !atual.id().equals(filtroAtendenteId)) {
            throw new org.springframework.security.access.AccessDeniedException(
                    "atendente só pode filtrar os próprios atendimentos finalizados");
        }
        String forma = "fixados filtroAtendente=" + (filtroAtendenteId != null ? "sim" : "nao");
        return marcarEspera(medir(atual, visao, forma, () -> painel.listarFixados(visao, atual.id(),
                !atual.enxergaTodosOsLeads(), filtroAtendenteId)));
    }

    private List<CartaoAtendimento> medir(
            UsuarioAutenticado atual, VisaoAtendimento visao, String forma, Supplier<List<CartaoAtendimento>> consulta) {
        return medir(atual, visao, forma, consulta, List::size);
    }

    /** Executa a consulta e, se passou do limite, deixa o rastro. Falha da consulta passa direto, sem log daqui. */
    private <T> T medir(
            UsuarioAutenticado atual,
            VisaoAtendimento visao,
            String forma,
            Supplier<T> consulta,
            ToIntFunction<T> quantidadeDeCartoes) {
        Instant inicio = relogio.instant();
        T resultado = consulta.get();
        Duration duracao = Duration.between(inicio, relogio.instant());
        if (duracao.compareTo(limiteDeLentidao) >= 0) {
            registrarLentidao(atual, visao, forma, duracao, quantidadeDeCartoes.applyAsInt(resultado));
        }
        return resultado;
    }

    private void registrarLentidao(
            UsuarioAutenticado atual, VisaoAtendimento visao, String forma, Duration duracao, int cartoes) {
        String pool = medidorDoPool
                .estadoAtual()
                .map(estado -> "poolAtivas=" + estado.ativas() + " poolOciosas=" + estado.ociosas()
                        + " poolEsperando=" + estado.esperando() + " poolMaximo=" + estado.maximo())
                .orElse("pool=indisponivel");
        log.warn("{} papel={} aba={} pagina={} cartoes={} duracaoMs={} limiteMs={} {}",
                MARCADOR_LENTA, atual.papel(), visao, forma, cartoes, duracao.toMillis(), limiteDeLentidao.toMillis(), pool);
    }
}
