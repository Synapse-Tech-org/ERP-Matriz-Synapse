package com.synapse.crm.equipe.domain.permissao;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.EnumSet;
import java.util.Map;
import java.util.Set;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;

import com.synapse.crm.equipe.domain.permissao.EstadoDaCapacidade.Motivo;
import com.synapse.crm.sharedkernel.identidade.PapelUsuario;

/** Modulo Telefonia e {@code telefonia.ligar} (E239 fase 1): catalogo, teto por papel e flag desligada. */
class TelefoniaNoCatalogoTest {

    private static final Set<String> COM_FLAG = Set.of("telefonia");
    private static final Set<String> SEM_FLAG = Set.of("dashboard", "campanhas", "chat_interno");
    private static final ConfiguracaoDePermissoes VAZIA = ConfiguracaoDePermissoes.vazia();
    private static final Set<PapelUsuario> TETO = EnumSet.of(
            PapelUsuario.ATENDENTE, PapelUsuario.SUBGESTOR, PapelUsuario.GESTOR, PapelUsuario.ADMINISTRADOR);

    @Test
    @DisplayName("o catalogo publica o modulo telefonia, ligado a flag telefonia, com a unica capacidade telefonia.ligar")
    void catalogo() {
        assertThat(Modulo.porId("telefonia")).contains(Modulo.TELEFONIA);
        assertThat(Modulo.TELEFONIA.flag()).isEqualTo("telefonia");
        assertThat(Modulo.TELEFONIA.nivelMinimoPermitido()).isEqualTo(NivelDeAcesso.SEM_ACESSO);
        assertThat(Capacidade.porId("telefonia.ligar")).contains(Capacidade.TELEFONIA_LIGAR);
        assertThat(Capacidade.values())
                .filteredOn(c -> c.modulo() == Modulo.TELEFONIA)
                .containsExactly(Capacidade.TELEFONIA_LIGAR);
        assertThat(Capacidade.TELEFONIA_LIGAR.dependencias()).containsExactly(Capacidade.CLIENTES_ACESSAR);
        assertThat(Capacidade.TELEFONIA_LIGAR.delegavel()).isTrue();
        assertThat(Capacidade.TELEFONIA_LIGAR.sensivel()).isFalse();
    }

    @ParameterizedTest
    @EnumSource(PapelUsuario.class)
    @DisplayName("com a flag: quem atende, GESTOR e ADMINISTRADOR ligam por padrao; OPERADOR fica fora do teto")
    void papeis(PapelUsuario papel) {
        var efetivas = PoliticaDePermissoes.calcular(papel, VAZIA, VAZIA, COM_FLAG);

        boolean noTeto = TETO.contains(papel);
        assertThat(Capacidade.TELEFONIA_LIGAR.noTetoDe(papel)).isEqualTo(noTeto);
        assertThat(efetivas.permite(Capacidade.TELEFONIA_LIGAR)).as(papel.name()).isEqualTo(noTeto);
        if (noTeto) {
            assertThat(efetivas.nivel(Modulo.TELEFONIA)).isEqualTo(NivelDeAcesso.VER);
        } else {
            assertThat(efetivas.estado(Capacidade.TELEFONIA_LIGAR).motivo()).isEqualTo(Motivo.TETO_DO_PAPEL);
            assertThat(efetivas.nivel(Modulo.TELEFONIA)).isEqualTo(NivelDeAcesso.SEM_ACESSO);
        }
    }

    @Test
    @DisplayName("o teto acompanha quem recebe atendimento no rodizio, mais os perfis fixos")
    void tetoSegueQuemAtende() {
        for (PapelUsuario papel : PapelUsuario.values()) {
            boolean esperado = papel.recebeAtendimento() || PoliticaDePermissoes.perfilFixo(papel);
            assertThat(Capacidade.TELEFONIA_LIGAR.noTetoDe(papel)).as(papel.name()).isEqualTo(esperado);
        }
    }

    @ParameterizedTest
    @EnumSource(PapelUsuario.class)
    @DisplayName("flag desligada: ninguem liga, nem o ADMINISTRADOR, e o modulo fica sem acesso")
    void flagDesligada(PapelUsuario papel) {
        var efetivas = PoliticaDePermissoes.calcular(papel, VAZIA, VAZIA, SEM_FLAG);

        assertThat(efetivas.permite(Capacidade.TELEFONIA_LIGAR)).isFalse();
        assertThat(efetivas.nivel(Modulo.TELEFONIA)).isEqualTo(NivelDeAcesso.SEM_ACESSO);
        if (Capacidade.TELEFONIA_LIGAR.noTetoDe(papel)) {
            assertThat(efetivas.estado(Capacidade.TELEFONIA_LIGAR).motivo()).isEqualTo(Motivo.FLAG_DESLIGADA);
        }
    }

    @Test
    @DisplayName("flag desligada: salvar telefonia.ligar num perfil e recusado")
    void flagDesligadaRecusaPerfil() {
        var perfil = new ConfiguracaoDePermissoes(Map.of(), Map.of(Capacidade.TELEFONIA_LIGAR, true));

        assertThatThrownBy(() -> PoliticaDePermissoes.validarPerfil(PapelUsuario.ATENDENTE, perfil, SEM_FLAG))
                .isInstanceOfSatisfying(PermissaoInvalidaException.class, e -> assertThat(e.violacoes())
                        .extracting(Violacao::codigo)
                        .containsOnly(Violacao.Codigo.FLAG_DESLIGADA));
    }

    @Test
    @DisplayName("o perfil ATENDENTE pode desligar a ligacao; o modulo em Sem acesso tambem corta")
    void perfilDesliga() {
        var desligada = new ConfiguracaoDePermissoes(Map.of(), Map.of(Capacidade.TELEFONIA_LIGAR, false));
        assertThatCode(() -> PoliticaDePermissoes.validarPerfil(PapelUsuario.ATENDENTE, desligada, COM_FLAG))
                .doesNotThrowAnyException();
        assertThat(PoliticaDePermissoes.calcular(PapelUsuario.ATENDENTE, desligada, VAZIA, COM_FLAG)
                        .estado(Capacidade.TELEFONIA_LIGAR).motivo())
                .isEqualTo(Motivo.DESLIGADO);

        var semAcesso = new ConfiguracaoDePermissoes(Map.of(Modulo.TELEFONIA, NivelDeAcesso.SEM_ACESSO), Map.of());
        assertThat(PoliticaDePermissoes.calcular(PapelUsuario.ATENDENTE, semAcesso, VAZIA, COM_FLAG)
                        .estado(Capacidade.TELEFONIA_LIGAR).motivo())
                .isEqualTo(Motivo.NIVEL_DO_MODULO);
    }

    @Test
    @DisplayName("sem acesso a clientes, nao liga: a ligacao e para lead")
    void dependeDeAcessoAClientes() {
        var semClientes = new ConfiguracaoDePermissoes(Map.of(), Map.of(Capacidade.CLIENTES_ACESSAR, false));

        var efetivas = PoliticaDePermissoes.calcular(PapelUsuario.ATENDENTE, semClientes, VAZIA, COM_FLAG);

        assertThat(efetivas.permite(Capacidade.TELEFONIA_LIGAR)).isFalse();
        assertThat(efetivas.estado(Capacidade.TELEFONIA_LIGAR).motivo()).isEqualTo(Motivo.DEPENDENCIA);
    }
}
