package com.synapse.crm.catalogo.application.exportacao;

import java.util.Map;
import java.util.UUID;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;

import com.synapse.crm.catalogo.application.AcessoAoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo.Motivo;
import com.synapse.crm.catalogo.application.coluna.ColunaRepositorio;
import com.synapse.crm.catalogo.application.produto.FiltroDeProdutos;
import com.synapse.crm.catalogo.application.produto.FiltroDeProdutos.Foto;
import com.synapse.crm.catalogo.domain.planilha.FormatoDePlanilha;
import com.synapse.crm.sharedkernel.identidade.UsuarioContext;

/**
 * {@code POST /exportacoes} (secao 3.5): sempre assincrona. O filtro e o da lista ({@link FiltroDeProdutos}) e
 * e conferido contra as colunas agora (400 antes de enfileirar); o job confere de novo ao gerar.
 */
@Service
public class SolicitarExportacaoUseCase {

    private final ExportacoesRepositorio exportacoes;
    private final ColunaRepositorio colunas;
    private final UsuarioContext usuario;

    public SolicitarExportacaoUseCase(ExportacoesRepositorio exportacoes, ColunaRepositorio colunas,
            UsuarioContext usuario) {
        this.exportacoes = exportacoes;
        this.colunas = colunas;
        this.usuario = usuario;
    }

    /** O filtro como veio na requisicao; {@code null} = todos os produtos nao excluidos. */
    public record PedidoDeFiltro(String q, Boolean ativo, String foto, Map<String, String> f) {

        FiltroDeProdutos comoFiltro() {
            return new FiltroDeProdutos(q, ativo, Foto.de(foto), f);
        }
    }

    @PreAuthorize(AcessoAoCatalogo.ESCREVER)
    public UUID executar(FormatoDePlanilha formato, PedidoDeFiltro pedido) {
        if (formato == null) {
            throw new FalhaDoCatalogo(Motivo.ENTRADA_INVALIDA, "Escolha o formato: XLSX ou CSV.", Map.of());
        }
        FiltroDeProdutos filtro = pedido == null ? FiltroDeProdutos.NENHUM : pedido.comoFiltro();
        filtro.resolver(colunas.todas());
        UUID id = UUID.randomUUID();
        exportacoes.criar(id, formato, filtro, usuario.atual().id());
        return id;
    }
}
