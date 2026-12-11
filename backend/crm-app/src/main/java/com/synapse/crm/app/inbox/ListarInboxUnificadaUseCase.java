package com.synapse.crm.app.inbox;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Comparator;
import java.util.List;
import java.util.UUID;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;

import com.synapse.crm.atendimento.application.filahumano.LeituraDaFilaAguardandoHumano;
import com.synapse.crm.atendimento.application.painel.ListarAtendimentosVisiveisUseCase;
import com.synapse.crm.atendimento.application.painel.VisaoAtendimento;
import com.synapse.crm.atendimento.domain.atendimento.StatusAtendimento;
import com.synapse.crm.automacaoconfig.application.featureflag.FeatureService;
import com.synapse.crm.equipe.application.chat.ChatInternoRepositorio;
import com.synapse.crm.equipe.application.chat.ListarConversasChatUseCase;
import com.synapse.crm.sharedkernel.identidade.UsuarioContext;
import com.synapse.crm.sharedkernel.permissao.VerificadorDeCapacidades;

/** Compõe páginas limitadas das duas fontes e aplica a ordenação global no backend. */
@Service
public class ListarInboxUnificadaUseCase {
    /** Flag do layout V2 de Atendimentos: so com ela a lista prioriza os fixados (E244). */
    static final String LAYOUT_V2 = "atendimentos_layout_v2";

    private static final Comparator<InboxUnificada.Item> ORDEM = Comparator
            .comparingInt(InboxUnificada.Item::grupoDeOrdenacao)
            .thenComparing(InboxUnificada.Item::ultimaMensagemEm,
                    Comparator.nullsLast(Comparator.reverseOrder()))
            .thenComparing(InboxUnificada.Item::identificadorVisual, Comparator.reverseOrder());

    private final ListarAtendimentosVisiveisUseCase clientes;
    private final ListarConversasChatUseCase equipe;
    private final FeatureService features;
    private final UsuarioContext usuarioContext;
    private final VerificadorDeCapacidades capacidades;
    private final LeituraDaFilaAguardandoHumano fila;

    @Autowired
    public ListarInboxUnificadaUseCase(
            ListarAtendimentosVisiveisUseCase clientes,
            ListarConversasChatUseCase equipe,
            FeatureService features,
            UsuarioContext usuarioContext,
            VerificadorDeCapacidades capacidades,
            LeituraDaFilaAguardandoHumano fila) {
        this.clientes = clientes;
        this.equipe = equipe;
        this.features = features;
        this.usuarioContext = usuarioContext;
        this.capacidades = capacidades;
        this.fila = fila;
    }

    /** Inbox sem a fila "aguardando humano". */
    public ListarInboxUnificadaUseCase(
            ListarAtendimentosVisiveisUseCase clientes,
            ListarConversasChatUseCase equipe,
            FeatureService features,
            UsuarioContext usuarioContext,
            VerificadorDeCapacidades capacidades) {
        this(clientes, equipe, features, usuarioContext, capacidades, LeituraDaFilaAguardandoHumano.DESLIGADA);
    }

    @PreAuthorize("isAuthenticated()")
    public InboxUnificada executar(VisaoAtendimento visao, int limite, String cursor) {
        return executar(visao, limite, cursor, null);
    }

    @PreAuthorize("isAuthenticated()")
    public InboxUnificada executar(VisaoAtendimento visao, int limite, String cursor,
            UUID filtroAtendenteId) {
        return executar(visao, limite, cursor, filtroAtendenteId, false);
    }

