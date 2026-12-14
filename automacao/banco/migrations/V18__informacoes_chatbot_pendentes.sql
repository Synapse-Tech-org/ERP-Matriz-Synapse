-- Contexto reservado a uma lista de transferencia ainda sem escolha.
CREATE TABLE automacao_infra.informacoes_chatbot_pendentes (
    atendimento_id uuid PRIMARY KEY,
    opcoes text[] NOT NULL,
    conteudo text NOT NULL,
    expira_em timestamptz NOT NULL
);

CREATE INDEX informacoes_chatbot_pendentes_expiracao
    ON automacao_infra.informacoes_chatbot_pendentes (expira_em);
