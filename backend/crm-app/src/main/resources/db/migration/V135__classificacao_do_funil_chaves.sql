-- E237 (Parte A): chaves da classificacao do funil, lidas pela Automacao (n8n) em
-- GET /internal/v1/automation-config. O CRM so guarda e expoe; quem classifica e o n8n.
-- DESLIGADA por padrao: com 'false' nada muda na instancia. Ligar nao pede deploy:
--   UPDATE configuracao_automacao SET valor = 'true' WHERE chave = 'funil.classificacao.habilitada';
-- A faixa 1..1440 e validada pelo mesmo CRUD das outras chaves INT (ConfiguracaoAutomacao#comNovoValor).
-- ON CONFLICT DO NOTHING: rodar de novo nao sobrescreve valor ja alterado pela gestao.
INSERT INTO configuracao_automacao
    (chave, valor, unidade, tipo, valor_min, valor_max, descricao)
VALUES
    ('funil.classificacao.habilitada', 'false', NULL, 'BOOLEAN', NULL, NULL,
     'Classificação do funil pela Automação: true deixa a automação classificar o lead na etapa do funil; false desliga.'),
    ('funil.classificacao.inatividade_minutos', '5', 'minutos', 'INT', 1, 1440,
     'Minutos de inatividade do cliente antes de a Automação classificar o lead no funil.')
ON CONFLICT (chave) DO NOTHING;
