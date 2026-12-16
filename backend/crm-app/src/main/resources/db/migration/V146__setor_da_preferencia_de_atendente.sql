INSERT INTO configuracao_automacao (chave, valor, tipo, descricao)
VALUES ('ia.distribuicao.setor_do_vinculo', '', 'TEXT',
        'Setor em que o atendente vinculado tem prioridade na triagem. Vazio: nenhum setor.')
ON CONFLICT (chave) DO NOTHING;
