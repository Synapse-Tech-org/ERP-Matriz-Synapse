-- A chave usa a ultima entrada do lead, nao cada resposta da IA.
-- Os controles legados do n8n continuam intactos e nao sao compartilhados no corte.
CREATE TABLE automacao_infra.funil_ciclo (
    lead_id uuid NOT NULL,
    entrada_id uuid NOT NULL,
    estado text NOT NULL CHECK (estado IN ('ANALISANDO','DECIDIDO','TERMINADO')),
    etapa_destino_id uuid,
    contexto_hash text,
    tentativas_crm integer NOT NULL DEFAULT 0,
    resultado text,
    atualizado_em timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (lead_id, entrada_id),
    CHECK (estado <> 'DECIDIDO' OR (etapa_destino_id IS NOT NULL AND contexto_hash IS NOT NULL))
);
