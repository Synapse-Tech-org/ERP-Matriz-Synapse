package com.synapse.crm.atendimento.application.respostaavaliacao;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullSource;
import org.junit.jupiter.params.provider.ValueSource;

import com.synapse.crm.atendimento.application.AtendimentoRepositorio;
import com.synapse.crm.atendimento.application.referencia.OrigemDeMensagem;
import com.synapse.crm.atendimento.application.referencia.OrigemDeMensagemRepositorio;
import com.synapse.crm.atendimento.domain.atendimento.Atendimento;
import com.synapse.crm.atendimento.domain.mensagem.Mensagem;
import com.synapse.crm.atendimento.domain.mensagem.ReferenciaDeMensagem;
import com.synapse.crm.atendimento.domain.mensagem.Remetente;
import com.synapse.crm.atendimento.domain.mensagem.TipoMensagem;
import com.synapse.crm.atendimento.domain.mensagem.TipoReferencia;

class DetectorDeRespostaDeAvaliacaoTest {

    private static final Instant AGORA = Instant.parse("2026-12-10T19:43:49Z");
    private static final UUID LEAD = UUID.randomUUID();
    private static final UUID CONVITE = UUID.randomUUID();
    private static final Duration JANELA = Duration.ofMinutes(180);

    private AtendimentoRepositorio atendimentos;
    private ConviteDeAvaliacaoRepositorio convites;
    private OrigemDeMensagemRepositorio origens;
    private DetectorDeRespostaDeAvaliacao detector;
    private Atendimento finalizado;

    @BeforeEach
    void preparar() {
        atendimentos = mock(AtendimentoRepositorio.class);
        convites = mock(ConviteDeAvaliacaoRepositorio.class);
        origens = mock(OrigemDeMensagemRepositorio.class);
        detector = new DetectorDeRespostaDeAvaliacao(atendimentos, convites, origens);
        finalizado = Atendimento.abrirComIa(UUID.randomUUID(), LEAD, null, null, AGORA.minusSeconds(600))
                .finalizar(AGORA.minusSeconds(8));
        when(convites.habilitada()).thenReturn(true);
        when(convites.janela()).thenReturn(Optional.of(JANELA));
        when(atendimentos.maisRecenteDoLead(LEAD)).thenReturn(Optional.of(finalizado));
        when(convites.opcoesDoConvite(any(), any())).thenReturn(List.of("Ruim", "Bom", "Ótimo"));
    }

    @ParameterizedTest
    @ValueSource(strings = {"Ótimo", "Otimo", "ótimo", " OTIMO ", "bom", "RUIM"})
    void opcaoDoConvite_semAcentoCaixaOuEspacos_eRespostaDeAvaliacao(String conteudo) {
        assertThat(avaliar(conteudo, citando(finalizado.id(), AGORA.minusSeconds(5)))).contains(finalizado);
    }

    @ParameterizedTest
    @NullSource
    @ValueSource(strings = {"", "   ", "Otimo, mas quero remarcar", "otim", "Otimo!"})
    void textoQueNaoEUmaOpcao_naoE(String conteudo) {
        assertThat(avaliar(conteudo, citando(finalizado.id(), AGORA.minusSeconds(5)))).isEmpty();
    }

    @Test
    void semCitacao_naoConsultaNada() {
        assertThat(avaliar("Otimo", null)).isEmpty();
        verifyNoInteractions(atendimentos, convites);
    }

    @Test
    void referenciaDeEncaminhamento_naoE() {
        var encaminhada = new ReferenciaDeMensagem(
                TipoReferencia.ENCAMINHAMENTO, CONVITE, AGORA.minusSeconds(5), finalizado.id(),
                "", "", "", null);

        assertThat(avaliar("Otimo", encaminhada)).isEmpty();
    }

    @Test
    void conviteDentroDaJanela_vale() {
        var quaseVencido = AGORA.minus(JANELA).plusSeconds(1);

        assertThat(avaliar("Otimo", citando(finalizado.id(), quaseVencido))).contains(finalizado);
    }

