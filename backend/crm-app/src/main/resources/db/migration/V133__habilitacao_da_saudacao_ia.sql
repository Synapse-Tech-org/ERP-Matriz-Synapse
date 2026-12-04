INSERT INTO configuracao_automacao (chave, valor, tipo, descricao)
VALUES ('ia.saudacao.habilitada', 'false', 'BOOLEAN',
        'Habilita a saudação da IA no fluxo da automação.')
ON CONFLICT (chave) DO NOTHING;
