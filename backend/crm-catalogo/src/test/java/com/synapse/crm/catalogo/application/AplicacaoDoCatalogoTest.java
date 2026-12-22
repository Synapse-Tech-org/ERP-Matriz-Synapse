package com.synapse.crm.catalogo.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.util.HashMap;
import java.util.Map;
import java.util.Set;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.security.access.prepost.PreAuthorize;

import com.synapse.crm.catalogo.application.FalhaDoCatalogo.Motivo;
import com.synapse.crm.sharedkernel.permissao.VerificadorDeCapacidades;

class AplicacaoDoCatalogoTest {

    @Test
    @DisplayName("flag desligada: exigir() lanca CATALOGO_DESLIGADO; ligada: passa")
    void flag() {
        FlagDoCatalogo desligada = new FlagDoCatalogo(() -> Set.of("telefonia"));
        FlagDoCatalogo ligada = new FlagDoCatalogo(() -> Set.of(FlagDoCatalogo.CHAVE));

        assertThat(desligada.ligada()).isFalse();
        assertThatThrownBy(desligada::exigir).isInstanceOfSatisfying(FalhaDoCatalogo.class,
                f -> assertThat(f.motivo()).isEqualTo(Motivo.CATALOGO_DESLIGADO));
        assertThat(ligada.ligada()).isTrue();
        assertThatCode(ligada::exigir).doesNotThrowAnyException();
    }

    @Test
    @DisplayName("falha: mensagem e o motivo, sem pilha nem causa; propriedades copiadas e somente leitura")
    void falha() {
        Map<String, Object> extras = new HashMap<>(Map.of("produtosQueImpedem", 3));
        FalhaDoCatalogo falha = new FalhaDoCatalogo(Motivo.TIPO_INCOMPATIVEL, extras);
        extras.put("outra", 1);

        assertThat(falha.getMessage()).isEqualTo("TIPO_INCOMPATIVEL");
        assertThat(falha.getStackTrace()).isEmpty();
        assertThat(falha.getCause()).isNull();
        assertThat(falha.propriedades()).containsExactly(Map.entry("produtosQueImpedem", 3));
        assertThatThrownBy(() -> falha.propriedades().put("x", 1)).isInstanceOf(UnsupportedOperationException.class);
        assertThat(falha.detalhe()).isEmpty();
        assertThat(new FalhaDoCatalogo(Motivo.NAO_ENCONTRADO).propriedades()).isEmpty();
        assertThat(new FalhaDoCatalogo(Motivo.LINK_INVALIDO, "Texto proprio", null).detalhe()).contains("Texto proprio");
        assertThat(new FalhaDoCatalogo(Motivo.LINK_INVALIDO, " ", Map.of()).detalhe()).isEmpty();
    }

    @Test
    @DisplayName("permissoes: podeEditar segue a capacidade automacao.produtos, nos dois sentidos")
    void permissoes() {
        VerificadorDeCapacidades capacidades = mock(VerificadorDeCapacidades.class);
        var consultar = new ConsultarPermissoesDoCatalogoUseCase(capacidades);

        when(capacidades.permite("automacao.produtos")).thenReturn(true);
        assertThat(consultar.executar().podeEditar()).isTrue();
        when(capacidades.permite("automacao.produtos")).thenReturn(false);
        assertThat(consultar.executar().podeEditar()).isFalse();
    }

    @Test
    @DisplayName("permissoes: leitura exige papel de gestao e automacao.ver")
    void permissoesAnotadas() throws NoSuchMethodException {
        PreAuthorize regra = ConsultarPermissoesDoCatalogoUseCase.class.getMethod("executar")
                .getAnnotation(PreAuthorize.class);

        assertThat(regra.value()).contains("'GESTOR'", "'SUBGESTOR'", "'ADMINISTRADOR'",
                "@capacidades.permite('automacao.ver')").doesNotContain("ATENDENTE", "OPERADOR");
    }
}
