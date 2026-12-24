package com.synapse.crm.atendimento.application.painel.operacional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Set;
import java.util.UUID;

import org.junit.jupiter.api.Test;

import com.synapse.crm.sharedkernel.identidade.PapelUsuario;
import com.synapse.crm.sharedkernel.identidade.UsuarioAutenticado;
import com.synapse.crm.sharedkernel.identidade.UsuarioContext;
import com.synapse.crm.sharedkernel.permissao.ConsultaDeFuncionalidades;

/** E244: a fila operacional so prioriza os fixados com o layout V2; sem ele, a ordem e o cursor sao os de antes. */
class ListarFilaOperacionalFixadosTest {
    private final PainelOperacionalRepositorio repositorio = mock(PainelOperacionalRepositorio.class);
    private final UsuarioContext usuarios = mock(UsuarioContext.class);
    private final ConsultaDeFuncionalidades funcionalidades = mock(ConsultaDeFuncionalidades.class);
    private final Instant agora = Instant.parse("2026-12-10T12:00:00Z");
    private final ListarFilaOperacionalUseCase caso = new ListarFilaOperacionalUseCase(
            repositorio, usuarios, Clock.fixed(agora, ZoneOffset.UTC), "America/Sao_Paulo", funcionalidades,
            com.synapse.crm.atendimento.application.filahumano.LeituraDaFilaAguardandoHumano.DESLIGADA);
    private final FiltroOperacional filtro =
            new FiltroOperacional(FiltroOperacional.Fila.EM_ABERTO, null, false, "", null, FiltroOperacional.Sinal.TODOS);

    ListarFilaOperacionalFixadosTest() {
        when(usuarios.atual()).thenReturn(new UsuarioAutenticado(UUID.randomUUID(), PapelUsuario.GESTOR, false));
        when(repositorio.limiteMinutos()).thenReturn(20);
    }

    @Test
    void semLayoutV2PedeAFilaSemFixadosEMantemOCursorDoUltimoCartao() {
        when(funcionalidades.habilitadas()).thenReturn(Set.of());
        var recente = conversa(agora, null);
        var fixado = conversa(agora.minusSeconds(60), agora);
        when(repositorio.listar(any(), any(), any(), any(), any(), anyInt(), eq(filtro), any(), any(), eq(2), eq(false)))
                .thenReturn(List.of(recente, fixado));

        var pagina = caso.executar(filtro, 1, null);

        assertThat(pagina.itens()).containsExactly(recente);
        assertThat(pagina.proximoCursor()).isNotNull();
    }

    @Test
    void comLayoutV2OFixadoVemAntesENaoContaNoTamanho() {
        when(funcionalidades.habilitadas()).thenReturn(Set.of("atendimentos_layout_v2"));
        var fixado = conversa(agora.minusSeconds(60), agora);
        var recente = conversa(agora, null);
        when(repositorio.listar(any(), any(), any(), any(), any(), anyInt(), eq(filtro), any(), any(), eq(2), eq(true)))
                .thenReturn(List.of(fixado, recente));

        var pagina = caso.executar(filtro, 1, null);

        assertThat(pagina.itens()).containsExactly(fixado, recente);
        assertThat(pagina.proximoCursor()).isNull();
    }

    private static PainelOperacional.Conversa conversa(Instant atividade, Instant fixadoEm) {
        return new PainelOperacional.Conversa(UUID.randomUUID(), UUID.randomUUID(), "Lead", null, null, "EM_ATENDIMENTO",
                null, null, 0, atividade, null, null, null, "EM_ATENDIMENTO", null, null, atividade, false, "WHATSAPP",
                false, false, fixadoEm != null, fixadoEm, false);
    }
}
