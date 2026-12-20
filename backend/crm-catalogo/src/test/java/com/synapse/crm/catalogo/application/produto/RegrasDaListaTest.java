package com.synapse.crm.catalogo.application.produto;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.assertj.core.api.ThrowableAssert.ThrowingCallable;
import org.junit.jupiter.api.Test;

import com.synapse.crm.catalogo.application.FalhaDoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo.Motivo;
import com.synapse.crm.catalogo.application.busca.CursorDeSincronizacao;
import com.synapse.crm.catalogo.domain.ColunaDoProduto;
import com.synapse.crm.catalogo.domain.OrigemDoProduto;
import com.synapse.crm.catalogo.domain.TipoDeColuna;

/** Cursores, filtro e diferenca entre versoes: as regras puras da frente A. */
class RegrasDaListaTest {

    private static final UUID ID = UUID.fromString("6c1f7a52-2d0e-4f7b-9a43-3f1c9e0b1d22");

    @Test
    void cursorDaListaIdaEVolta() {
        CursorDaLista porNome = new CursorDaLista(OrdemDaLista.NOME, ID, "furadeira: 500w");
        assertThat(CursorDaLista.decodificar(porNome.codificar(), OrdemDaLista.NOME)).isEqualTo(porNome);

        CursorDaLista porData = new CursorDaLista(OrdemDaLista.ATUALIZADO_DESC, ID, "2026-12-20T10:00:00.123456Z");
        assertThat(CursorDaLista.decodificar(porData.codificar(), OrdemDaLista.ATUALIZADO_DESC).instante())
                .isEqualTo(Instant.parse("2026-12-20T10:00:00.123456Z"));
    }

    @Test
    void cursorDeOutraOrdemOuAdulteradoE400() {
        String porNome = new CursorDaLista(OrdemDaLista.NOME, ID, "x").codificar();
        assertMotivo(() -> CursorDaLista.decodificar(porNome, OrdemDaLista.NOME_DESC), Motivo.ENTRADA_INVALIDA);
        assertMotivo(() -> CursorDaLista.decodificar("nao-e-cursor!", OrdemDaLista.NOME), Motivo.ENTRADA_INVALIDA);
        String dataInvalida = new CursorDaLista(OrdemDaLista.ATUALIZADO, ID, "ontem").codificar();
        assertMotivo(() -> CursorDaLista.decodificar(dataInvalida, OrdemDaLista.ATUALIZADO), Motivo.ENTRADA_INVALIDA);
    }

    @Test
    void cursorDeSincronizacaoRecuaAFolgaSoNoFimDaRodada() {
        Instant t = Instant.parse("2026-12-20T10:00:05Z");
        CursorDeSincronizacao fim = CursorDeSincronizacao.incrementalComFolga(t);
        assertThat(fim.incremental()).isTrue();
        assertThat(fim.instante()).isEqualTo(Instant.parse("2026-12-20T10:00:04Z"));
        CursorDeSincronizacao pagina = CursorDeSincronizacao.retrato().seguinte(t, ID);
        assertThat(CursorDeSincronizacao.decodificar(pagina.codificar())).isEqualTo(pagina);
        assertMotivo(() -> CursorDeSincronizacao.decodificar("WHx4fHk"), Motivo.ENTRADA_INVALIDA);
    }

    @Test
    void filtroResolveListaPelaOpcaoESimNaoPeloTexto() {
        List<ColunaDoProduto> colunas = List.of(coluna("cor", TipoDeColuna.LISTA, List.of("Azul Claro", "Verde")),
                coluna("importado", TipoDeColuna.SIM_NAO, List.of()), coluna("preco", TipoDeColuna.MOEDA, List.of()));

        CriterioDeProdutos criterio = new FiltroDeProdutos("  Pão de AÇÚCAR ", true, FiltroDeProdutos.Foto.COM,
                Map.of("cor", "azul claro", "importado", "sim")).resolver(colunas);

        assertThat(criterio.termos()).containsExactly("pao", "acucar");
        assertThat(criterio.contem()).containsEntry("cor", "Azul Claro").containsEntry("importado", true);
        assertThat(criterio.ativo()).isTrue();
        assertMotivo(() -> new FiltroDeProdutos(null, null, null, Map.of("preco", "10")).resolver(colunas),
                Motivo.FILTRO_INVALIDO);
        assertMotivo(() -> new FiltroDeProdutos(null, null, null, Map.of("nao_existe", "x")).resolver(colunas),
                Motivo.FILTRO_INVALIDO);
        assertMotivo(() -> FiltroDeProdutos.Foto.de("talvez"), Motivo.FILTRO_INVALIDO);
    }

