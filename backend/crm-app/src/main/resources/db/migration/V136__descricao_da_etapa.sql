-- E237 (Parte B): "Quando usar esta etapa". Texto opcional que a Automacao (n8n) le em
-- GET /internal/v1/etapas para classificar o lead. O CRM so guarda e expoe.
--
-- Sem preenchimento: todas as etapas existentes ficam NULL, e nada muda na instancia ate a
-- gestao escrever uma descricao. etapa_atendimento nao tem RLS (configuracao da instancia,
-- lida por todos os papeis), entao nao ha FORCE ROW LEVEL SECURITY para silenciar o ALTER.
--
-- ADD COLUMN nullable sem DEFAULT so altera o catalogo. O CHECK varre a tabela, que tem
-- poucas linhas (as etapas do funil).
--
-- NULL e o unico "vazio": a aplicacao remove espacos das pontas e grava NULL quando sobra
-- nada. O CHECK repete a regra para um UPDATE direto: nem texto so de espacos, nem mais de
-- 1000 caracteres.
ALTER TABLE etapa_atendimento
    ADD COLUMN descricao TEXT,
    ADD CONSTRAINT ck_etapa_atendimento_descricao
        CHECK (descricao IS NULL OR (char_length(descricao) <= 1000 AND btrim(descricao) <> ''));

COMMENT ON COLUMN etapa_atendimento.descricao IS
    'Quando usar esta etapa: orienta a Automacao a classificar o lead. Opcional, ate 1000 caracteres.';
