-- =========================================================
-- V148 (E255): um usuario pode estar em mais de um setor ao mesmo tempo.
--
-- A V103 deixou a regra "um usuario, um setor" so no indice unico ux_usuario_setor_usuario (a chave primaria
-- continua (usuario_id, setor_id), que impede o mesmo setor duas vezes para o mesmo usuario). Relaxar a regra e
-- um DROP INDEX: nenhuma linha e reescrita nem perdida. Quem tem zero ou um setor continua exatamente como esta.
--
-- Compatibilidade com a imagem anterior durante o deploy: ela grava apagando e inserindo um setor so, o que
-- continua valido contra o esquema novo.
-- =========================================================

DROP INDEX IF EXISTS ux_usuario_setor_usuario;

COMMENT ON TABLE usuario_setor IS
    'Usuario em zero, um ou varios setores (E255). A chave primaria (usuario_id, setor_id) impede repeticao.';
