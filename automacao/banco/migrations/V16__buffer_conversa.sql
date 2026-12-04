CREATE TABLE automacao_infra.buffer_conversa (
    escopo text PRIMARY KEY,
    itens jsonb NOT NULL CHECK (jsonb_typeof(itens) = 'array'),
    inicio_em timestamptz,
    executar_em timestamptz,
    lote_id uuid,
    ocupado_ate timestamptz
);

CREATE INDEX buffer_conversa_pronto_idx
    ON automacao_infra.buffer_conversa (executar_em)
    WHERE executar_em IS NOT NULL;