    @Test
    void filtroSobreviveAoJsonDaAcaoEmMassa() {
        FiltroDeProdutos filtro = new FiltroDeProdutos("broca", false, FiltroDeProdutos.Foto.SEM, Map.of("cor", "Azul"));
        assertThat(FiltroDeProdutos.deMapa(filtro.comoMapa())).isEqualTo(filtro);
        assertThat(FiltroDeProdutos.deMapa(Map.of())).isEqualTo(FiltroDeProdutos.NENHUM);
    }

    @Test
    void filtroComValorNuloECampoRecusadoComoFiltroInvalidoENaoNpe() {
        Map<String, Object> f = new java.util.HashMap<>();
        f.put("cor", null);

        assertMotivo(() -> FiltroDeProdutos.deMapa(Map.of("f", f)), Motivo.FILTRO_INVALIDO);
    }

    @Test
    void filtroGravadoPelaExportacaoAntigaComBooleanoTipadoAindaLe() {
        FiltroDeProdutos lido = FiltroDeProdutos.deMapa(Map.of("foto", "com", "f", Map.of("importado", true)));

        assertThat(lido.foto()).isEqualTo(FiltroDeProdutos.Foto.COM);
        assertThat(lido.campos()).containsEntry("importado", "true");
    }

    @Test
    void eventoDaFotoLevaSoIdsEAceitaAnteriorNulo() {
        UUID nova = UUID.randomUUID();
        EventoDoProduto evento = EventoDoProduto.daFoto(ID, OrigemDoProduto.MANUAL, null, null, nova);

        assertThat(evento.tipo()).isEqualTo(TipoDeEvento.FOTO);
        assertThat(evento.alteracoes()).containsEntry("foto", Arrays.asList(null, nova.toString()));
    }

    @Test
    void eventoDaImportacaoTemOrigemEImportacao() {
        UUID importacao = UUID.randomUUID();
        EventoDoProduto evento = EventoDoProduto.daImportacao(ID, TipoDeEvento.ALTERADO, null, importacao,
                Map.of("preco", Arrays.asList(1, 2)));

        assertThat(evento.origem()).isEqualTo(OrigemDoProduto.IMPORTACAO);
        assertThat(evento.importacaoId()).isEqualTo(importacao);
    }

    @Test
    void alteracoesTrazemSoOQueMudouComAntesEDepois() {
        ProdutoGravado antes = new ProdutoGravado(ID, "Broca", "broca", "BR-1",
                Map.of("preco", new BigDecimal("10.50"), "estoque", 3), true, OrigemDoProduto.MANUAL, 0, null,
                Instant.now(), null);
        DadosDoProduto depois = new DadosDoProduto("Broca 8mm", "broca 8mm", "BR-1",
                Map.of("preco", new BigDecimal("10.5"), "estoque", 4, "cor", "Azul"), true, "broca 8mm", 1);

        Map<String, Object> mudancas = AlteracoesDoProduto.entre(antes, depois);

        assertThat(mudancas).containsOnlyKeys("nome", "estoque", "cor");
        assertThat(mudancas.get("estoque")).isEqualTo(Arrays.asList(3, 4));
        assertThat(mudancas.get("cor")).isEqualTo(Arrays.asList(null, "Azul"));
    }

    private static ColunaDoProduto coluna(String chave, TipoDeColuna tipo, List<String> opcoes) {
        return new ColunaDoProduto(UUID.randomUUID(), chave, chave, tipo, opcoes, 100, false, false, true, null, true,
                false, ColunaDoProduto.Origem.MANUAL, 0);
    }

    private static void assertMotivo(ThrowingCallable chamada, Motivo motivo) {
        assertThatThrownBy(chamada).isInstanceOf(FalhaDoCatalogo.class)
                .satisfies(e -> assertThat(((FalhaDoCatalogo) e).motivo()).isEqualTo(motivo));
    }
}
