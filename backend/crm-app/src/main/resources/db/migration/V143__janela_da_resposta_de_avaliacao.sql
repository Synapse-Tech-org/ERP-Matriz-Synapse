-- E245: o prazo em que o toque no botao do convite conta como resposta de avaliacao deixa de ser fixo.
--
-- 180 minutos e o prazo que as automacoes ja usam para a avaliacao pendente. Mudar aqui sem mudar la faz a
-- resposta seguir para a conversa em um dos lados. O maximo de 1440 (24 horas) cobre segurar um toque tardio.
INSERT INTO configuracao_automacao (chave, valor, unidade, tipo, valor_min, valor_max, descricao)
VALUES
    ('atendimento.resposta_avaliacao_janela_minutos', '180', 'minutos', 'INT', 1, 1440,
     'Minutos, a partir do envio do convite, em que o toque no botão ainda conta como avaliação. Use o mesmo prazo da automação.')
ON CONFLICT (chave) DO NOTHING;