    /**
     * @param aguardandoHumano filtro da fila: so clientes esperando, em qualquer aba. Com a chave desligada o
     *     filtro nao existe e e ignorado. Quem espera nao tem responsavel, entao junto de um filtro de atendente
     *     a lista de clientes vem vazia.
     */
    @PreAuthorize("isAuthenticated()")
    public InboxUnificada executar(VisaoAtendimento visao, int limite, String cursor,
            UUID filtroAtendenteId, boolean aguardandoHumano) {
        // A decisao de acesso precisa ocorrer fora do bloco de degradacao: AccessDeniedException
        // e autorizacao, nao uma falha auxiliar que possa ser convertida em inbox vazia.
        var atual = usuarioContext.atual();
        visao.exigirAcesso(atual);
        if (filtroAtendenteId != null && visao == VisaoAtendimento.FINALIZADOS
                && !atual.enxergaTodosOsLeads() && !atual.id().equals(filtroAtendenteId)) {
            throw new AccessDeniedException("atendente só pode filtrar os próprios atendimentos finalizados");
        }
        int tamanho = Math.max(1, Math.min(limite, 100));
        List<InboxUnificada.Item> itens = new ArrayList<>();
        Cursor apos = decodificar(cursor);
        // Uma página parcial não tem cursor confiável: ao falhar uma fonte, não publique
        // um snapshot que pareça completo e substitua a última página válida do usuário.
        boolean acessaClientes = capacidades.permite("clientes.acessar");
        boolean filaLigada = fila.habilitada();
        boolean soAguardando = aguardandoHumano && filaLigada;
        // E244: fixados primeiro so no layout V2; sem ele, a ordem e a paginacao sao exatamente as de antes. Com o
        // filtro "Aguardando humano" nao ha fixados no topo: o filtro mostra so quem espera.
        boolean fixadosPrimeiro =
                acessaClientes && !soAguardando && features.habilitadas().contains(LAYOUT_V2);
        if (acessaClientes && !(soAguardando && filtroAtendenteId != null)) {
            (soAguardando
                    ? carregarAguardando(visao, tamanho + 1, apos)
                    : carregarClientes(visao, tamanho + 1, apos, filtroAtendenteId, fixadosPrimeiro)).stream()
                    .map(InboxUnificada.Item::cliente)
                    .forEach(itens::add);
        }
        // Conversas internas participativas fazem parte da operação ativa tanto para a gestão
        // quanto para atendentes; PENDENTES/POTENCIAIS continuam sendo recortes exclusivos de
        // atendimentos de clientes.
        if (!soAguardando
                && (visao == VisaoAtendimento.TODOS || visao == VisaoAtendimento.ATIVOS)
                && (apos == null || apos.grupo() == 0)
                && features.habilitadas().contains("chat_interno")
                && capacidades.permite("chat_interno.usar")) {
            equipe.executarPaginado(tamanho + 1, apos == null ? null : apos.data(),
                    apos == null ? null : apos.id()).stream().map(this::paraEquipe).forEach(itens::add);
        }

        itens.sort(ORDEM);
        if (apos != null) {
            itens.removeIf(item -> ORDEM.compare(item, apos.item()) <= 0);
        }
        boolean temMais = itens.size() > tamanho;
        List<InboxUnificada.Item> normais = itens.subList(0, Math.min(tamanho, itens.size()));
        // O cursor sai sempre do ultimo cartao NORMAL: os fixados (E244) ficam fora do keyset e nao contam no tamanho.
        String proximo = temMais ? codificar(normais.get(normais.size() - 1)) : null;
        List<InboxUnificada.Item> pagina = new ArrayList<>(
                fixadosPrimeiro ? fixados(visao, apos, filtroAtendenteId) : List.of());
        pagina.addAll(normais);
        return new InboxUnificada(List.copyOf(pagina), proximo, filaLigada ? Boolean.TRUE : null);
    }

    /**
     * E244: so na primeira pagina, antes de tudo (inclusive do chat interno), na ordem em que foram fixados. As
     * paginas de clientes ja vem sem eles, entao nao se repetem.
     */
    private List<InboxUnificada.Item> fixados(VisaoAtendimento visao, Cursor apos, UUID filtroAtendenteId) {
        if (apos != null || !capacidades.permite("clientes.acessar")) {
            return List.of();
        }
        return clientes.executarFixados(visao, filtroAtendenteId).stream()
                .map(InboxUnificada.Item::cliente)
                .toList();
    }

