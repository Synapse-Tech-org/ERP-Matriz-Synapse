INSERT INTO configuracao_automacao (chave, valor, tipo, descricao)
VALUES
    ('ia.distribuicao.por_setor', 'false', 'BOOLEAN',
     'Permite à automação oferecer setores na triagem e distribuir o atendimento no setor escolhido.'),
    ('ia.distribuicao.fora_expediente', '{"ativa":false}', 'TEXT',
     'Configuração JSON do encaminhamento fora do expediente, consumida pela automação.')
ON CONFLICT (chave) DO NOTHING;