    @Test
    void conviteNoLimiteDaJanela_jaVenceu() {
        assertThat(avaliar("Otimo", citando(finalizado.id(), AGORA.minus(JANELA)))).isEmpty();
        verifyNoInteractions(atendimentos);
    }

    @Test
    void janelaMaiorNaConfiguracao_valeSemMudarCodigo() {
        when(convites.janela()).thenReturn(Optional.of(Duration.ofHours(24)));

        assertThat(avaliar("Otimo", citando(finalizado.id(), AGORA.minus(Duration.ofHours(20)))))
                .contains(finalizado);
    }

    @Test
    void semJanelaValida_aRegraNaoSeAplica() {
        when(convites.janela()).thenReturn(Optional.empty());

        assertThat(avaliar("Otimo", citando(finalizado.id(), AGORA.minusSeconds(5)))).isEmpty();
        verifyNoInteractions(atendimentos);
    }

    @Test
    void chaveDesligada_naoConsultaOHistorico() {
        when(convites.habilitada()).thenReturn(false);

        assertThat(avaliar("Otimo", citando(finalizado.id(), AGORA.minusSeconds(5)))).isEmpty();
        verifyNoInteractions(atendimentos);
        verify(convites, never()).opcoesDoConvite(any(), any());
    }

    @Test
    void atendimentoCitadoNaoEOMaisRecente_naoE() {
        assertThat(avaliar("Otimo", citando(UUID.randomUUID(), AGORA.minusSeconds(5)))).isEmpty();
    }

    @Test
    void atendimentoMaisRecenteAindaAberto_naoE() {
        var aberto = Atendimento.abrirComIa(UUID.randomUUID(), LEAD, null, null, AGORA.minusSeconds(60));
        when(atendimentos.maisRecenteDoLead(LEAD)).thenReturn(Optional.of(aberto));

        assertThat(avaliar("Otimo", citando(aberto.id(), AGORA.minusSeconds(5)))).isEmpty();
    }

    @Test
    void citadaSemOpcoesDeAvaliacao_naoE() {
        when(convites.opcoesDoConvite(any(), any())).thenReturn(List.of());

        assertThat(avaliar("Otimo", citando(finalizado.id(), AGORA.minusSeconds(5)))).isEmpty();
    }

    private Optional<Atendimento> avaliar(String conteudo, ReferenciaDeMensagem referencia) {
        return detector.atendimentoAvaliado(LEAD, conteudo, referencia, AGORA);
    }

    @Test
    void conviteCitado_comOpcoes_eAchadoPeloIdExterno() {
        OrigemDeMensagem origem = origem();
        when(origens.buscarPorWamid("wamid-convite")).thenReturn(Optional.of(origem));

        assertThat(detector.conviteCitado("wamid-convite")).contains(origem);
    }

    @Test
    void conviteCitado_queNaoEConviteComOpcoes_naoEResolvido() {
        OrigemDeMensagem origem = origem();
        when(origens.buscarPorWamid("wamid-outra")).thenReturn(Optional.of(origem));
        when(convites.opcoesDoConvite(any(), any())).thenReturn(List.of());

        assertThat(detector.conviteCitado("wamid-outra")).isEmpty();
    }

    @Test
    void conviteCitado_comAChaveDesligada_naoConsultaOHistorico() {
        when(convites.habilitada()).thenReturn(false);

        assertThat(detector.conviteCitado("wamid-convite")).isEmpty();
        verifyNoInteractions(origens);
    }

    private OrigemDeMensagem origem() {
        var mensagem = Mensagem.interativa(
                CONVITE, finalizado.id(), Remetente.ia(), TipoMensagem.BOTOES, "Como foi?", "[]", AGORA.minusSeconds(5));
        return new OrigemDeMensagem(mensagem, LEAD, "Cliente", null, false);
    }

    private static ReferenciaDeMensagem citando(UUID atendimentoId, Instant enviadaEm) {
        return new ReferenciaDeMensagem(
                TipoReferencia.RESPOSTA, CONVITE, enviadaEm, atendimentoId, "IA", "BOTOES", "Como foi?", null);
    }
}
