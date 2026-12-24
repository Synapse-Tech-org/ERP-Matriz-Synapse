CREATE TABLE automacao_infra.pendencia_escolha_atendente (
    id uuid PRIMARY KEY,
    lead_id uuid NOT NULL,
    provedor text NOT NULL,
    instancia text NOT NULL,
    atendimento_anterior_id uuid NOT NULL,
    opcoes jsonb NOT NULL CHECK (jsonb_typeof(opcoes) = 'object'),
    estado text NOT NULL DEFAULT 'AGUARDANDO'
        CHECK (estado IN ('AGUARDANDO', 'PROCESSANDO', 'CONCLUIDA')),
    atualizado_em timestamptz NOT NULL DEFAULT now(),
    UNIQUE (lead_id, provedor, instancia)
);
