-- E238: fila "aguardando humano" da distribuicao da Automacao.
--
-- Nasce desligada em toda instancia. Com a chave desligada nada le nem grava na tabela: o endpoint, as respostas e
-- as telas continuam como antes. ON CONFLICT preserva uma chave ja ligada se a migration for reaplicada.
INSERT INTO configuracao_automacao (chave, valor, tipo, descricao)
VALUES
    ('ia.distribuicao.fila_aguardando_humano', 'false', 'BOOLEAN',
     'Quando ninguém está online, guarda o atendimento em uma fila e entrega ao primeiro atendente elegível que ficar online.')
ON CONFLICT (chave) DO NOTHING;

-- Sem FK em setor_id e atendente_destino_id de proposito: sao o registro do que foi pedido e de quem recebeu, e nao
-- podem impedir a manutencao de setor ou de usuario. O atendimento tem FK com CASCADE: sem atendimento nao ha fila.
CREATE TABLE fila_aguardando_humano (
    id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    atendimento_id       UUID NOT NULL REFERENCES atendimento(id) ON DELETE CASCADE,
    setor_id             UUID,
    entrou_em            TIMESTAMPTZ NOT NULL DEFAULT now(),
    saiu_em              TIMESTAMPTZ,
    motivo_saida         VARCHAR(30),
    atendente_destino_id UUID,
    CONSTRAINT ck_fila_aguardando_humano_motivo
        CHECK (motivo_saida IN ('DISTRIBUIDO', 'ATENDIMENTO_MUDOU', 'CANCELADO')),
    -- Saiu e motivo andam juntos: item sem saida e item ativo.
    CONSTRAINT ck_fila_aguardando_humano_saida
        CHECK ((saiu_em IS NULL) = (motivo_saida IS NULL))
);

-- Um atendimento so pode estar uma vez ativo na fila; a entrada tambem e serializada pelo lock de distribuicao.
CREATE UNIQUE INDEX uq_fila_aguardando_humano_ativa
    ON fila_aguardando_humano (atendimento_id) WHERE saiu_em IS NULL;

-- Leitura FIFO da rodada: so os ativos, que sao poucos mesmo com o historico acumulado.
CREATE INDEX idx_fila_aguardando_humano_fifo
    ON fila_aguardando_humano (entrou_em, id) WHERE saiu_em IS NULL;

-- A V13 concede tudo por DEFAULT PRIVILEGES. O historico da fila nunca e apagado pela aplicacao.
REVOKE DELETE ON fila_aguardando_humano FROM synapse_app;
GRANT SELECT, INSERT, UPDATE ON fila_aguardando_humano TO synapse_app;

ALTER TABLE fila_aguardando_humano ENABLE ROW LEVEL SECURITY;
ALTER TABLE fila_aguardando_humano FORCE ROW LEVEL SECURITY;

-- Leitura: quem alcanca o atendimento alcanca a posicao dele. A subconsulta passa pela RLS de `atendimento`, entao a
-- regra de visibilidade (RN-CRM-01) continua em um lugar so.
CREATE POLICY rls_fila_aguardando_humano_leitura ON fila_aguardando_humano
    FOR SELECT USING (
        app_e_servico()
        OR EXISTS (SELECT 1 FROM atendimento a WHERE a.id = fila_aguardando_humano.atendimento_id)
    );

-- Escrita: so o contexto de servico (contrato interno do n8n e o job da fila).
CREATE POLICY rls_fila_aguardando_humano_insercao ON fila_aguardando_humano
    FOR INSERT WITH CHECK (app_e_servico());

CREATE POLICY rls_fila_aguardando_humano_atualizacao ON fila_aguardando_humano
    FOR UPDATE USING (app_e_servico()) WITH CHECK (app_e_servico());

-- Mesma negacao estrutural da V111 nas tabelas ligadas a clientes.
CREATE POLICY acesso_clientes ON fila_aguardando_humano AS RESTRICTIVE FOR ALL
    USING ((SELECT app_pode_acessar_clientes()))
    WITH CHECK ((SELECT app_pode_acessar_clientes()));

COMMENT ON TABLE fila_aguardando_humano IS
    'Atendimentos em IA que pediram humano sem ninguem online (E238). Ativo = saiu_em nulo.';
COMMENT ON COLUMN fila_aguardando_humano.setor_id IS
    'Setor pedido pela Automacao; nulo = rodizio sem recorte de setor.';
COMMENT ON COLUMN fila_aguardando_humano.motivo_saida IS
    'DISTRIBUIDO pela rodada; ATENDIMENTO_MUDOU fora dela (finalizado, assumido, transferido); CANCELADO reservado a operacao manual.';
