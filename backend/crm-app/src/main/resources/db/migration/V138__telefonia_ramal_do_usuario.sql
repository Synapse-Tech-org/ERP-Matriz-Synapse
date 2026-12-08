-- =========================================================
-- V138: telefonia, fase 1 (E239). Softphone SIP da linha fixa (FS PBX) dentro do CRM.
--
-- 1. A feature flag `telefonia`, que o frontend ja le desde o E236 (FLAG_TELEFONIA em
--    frontend/src/lib/telefonia/use-telefonia.ts) e que nenhuma migration criava. Nasce DESLIGADA:
--    sem ela, e sem as variaveis TELEFONIA_*, o sistema fica identico ao de antes.
-- 2. O vinculo usuario -> ramal da central. Um usuario tem no maximo um ramal (PK) e um ramal pertence a
--    um usuario so (UNIQUE). `ramal` e copia de leitura do numero exibido; a fonte e a central.
--
-- A credencial SIP NUNCA e gravada aqui (nem em lugar nenhum): o backend a busca na central a cada pedido
-- do proprio usuario. Mesma situacao de `usuario` e `usuario_setor`: tabela de equipe, sem dado comercial
-- de lead, portanto sem RLS.
-- =========================================================

INSERT INTO feature_flag (chave, habilitado, descricao) VALUES
    ('telefonia', FALSE,
     'Telefonia: softphone da linha fixa (FS PBX) no navegador, vinculo de ramal por usuario e telas de ligacoes.')
ON CONFLICT (chave) DO NOTHING;

CREATE TABLE ramal_do_usuario (
    usuario_id     UUID PRIMARY KEY REFERENCES usuario(id) ON DELETE CASCADE,
    extension_uuid UUID NOT NULL,
    ramal          VARCHAR(32) NOT NULL,
    atualizado_em  TIMESTAMPTZ NOT NULL DEFAULT now(),
    atualizado_por UUID REFERENCES usuario(id) ON DELETE SET NULL,
    CONSTRAINT ux_ramal_do_usuario_extension UNIQUE (extension_uuid),
    CONSTRAINT ck_ramal_do_usuario_ramal CHECK (btrim(ramal) <> '')
);

COMMENT ON COLUMN ramal_do_usuario.extension_uuid IS
    'extension_uuid do ramal na FS PBX (domain_uuid vem de TELEFONIA_FSPBX_DOMAIN_UUID).';
COMMENT ON COLUMN ramal_do_usuario.ramal IS
    'Numero do ramal copiado da central no momento do vinculo; so exibicao.';

GRANT SELECT, INSERT, UPDATE, DELETE ON ramal_do_usuario TO synapse_app;

-- A view da V107 identifica as duas FKs para usuario. Como na V128, a tabela nova recebe o guard explicitamente:
-- conta de teste e somente leitura, nao ganha ramal nem vincula ramal de ninguem.
CREATE TRIGGER impedir_vinculo_conta_teste
    BEFORE INSERT OR UPDATE OF usuario_id, atualizado_por ON ramal_do_usuario
    FOR EACH ROW EXECUTE FUNCTION app_impedir_vinculo_conta_teste('usuario_id', 'atualizado_por');
