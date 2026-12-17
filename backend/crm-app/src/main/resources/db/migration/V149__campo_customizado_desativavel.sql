-- ---------------------------------------------------------------------------
-- E253: a gestao de campos da ficha desativa em vez de apagar.
--
-- O valor que o cliente ja tem continua em lead.dados_customizados; o campo
-- desativado so deixa de aparecer na ficha, na exportacao e no filtro. Todo
-- campo que ja existe continua ativo.
-- ---------------------------------------------------------------------------
ALTER TABLE campo_customizado ADD COLUMN ativo BOOLEAN NOT NULL DEFAULT TRUE;

COMMENT ON COLUMN campo_customizado.ativo IS
    'FALSE esconde o campo sem apagar o valor gravado nos leads.';
