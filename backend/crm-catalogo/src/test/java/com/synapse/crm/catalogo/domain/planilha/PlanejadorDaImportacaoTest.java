package com.synapse.crm.catalogo.domain.planilha;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import org.junit.jupiter.api.Test;

import com.synapse.crm.catalogo.domain.ColunaDoProduto;
import com.synapse.crm.catalogo.domain.ModoDeImportacao;
import com.synapse.crm.catalogo.domain.OrigemDoProduto;
import com.synapse.crm.catalogo.domain.TipoDeColuna;
import com.synapse.crm.catalogo.domain.planilha.DecisaoDaLinha.Atualizar;
import com.synapse.crm.catalogo.domain.planilha.DecisaoDaLinha.Criar;
import com.synapse.crm.catalogo.domain.planilha.DecisaoDaLinha.Recusar;
import com.synapse.crm.catalogo.domain.planilha.DecisaoDaLinha.SemEfeito;
import com.synapse.crm.catalogo.domain.planilha.MapeamentoDaImportacao.DestinoDaColuna;
import com.synapse.crm.catalogo.domain.planilha.MapeamentoDaImportacao.MapeamentoInvalidoException;
import com.synapse.crm.catalogo.domain.planilha.MapeamentoDaImportacao.Problema;

class PlanejadorDaImportacaoTest {

    private static final UUID IMPORTACAO = UUID.randomUUID();
    private final List<ColunaDoProduto> colunas = ColunasDaPlanilha.padrao();
    private final List<DestinoDaColuna> destinos = List.of(new DestinoDaColuna(0, "nome"), new DestinoDaColuna(1, "codigo"),
            new DestinoDaColuna(2, "preco"));

    @Test
    void adicionarCriaERecusaCodigoEmUsoECodigoRepetido() {
        List<DecisaoDaLinha> decisoes = planejar(ModoDeImportacao.ADICIONAR,
                Map.of("VT-1", existente("VT-1", OrigemDoProduto.MANUAL, null, null)),
                linha(2, "Vidro", "vt-9", "R$ 10,00"),
                linha(3, "Box", "VT-1", "5"),
                linha(4, "Vidro de novo", "VT-9", "7"));

        assertThat(decisoes.get(0)).isInstanceOfSatisfying(Criar.class, c -> {
            assertThat(c.nome()).isEqualTo("Vidro");
            assertThat(c.valores()).containsEntry("preco", new BigDecimal("10.00"));
        });
        assertThat(motivo(decisoes.get(1))).isEqualTo(MotivoDaLinha.CODIGO_EM_USO.name());
        assertThat(motivo(decisoes.get(2))).isEqualTo(MotivoDaLinha.CODIGO_REPETIDO.name());
    }

    @Test
    void valorInvalidoRecusaComIndiceDaPlanilhaEChaveDaColuna() {
        List<DecisaoDaLinha> decisoes = planejar(ModoDeImportacao.ADICIONAR, Map.of(), linha(2, "Vidro", "", "abc"),
                linha(3, "", "X", "1"));

        assertThat(decisoes.get(0)).isInstanceOfSatisfying(Recusar.class, r -> assertThat(r.erros())
                .singleElement().satisfies(e -> {
                    assertThat(e.indice()).isEqualTo(2);
                    assertThat(e.coluna()).isEqualTo("preco");
                }));
        assertThat(decisoes.get(1)).isInstanceOfSatisfying(Recusar.class,
                r -> assertThat(r.erros()).extracting(ErroDeCelula::coluna).contains("nome"));
    }

    @Test
    void linhaJaCriadaPorEstaImportacaoNaoDuplica() {
        List<DecisaoDaLinha> decisoes = planejar(ModoDeImportacao.ADICIONAR,
                Map.of("VT-1", existente("VT-1", OrigemDoProduto.IMPORTACAO, IMPORTACAO, 2)),
                linha(2, "Vidro", "VT-1", "1"));

        assertThat(decisoes).singleElement().isInstanceOf(SemEfeito.class);
    }

    @Test
    void atualizarPorCodigoAtualizaCriaEMantemValorDeCelulaVazia() {
        ProdutoExistente atual = existente("VT-1", OrigemDoProduto.MANUAL, null, null);
        List<DecisaoDaLinha> decisoes = planejar(ModoDeImportacao.ATUALIZAR_POR_CODIGO, Map.of("VT-1", atual),
                linha(2, "Vidro novo", "vt-1", ""),
                linha(3, "Box", "BX-1", "3"),
                linha(4, "Sem código", "", "3"));

        assertThat(decisoes.get(0)).isInstanceOfSatisfying(Atualizar.class, a -> {
            assertThat(a.produtoId()).isEqualTo(atual.id());
            assertThat(a.nome()).isEqualTo("Vidro novo");
            assertThat((BigDecimal) a.valores().get("preco")).isEqualByComparingTo("50");
            assertThat(a.alteracoes()).containsOnlyKeys("nome");
        });
        assertThat(decisoes.get(1)).isInstanceOf(Criar.class);
        assertThat(decisoes.get(2)).isInstanceOf(Recusar.class);
    }

