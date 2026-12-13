package com.synapse.crm.atendimento.application.respostaavaliacao;

import java.text.Normalizer;
import java.time.Instant;
import java.util.Locale;
import java.util.Optional;
import java.util.UUID;

import org.springframework.stereotype.Component;

import com.synapse.crm.atendimento.application.AtendimentoRepositorio;
import com.synapse.crm.atendimento.application.referencia.OrigemDeMensagem;
import com.synapse.crm.atendimento.application.referencia.OrigemDeMensagemRepositorio;
import com.synapse.crm.atendimento.domain.atendimento.Atendimento;
import com.synapse.crm.atendimento.domain.atendimento.StatusAtendimento;
import com.synapse.crm.atendimento.domain.mensagem.ReferenciaDeMensagem;
import com.synapse.crm.atendimento.domain.mensagem.TipoReferencia;

/**
 * Decide se a mensagem recebida e o toque do cliente no botao do convite de avaliacao (E245).
 *
 * <p>So faz sentido quando o lead nao tem atendimento aberto; quem chama garante isso. Na duvida a
 * resposta e "nao", e o caminho de sempre abre um atendimento novo.
 */
@Component
public class DetectorDeRespostaDeAvaliacao {

    private final AtendimentoRepositorio atendimentos;
    private final ConviteDeAvaliacaoRepositorio convites;
    private final OrigemDeMensagemRepositorio origens;

    public DetectorDeRespostaDeAvaliacao(
            AtendimentoRepositorio atendimentos,
            ConviteDeAvaliacaoRepositorio convites,
            OrigemDeMensagemRepositorio origens) {
        this.atendimentos = atendimentos;
        this.convites = convites;
        this.origens = origens;
    }

    /**
     * O convite citado, achado pelo id externo.
     *
     * <p>Na Z-API e na Evolution a citacao se resolve pela correlacao de canal, que o registro de
     * {@code mensagens-enviadas} nao grava: sem este caminho o toque no botao chegaria sem citacao. Vale so
     * para convite de avaliacao com opcoes e com a chave ligada; para qualquer outra mensagem citada nada
     * muda. Quem chama confere que o convite e do mesmo lead.
     */
    public Optional<OrigemDeMensagem> conviteCitado(String idExterno) {
        if (!convites.habilitada()) {
            return Optional.empty();
        }
        return origens.buscarPorWamid(idExterno).filter(origem -> !convites
                .opcoesDoConvite(origem.mensagem().id(), origem.mensagem().enviadoEm())
                .isEmpty());
    }

    /**
     * As checagens vao da mais barata para a mais cara: sem citacao o banco nem e tocado, e com a chave
     * desligada nada do historico e lido.
     *
     * @param conteudo texto recebido; {@code null} para midia
     * @return o atendimento finalizado que deve receber a mensagem
     */
    public Optional<Atendimento> atendimentoAvaliado(
            UUID leadId, String conteudo, ReferenciaDeMensagem referencia, Instant agora) {
        if (referencia == null || referencia.tipo() != TipoReferencia.RESPOSTA || conteudo == null) {
            return Optional.empty();
        }
        String resposta = normalizar(conteudo);
        if (resposta.isEmpty()
                || !convites.habilitada()
                || !dentroDaJanela(referencia.origemEnviadaEm(), agora)) {
            return Optional.empty();
        }
        return atendimentos.maisRecenteDoLead(leadId)
                .filter(ultimo -> ultimo.id().equals(referencia.origemAtendimentoId()))
                .filter(ultimo -> ultimo.status() == StatusAtendimento.FINALIZADO)
                .filter(ultimo -> convites
                        .opcoesDoConvite(referencia.origemMensagemId(), referencia.origemEnviadaEm())
                        .stream()
                        .anyMatch(opcao -> normalizar(opcao).equals(resposta)));
    }

    /** No limite exato o convite ja venceu, como na automacao. Sem janela valida, a regra nao se aplica. */
    private boolean dentroDaJanela(Instant enviadoEm, Instant agora) {
        return convites.janela()
                .filter(janela -> enviadoEm.isAfter(agora.minus(janela)))
                .isPresent();
    }

    private static String normalizar(String texto) {
        return Normalizer.normalize(texto, Normalizer.Form.NFD)
                .replaceAll("\\p{M}+", "")
                .toLowerCase(Locale.ROOT)
                .strip();
    }
}
