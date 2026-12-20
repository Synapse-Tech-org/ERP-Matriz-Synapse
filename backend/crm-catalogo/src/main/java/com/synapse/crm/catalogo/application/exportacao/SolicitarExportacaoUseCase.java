package com.synapse.crm.catalogo.application.exportacao;

import java.util.Map;
import java.util.UUID;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;

import com.synapse.crm.catalogo.application.FalhaDoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo.Motivo;
import com.synapse.crm.catalogo.domain.planilha.FormatoDePlanilha;
import com.synapse.crm.sharedkernel.identidade.UsuarioContext;

/** {@code POST /exportacoes} (secao 3.5): sempre assincrona; o filtro e validado agora (400 antes de enfileirar). */
@Service
public class SolicitarExportacaoUseCase {

    private final ExportacoesRepositorio exportacoes;
    private final UsuarioContext usuario;

    public SolicitarExportacaoUseCase(ExportacoesRepositorio exportacoes, UsuarioContext usuario) {
        this.exportacoes = exportacoes;
        this.usuario = usuario;
    }

    /** O filtro como veio na requisicao; {@code null} = todos os produtos nao excluidos. */
    public record PedidoDeFiltro(String q, Boolean ativo, String foto, Map<String, String> f) {}

    @PreAuthorize("hasAnyRole('GESTOR', 'SUBGESTOR', 'ADMINISTRADOR') and @capacidades.permite('automacao.produtos')")
    public UUID executar(FormatoDePlanilha formato, PedidoDeFiltro pedido) {
        if (formato == null) {
            throw new FalhaDoCatalogo(Motivo.ENTRADA_INVALIDA, "Escolha o formato: XLSX ou CSV.", Map.of());
        }
        FiltroDaExportacao filtro = pedido == null ? FiltroDaExportacao.vazio()
                : FiltroDaExportacao.validar(pedido.q(), pedido.ativo(), pedido.foto(), pedido.f(),
                        exportacoes.colunas());
        UUID id = UUID.randomUUID();
        exportacoes.criar(id, formato, filtro, usuario.atual().id());
        return id;
    }
}