    private List<com.synapse.crm.atendimento.application.painel.CartaoAtendimento> carregarAguardando(
            VisaoAtendimento visao, int limite, Cursor apos) {
        return clientes.executarPaginadoAguardandoHumano(visao, limite,
                apos != null && apos.grupo() == 1,
                apos == null ? null : apos.data(),
                apos == null ? null : apos.id());
    }

    private List<com.synapse.crm.atendimento.application.painel.CartaoAtendimento> carregarClientes(
            VisaoAtendimento visao, int limite, Cursor apos, UUID filtroAtendenteId, boolean semFixados) {
        if (semFixados) {
            return clientes.executarPaginadoSemFixados(visao, limite,
                    apos != null && apos.grupo() == 1,
                    apos == null ? null : apos.data(),
                    apos == null ? null : apos.id(), filtroAtendenteId);
        }
        if (filtroAtendenteId == null) {
            return clientes.executarPaginado(visao, limite,
                    apos != null && apos.grupo() == 1,
                    apos == null ? null : apos.data(),
                    apos == null ? null : apos.id());
        }
        return clientes.executarPaginado(visao, limite,
                apos != null && apos.grupo() == 1,
                apos == null ? null : apos.data(),
                apos == null ? null : apos.id(), filtroAtendenteId);
    }

    private InboxUnificada.Item paraEquipe(ChatInternoRepositorio.ConversaResumo conversa) {
        return InboxUnificada.Item.equipe(
                conversa.id(),
                conversa.participantes(),
                conversa.ultimaMensagem(),
                conversa.ultimaMensagemEm(),
                conversa.naoLidas(),
                conversa.tipo().name(),
                conversa.fotoUrl());
    }

    private static String codificar(InboxUnificada.Item item) {
        String valor = item.grupoDeOrdenacao() + "|"
                + (item.ultimaMensagemEm() == null ? "" : item.ultimaMensagemEm().toString())
                + "|" + item.identificadorVisual();
        return Base64.getUrlEncoder().withoutPadding().encodeToString(valor.getBytes(StandardCharsets.UTF_8));
    }

    private static Cursor decodificar(String cursor) {
        if (cursor == null || cursor.isBlank()) return null;
        try {
            String valor = new String(Base64.getUrlDecoder().decode(cursor), StandardCharsets.UTF_8);
            String[] partes = valor.split("\\|", 3);
            if (partes.length != 3) {
                // Cursor anterior ao agrupamento: reinicia de forma segura, sem derrubar a aba
                // que ficou aberta durante o deploy.
                return null;
            }
            int grupo = Integer.parseInt(partes[0]);
            if (grupo < 0 || grupo > 1) return null;
            return new Cursor(grupo, partes[1].isBlank() ? null : Instant.parse(partes[1]),
                    UUID.fromString(partes[2]));
        } catch (RuntimeException erro) {
            return null;
        }
    }

    private record Cursor(int grupo, Instant data, UUID id) {
        InboxUnificada.Item item() {
            InboxUnificada.Item base = InboxUnificada.Item.equipe(id, "", "", data, 0, "DIRETA", null);
            if (grupo == 0) return base;
            return new InboxUnificada.Item(
                    InboxUnificada.Tipo.CLIENTE,
                    id,
                    null,
                    "",
                    null,
                    id.toString(),
                    "",
                    null,
                    data,
                    null,
                    0,
                    id,
                    "",
                    null,
                    null,
                    null,
                    null,
                    StatusAtendimento.FINALIZADO,
                    null,
                    null,
                    null,
                    null,
                    null,
                    null,
                    null,
                    null,
                    false,
                    null,
                    null,
                    null,
                    null,
                    null,
                    null,
                    null,
                    null,
                    null,
                    null,
                    null,
                    null);
        }
    }
}
