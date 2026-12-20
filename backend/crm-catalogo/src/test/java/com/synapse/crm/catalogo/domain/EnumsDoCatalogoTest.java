package com.synapse.crm.catalogo.domain;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.Arrays;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Os nomes dos enums sao gravados no banco: precisam ser exatamente os valores dos CHECKs da V150. Renomear uma
 * constante sem migration faria o INSERT falhar so em producao.
 */
class EnumsDoCatalogoTest {

    @Test
    @DisplayName("os enums batem com os CHECKs da V150")
    void batemComOsChecks() {
        assertThat(nomes(TipoDeColuna.values()))
                .containsExactly("TEXTO", "TEXTO_LONGO", "NUMERO", "MOEDA", "SIM_NAO", "LISTA", "URL");
        assertThat(nomes(OrigemDoProduto.values())).containsExactly("MANUAL", "IMPORTACAO", "ERP");
        assertThat(nomes(ColunaDoProduto.Origem.values())).containsExactly("MANUAL", "ERP");
        assertThat(nomes(StatusDaImportacao.values()))
                .containsExactly("ENVIADA", "ANALISADA", "PROCESSANDO", "CONCLUIDA", "FALHOU", "CANCELADA");
        assertThat(nomes(ModoDeImportacao.values())).containsExactly("ADICIONAR", "ATUALIZAR_POR_CODIGO");
    }

    @Test
    @DisplayName("regras dos enums: so LISTA tem opcoes, so ERP e somente leitura, tres status encerram")
    void regras() {
        assertThat(Arrays.stream(TipoDeColuna.values()).filter(TipoDeColuna::aceitaOpcoes))
                .containsExactly(TipoDeColuna.LISTA);
        assertThat(Arrays.stream(OrigemDoProduto.values()).filter(OrigemDoProduto::somenteLeituraNaApi))
                .containsExactly(OrigemDoProduto.ERP);
        assertThat(Arrays.stream(StatusDaImportacao.values()).filter(StatusDaImportacao::encerrada))
                .containsExactly(StatusDaImportacao.CONCLUIDA, StatusDaImportacao.FALHOU, StatusDaImportacao.CANCELADA);
        assertThat(ModoDeImportacao.ATUALIZAR_POR_CODIGO.exigeCodigo()).isTrue();
        assertThat(ModoDeImportacao.ADICIONAR.exigeCodigo()).isFalse();
    }

    private static String[] nomes(Enum<?>[] valores) {
        return Arrays.stream(valores).map(Enum::name).toArray(String[]::new);
    }
}
