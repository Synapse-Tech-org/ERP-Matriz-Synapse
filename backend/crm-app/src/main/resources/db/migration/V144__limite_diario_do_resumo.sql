-- E250: quantas analises de resumo e preenchimento automatico a instancia pode rodar por dia.
--
-- O CRM so guarda e publica o valor em /internal/v1/automation-config. Quem conta as execucoes e respeita o
-- limite e a automacao. A chave nao segue o prefixo ia.resumo.* porque este e o nome que a automacao le.
-- O valor inicial 0 (sem limite) mantem as instancias como estao ate alguem configurar.
INSERT INTO configuracao_automacao (chave, valor, unidade, tipo, valor_min, valor_max, descricao)
VALUES
    ('resumo.limite_diario', '0', 'execucoes', 'INT', 0, 100000,
     'Máximo de execuções de resumo e preenchimento automático por dia, somando toda a instância. 0 = sem limite. Renova à meia-noite, no horário de Brasília.')
ON CONFLICT (chave) DO NOTHING;
