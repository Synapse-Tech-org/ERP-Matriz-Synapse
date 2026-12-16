-- E254: o administrador do sistema coloca todos os usuarios num mesmo status, para testar a distribuicao.
--
-- DESLIGADA por padrao: e ferramenta de homologacao e nenhum cliente deve ganhar o botao sem querer. Liga-se so
-- na instancia de teste:
--   UPDATE feature_flag SET habilitado = TRUE WHERE chave = 'gestao.status_em_massa';
INSERT INTO feature_flag (chave, habilitado, descricao)
VALUES ('gestao.status_em_massa', FALSE,
        'Gestão: o administrador altera o status de todos os usuários de uma vez. Uso em homologação.')
ON CONFLICT (chave) DO NOTHING;

-- O historico de presenca passa a registrar a alteracao em massa e quem a fez. Coluna nula para as demais
-- origens, entao a versao anterior da aplicacao continua gravando como antes.
ALTER TABLE presenca_historico
    ADD COLUMN autor_id UUID REFERENCES usuario(id) ON DELETE SET NULL,
    DROP CONSTRAINT ck_presenca_historico_origem,
    ADD CONSTRAINT ck_presenca_historico_origem CHECK (origem IN ('MANUAL', 'SISTEMA', 'ADM_MASSA'));

CREATE INDEX idx_presenca_historico_autor ON presenca_historico (autor_id) WHERE autor_id IS NOT NULL;

-- O ajuste da gestao ganha o registro de remocao: ate aqui ele so era substituido ou expirava. REMOVIDO nao tem
-- validade, e so ele nao tem.
ALTER TABLE presenca_gestao_historico
    DROP CONSTRAINT presenca_gestao_historico_estado_novo_check,
    ADD CONSTRAINT presenca_gestao_historico_estado_novo_check
        CHECK (estado_novo IN ('ONLINE', 'OFFLINE', 'PAUSA', 'REMOVIDO')),
    ALTER COLUMN valido_ate DROP NOT NULL,
    ADD CONSTRAINT presenca_gestao_historico_remocao_sem_validade
        CHECK ((estado_novo = 'REMOVIDO') = (valido_ate IS NULL));
