package com.synapse.crm.equipe.infrastructure.persistencia;

import com.synapse.crm.equipe.application.disponibilidade.EscopoDoRodizio;

/**
 * Trechos de SQL de ferias do rodizio (sempre aplicados; a chave {@code ia.distribuicao.ferias_substituicao} nao e mais lida).
 * O alias {@code u}
 * e o candidato e {@code d} a linha de disponibilidade dele, que pode nao existir (LEFT JOIN).
 */
final class FiltrosDeFerias {

    static final String PERIODO_ATIVO =
            "f.cancelado_em IS NULL AND f.inicio <= CURRENT_TIMESTAMP AND CURRENT_TIMESTAMP < f.fim";

    static final String FORA_DAS_FERIAS =
            " AND NOT EXISTS (SELECT 1 FROM ferias_usuario f WHERE f.usuario_id = u.id AND " + PERIODO_ATIVO + ")";

    private FiltrosDeFerias() {}

    /**
     * Quem pode ser candidato: membro do rodizio (no setor pedido) ou substituto de um membro de ferias agora. O
     * membro e julgado pelas regras do rodizio, menos presenca; o setor pedido vale para ele, e o substituto herda.
     * Com setor no escopo, os dois {@code ?} recebem o mesmo id, nesta ordem.
     */
    static String membroOuSubstituto(EscopoDoRodizio escopo) {
        String membro = escopo.setorId() == null
                ? "d.disponivel_para_ia = TRUE"
                : "(d.disponivel_para_ia = TRUE AND EXISTS (SELECT 1 FROM usuario_setor us"
                        + " WHERE us.usuario_id = u.id AND us.setor_id = ?))";
        return "(" + membro + " OR " + substituto(escopo) + ")";
    }

    static String substituto(EscopoDoRodizio escopo) {
        StringBuilder sql = new StringBuilder()
                .append("EXISTS (SELECT 1 FROM substituto_em_ferias s")
                .append(" JOIN usuario m ON m.id = s.usuario_id")
                .append(" JOIN disponibilidade_atendente_ia dm ON dm.atendente_id = m.id")
                .append(" WHERE s.substituto_id = u.id AND s.destino = 'USUARIO'")
                .append(" AND dm.disponivel_para_ia = TRUE AND m.ativo = TRUE AND NOT m.usuario_teste")
                .append(" AND m.papel IN ('ATENDENTE', 'SUBGESTOR')")
                .append(" AND EXISTS (SELECT 1 FROM ferias_usuario f WHERE f.usuario_id = m.id AND ")
                .append(PERIODO_ATIVO)
                .append(")");
        if (escopo.setorId() != null) {
            sql.append(" AND EXISTS (SELECT 1 FROM usuario_setor us WHERE us.usuario_id = m.id AND us.setor_id = ?)");
        }
        if (escopo.aplicaFiltroDoRodizioGeral()) {
            // Mesma regra do rodizio geral (E255), para o membro que esta de ferias: sem setor ou com ao menos um
            // setor ativo que recebe da triagem.
            sql.append(" AND (NOT EXISTS (SELECT 1 FROM usuario_setor us WHERE us.usuario_id = m.id)")
                    .append(" OR EXISTS (SELECT 1 FROM usuario_setor us JOIN setor st ON st.id = us.setor_id")
                    .append(" WHERE us.usuario_id = m.id AND st.recebe_da_triagem = TRUE AND st.ativo = TRUE))");
        }
        return sql.append(")").toString();
    }
}