    @Test
    void atualizarSemMudancaNaoGeraEfeito() {
        List<DecisaoDaLinha> decisoes = planejar(ModoDeImportacao.ATUALIZAR_POR_CODIGO,
                Map.of("VT-1", existente("VT-1", OrigemDoProduto.MANUAL, null, null)),
                linha(2, "Produto VT-1", "VT-1", "50,00"));

        assertThat(decisoes).singleElement().isInstanceOf(SemEfeito.class);
    }

    @Test
    void produtoDoErpMantemNomeEColunasDoErp() {
        List<ColunaDoProduto> comErp = new ArrayList<>(colunas);
        comErp.set(2, ColunasDaPlanilha.coluna("preco", "Preço", TipoDeColuna.MOEDA, ColunaDoProduto.Origem.ERP, true,
                List.of()));
        MapeamentoDaImportacao mapeamento = MapeamentoDaImportacao.validar(destinos, 3, comErp,
                ModoDeImportacao.ATUALIZAR_POR_CODIGO);
        PlanejadorDaImportacao planejador = new PlanejadorDaImportacao(IMPORTACAO,
                ModoDeImportacao.ATUALIZAR_POR_CODIGO, mapeamento, comErp);

        List<DecisaoDaLinha> decisoes = planejador.planejar(List.of(mapeamento.ler(linha(2, "Outro", "VT-1", "1"))),
                Map.of("VT-1", existente("VT-1", OrigemDoProduto.ERP, null, null)), new HashSet<>());

        assertThat(decisoes).singleElement().isInstanceOf(SemEfeito.class);
    }

    @Test
    void codigosVistosEmLotesAnterioresContinuamValendo() {
        Set<String> vistos = new HashSet<>(Set.of("VT-1"));
        MapeamentoDaImportacao mapeamento = mapeamento(ModoDeImportacao.ADICIONAR);
        List<DecisaoDaLinha> decisoes = new PlanejadorDaImportacao(IMPORTACAO, ModoDeImportacao.ADICIONAR, mapeamento,
                colunas).planejar(List.of(mapeamento.ler(linha(900, "Vidro", "vt-1", "1"))), Map.of(), vistos);

        assertThat(motivo(decisoes.get(0))).isEqualTo(MotivoDaLinha.CODIGO_REPETIDO.name());
    }

    @Test
    void mapeamentoExigeNomeECodigoNoModoAtualizar() {
        assertThatThrownBy(() -> MapeamentoDaImportacao.validar(List.of(new DestinoDaColuna(1, "codigo")), 3, colunas,
                ModoDeImportacao.ADICIONAR))
                .isInstanceOfSatisfying(MapeamentoInvalidoException.class,
                        e -> assertThat(e.problema()).isEqualTo(Problema.NOME_NAO_MAPEADO));
        assertThatThrownBy(() -> MapeamentoDaImportacao.validar(List.of(new DestinoDaColuna(0, "nome")), 3, colunas,
                ModoDeImportacao.ATUALIZAR_POR_CODIGO))
                .isInstanceOfSatisfying(MapeamentoInvalidoException.class,
                        e -> assertThat(e.problema()).isEqualTo(Problema.CODIGO_NAO_MAPEADO));
        assertThatThrownBy(() -> MapeamentoDaImportacao.validar(List.of(new DestinoDaColuna(0, "nome"), new DestinoDaColuna(7, "preco")),
                3, colunas, ModoDeImportacao.ADICIONAR))
                .isInstanceOfSatisfying(MapeamentoInvalidoException.class,
                        e -> assertThat(e.problema()).isEqualTo(Problema.INDICE_FORA_DA_PLANILHA));
        assertThatThrownBy(() -> MapeamentoDaImportacao.validar(List.of(new DestinoDaColuna(0, "nome"), new DestinoDaColuna(1, "xpto")),
                3, colunas, ModoDeImportacao.ADICIONAR))
                .isInstanceOfSatisfying(MapeamentoInvalidoException.class,
                        e -> assertThat(e.problema()).isEqualTo(Problema.COLUNA_INEXISTENTE));
    }

    private List<DecisaoDaLinha> planejar(ModoDeImportacao modo, Map<String, ProdutoExistente> existentes,
            LinhaDaPlanilha... linhas) {
        MapeamentoDaImportacao mapeamento = mapeamento(modo);
        List<ProdutoDaLinha> produtos = List.of(linhas).stream().map(mapeamento::ler).toList();
        return new PlanejadorDaImportacao(IMPORTACAO, modo, mapeamento, colunas).planejar(produtos,
                new HashMap<>(existentes), new HashSet<>());
    }

    private MapeamentoDaImportacao mapeamento(ModoDeImportacao modo) {
        return MapeamentoDaImportacao.validar(destinos, 3, colunas, modo);
    }

    private static LinhaDaPlanilha linha(int numero, String nome, String codigo, String preco) {
        return new LinhaDaPlanilha(numero, List.of(nome, codigo, preco));
    }

    private static ProdutoExistente existente(String codigo, OrigemDoProduto origem, UUID importacaoId,
            Integer linha) {
        return new ProdutoExistente(UUID.randomUUID(), "Produto " + codigo, codigo,
                Map.of("preco", new BigDecimal("50")), origem, importacaoId, linha);
    }

    private static String motivo(DecisaoDaLinha decisao) {
        assertThat(decisao).isInstanceOf(Recusar.class);
        return ((Recusar) decisao).erros().get(0).motivo();
    }
}
