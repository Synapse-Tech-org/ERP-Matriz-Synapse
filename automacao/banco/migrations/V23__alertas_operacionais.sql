CREATE TABLE automacao_infra.ev99_incidente (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    janela timestamptz NOT NULL,
    fluxo text NOT NULL,
    causa text NOT NULL,
    primeira_em timestamptz NOT NULL,
    ultima_em timestamptz NOT NULL,
    ocorrencias integer NOT NULL,
    execucao_id uuid NOT NULL,
    notificacao text NOT NULL,
    tentativas integer NOT NULL DEFAULT 0,
    notificar_apos timestamptz NOT NULL DEFAULT now(),
    reserva_em timestamptz,
    UNIQUE (janela, fluxo, causa)
);

CREATE INDEX ev99_pendentes_idx ON automacao_infra.ev99_incidente(notificar_apos)
    WHERE notificacao='PENDENTE';
CREATE INDEX ev99_falhas_origem_idx ON automacao_infra.followup_rodada(finalizado_em)
    WHERE status IN ('error','crashed');
