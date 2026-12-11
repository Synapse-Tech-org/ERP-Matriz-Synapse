package com.synapse.crm.atendimento.infrastructure.persistencia;

/**
 * Como reconhecer, no banco, a resposta de avaliacao gravada no atendimento ja encerrado (E245).
 *
 * <p>Nao ha coluna para isso: e a mensagem que cita um convite de origem {@code AVALIACAO} e foi
 * gravada depois da finalizacao. Mensagem recebida com o atendimento aberto e sempre anterior a ela.
 * Um lugar so, porque a Automacao e os contadores de nao lidas tem que concordar.
 */
public final class SqlDeRespostaDeAvaliacao {

    private SqlDeRespostaDeAvaliacao() {}

    /**
     * Condicao SQL, sempre verdadeira ou falsa (nunca nula, para poder ser negada).
     *
     * @param mensagem alias de {@code mensagem} na consulta
     * @param atendimento alias do {@code atendimento} dessa mensagem
     */
    public static String condicao(String mensagem, String atendimento) {
        return "(" + atendimento + ".finalizado_em IS NOT NULL"
                + " AND " + mensagem + ".enviado_em >= " + atendimento + ".finalizado_em"
                + " AND EXISTS (SELECT 1 FROM mensagem_referencia r"
                + " JOIN mensagem_origem_automacao o ON o.mensagem_id = r.origem_mensagem_id AND o.tipo = 'AVALIACAO'"
                + " WHERE r.mensagem_id = " + mensagem + ".id"
                + " AND r.mensagem_enviada_em = " + mensagem + ".enviado_em"
                + " AND r.tipo = 'RESPOSTA'))";
    }
}
