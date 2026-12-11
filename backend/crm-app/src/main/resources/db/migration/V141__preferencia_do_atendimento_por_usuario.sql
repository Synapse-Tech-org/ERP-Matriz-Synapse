-- =========================================================
-- V141 (E244): marcas pessoais do card de atendimento — nao lida, fixado no topo e silenciado.
--
-- Como a atendimento_leitura (V41), a marca e do usuario, nao do atendimento: o que um atendente marca nao muda a
-- lista dos outros. A chave e o atendimento (o ciclo), entao um atendimento novo do mesmo lead nasce sem marca.
-- Ausencia de linha = nada marcado.
--
-- Ordem de merge: depois do #388 (V139) e do #390 (V140), para o Flyway nao receber versao fora de ordem.
-- =========================================================
CREATE TABLE atendimento_preferencia_usuario (
    atendimento_id    UUID NOT NULL REFERENCES atendimento(id) ON DELETE CASCADE,
    usuario_id        UUID NOT NULL REFERENCES usuario(id) ON DELETE CASCADE,
    marcada_nao_lida  BOOLEAN NOT NULL DEFAULT FALSE,
    fixado_em         TIMESTAMPTZ,
    silenciado        BOOLEAN NOT NULL DEFAULT FALSE,
    atualizado_em     TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (atendimento_id, usuario_id)
);

COMMENT ON TABLE atendimento_preferencia_usuario IS
    'Marcas pessoais do card (E244). Por usuario e por atendimento; ausencia de linha = nada marcado.';
COMMENT ON COLUMN atendimento_preferencia_usuario.marcada_nao_lida IS
    'Ponto de nao lida sem numero. Nao altera atendimento_leitura; o POST /leitura limpa.';
COMMENT ON COLUMN atendimento_preferencia_usuario.fixado_em IS
    'Nulo = nao fixado. Os fixados aparecem antes dos demais, do mais recente para o mais antigo.';
COMMENT ON COLUMN atendimento_preferencia_usuario.silenciado IS
    'Ate reativar: sem som e sem aviso de mensagem do cliente para este usuario. O contador continua.';

-- A listagem le pela PK (atendimento_id, usuario_id). Os fixados e o limite partem do usuario: indice parcial, so
-- com as poucas linhas fixadas. O indice de usuario_id tambem cobre a FK no ON DELETE CASCADE de usuario.
CREATE INDEX idx_atendimento_preferencia_fixados
    ON atendimento_preferencia_usuario (usuario_id, fixado_em DESC) WHERE fixado_em IS NOT NULL;
CREATE INDEX idx_atendimento_preferencia_silenciados
    ON atendimento_preferencia_usuario (usuario_id) WHERE silenciado;
CREATE INDEX idx_atendimento_preferencia_usuario
    ON atendimento_preferencia_usuario (usuario_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON atendimento_preferencia_usuario TO synapse_app;

-- Padrao da atendimento_leitura: cada usuario so le e grava as proprias linhas. A escrita exige, alem disso, que o
-- atendimento seja alcancavel: o EXISTS passa pela RLS de atendimento do proprio usuario. A leitura nao repete o
-- EXISTS porque toda consulta que mostra a marca ja parte de um atendimento visivel (e assim o card nao paga uma
-- segunda avaliacao da RLS de atendimento por linha).
ALTER TABLE atendimento_preferencia_usuario ENABLE ROW LEVEL SECURITY;
ALTER TABLE atendimento_preferencia_usuario FORCE ROW LEVEL SECURITY;
CREATE POLICY rls_atendimento_preferencia_usuario ON atendimento_preferencia_usuario
    FOR ALL
    USING ((SELECT app_e_servico()) OR usuario_id = (SELECT app_usuario_id()))
    WITH CHECK ((SELECT app_e_servico()) OR (
        usuario_id = (SELECT app_usuario_id())
        AND EXISTS (SELECT 1 FROM atendimento alcancado WHERE alcancado.id = atendimento_id)));

-- Mesma negacao estrutural da V111 para dados de clientes.
CREATE POLICY acesso_clientes ON atendimento_preferencia_usuario AS RESTRICTIVE FOR ALL
    USING ((SELECT app_pode_acessar_clientes()))
    WITH CHECK ((SELECT app_pode_acessar_clientes()));

-- A view da V107 identifica a FK para usuario. Como na V128 e na V138, a tabela nova recebe o guard explicitamente:
-- conta de teste e somente leitura e nao grava marca pessoal (o filtro HTTP ja recusa antes com 403).
CREATE TRIGGER impedir_vinculo_conta_teste
    BEFORE INSERT OR UPDATE OF usuario_id ON atendimento_preferencia_usuario
    FOR EACH ROW EXECUTE FUNCTION app_impedir_vinculo_conta_teste('usuario_id');
