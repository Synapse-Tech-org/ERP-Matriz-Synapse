INSERT INTO configuracao_automacao (chave, valor, tipo, descricao)
VALUES
    ('ia.faq', '[]', 'TEXT', 'FAQ da automação. Array JSON de objetos com pergunta, resposta e ativo.'),
    ('automacao.mensagens_sistema', '[]', 'TEXT', 'Mensagens de sistema. Array JSON de objetos com chave, texto e ativo.')
ON CONFLICT (chave) DO NOTHING;
