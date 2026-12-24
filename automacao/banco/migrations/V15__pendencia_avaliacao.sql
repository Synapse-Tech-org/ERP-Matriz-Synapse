CREATE TABLE automacao_infra.pendencia_avaliacao (
    atendimento_id uuid PRIMARY KEY,
    estado text NOT NULL CHECK (estado IN ('SUPRIMIDA', 'RESERVADA', 'AGUARDANDO', 'PROCESSANDO', 'ENCERRADA')),
    atendente_id uuid,
    provedor text,
    instancia text,
    telefone text,
    mensagem_original_id text,
    opcoes jsonb,
    iniciado_em timestamptz
);

CREATE INDEX pendencia_avaliacao_contato_idx
    ON automacao_infra.pendencia_avaliacao (provedor, instancia, telefone, iniciado_em DESC)
    WHERE estado = 'AGUARDANDO';
