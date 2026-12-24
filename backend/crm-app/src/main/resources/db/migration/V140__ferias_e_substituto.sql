-- E242: ferias agendaveis e substituto na distribuicao da Automacao.
--
-- Nasce desligada e vazia em toda instancia. Com a chave desligada o rodizio ignora as duas tabelas e executa as
-- mesmas consultas de antes. ON CONFLICT preserva uma chave ja ligada se a migration for reaplicada.
INSERT INTO configuracao_automacao (chave, valor, tipo, descricao)
VALUES
    ('ia.distribuicao.ferias_substituicao', 'false', 'BOOLEAN',
     'Quem está de férias sai do rodízio e quem foi indicado para substituir entra no lugar durante o período.')
ON CONFLICT (chave) DO NOTHING;

-- Garante no banco que um usuario nao tem dois periodos ativos sobrepostos. btree_gist e extensao confiavel do
-- PostgreSQL (13+), como o pg_trgm ja usado aqui.
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- Intervalo [inicio, fim): fim exclusivo. A tela trabalha com dias inteiros inclusivos no fuso da instancia.
CREATE TABLE ferias_usuario (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    usuario_id    UUID NOT NULL REFERENCES usuario(id),
    inicio        TIMESTAMPTZ NOT NULL,
    fim           TIMESTAMPTZ NOT NULL,
    criado_por    UUID NOT NULL REFERENCES usuario(id),
    criado_em     TIMESTAMPTZ NOT NULL DEFAULT now(),
    cancelado_em  TIMESTAMPTZ,
    cancelado_por UUID REFERENCES usuario(id),
    CONSTRAINT ck_ferias_usuario_periodo CHECK (fim > inicio),
    CONSTRAINT ck_ferias_usuario_cancelamento CHECK ((cancelado_em IS NULL) = (cancelado_por IS NULL)),
    CONSTRAINT ex_ferias_usuario_sem_sobreposicao
        EXCLUDE USING gist (usuario_id WITH =, tstzrange(inicio, fim) WITH &&) WHERE (cancelado_em IS NULL)
);

CREATE INDEX idx_ferias_usuario_ativas ON ferias_usuario (usuario_id, fim) WHERE cancelado_em IS NULL;

-- Quem assume enquanto o usuario esta de ferias. Sem linha = entregar normalmente a ele.
CREATE TABLE substituto_em_ferias (
    usuario_id     UUID PRIMARY KEY REFERENCES usuario(id),
    destino        TEXT NOT NULL CHECK (destino IN ('RODIZIO', 'USUARIO')),
    substituto_id  UUID REFERENCES usuario(id),
    atualizado_por UUID NOT NULL REFERENCES usuario(id),
    atualizado_em  TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_substituto_em_ferias_destino CHECK ((destino = 'USUARIO') = (substituto_id IS NOT NULL)),
    CONSTRAINT ck_substituto_em_ferias_outro CHECK (substituto_id IS DISTINCT FROM usuario_id)
);

CREATE INDEX idx_substituto_em_ferias_substituto ON substituto_em_ferias (substituto_id)
    WHERE substituto_id IS NOT NULL;

-- Auditoria da configuracao, inclusive a remocao (destino NENHUM), que apaga a linha atual.
CREATE TABLE substituto_em_ferias_historico (
    id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    usuario_id    UUID NOT NULL REFERENCES usuario(id),
    destino       TEXT NOT NULL CHECK (destino IN ('RODIZIO', 'USUARIO', 'NENHUM')),
    substituto_id UUID REFERENCES usuario(id),
    autor_id      UUID NOT NULL REFERENCES usuario(id),
    registrado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_substituto_em_ferias_historico_usuario
    ON substituto_em_ferias_historico (usuario_id, registrado_em DESC);

-- A V13 concede tudo por DEFAULT PRIVILEGES. Periodos e historico nunca sao apagados pela aplicacao.
REVOKE DELETE ON ferias_usuario, substituto_em_ferias_historico FROM synapse_app;
REVOKE UPDATE ON substituto_em_ferias_historico FROM synapse_app;

-- Sem RLS, como as demais tabelas de equipe. Novas tabelas operacionais precisam do guard de conta de teste (V107).
CREATE TRIGGER impedir_vinculo_conta_teste
    BEFORE INSERT OR UPDATE OF usuario_id, criado_por, cancelado_por ON ferias_usuario
    FOR EACH ROW EXECUTE FUNCTION app_impedir_vinculo_conta_teste('usuario_id', 'criado_por', 'cancelado_por');

CREATE TRIGGER impedir_vinculo_conta_teste
    BEFORE INSERT OR UPDATE OF usuario_id, substituto_id, atualizado_por ON substituto_em_ferias
    FOR EACH ROW EXECUTE FUNCTION app_impedir_vinculo_conta_teste('usuario_id', 'substituto_id', 'atualizado_por');

CREATE TRIGGER impedir_vinculo_conta_teste
    BEFORE INSERT OR UPDATE OF usuario_id, substituto_id, autor_id ON substituto_em_ferias_historico
    FOR EACH ROW EXECUTE FUNCTION app_impedir_vinculo_conta_teste('usuario_id', 'substituto_id', 'autor_id');
