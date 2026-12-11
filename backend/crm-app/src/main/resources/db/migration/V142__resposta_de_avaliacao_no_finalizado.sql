-- E245: o toque do cliente no botao do convite de avaliacao fica no atendimento finalizado, sem abrir outro.
--
-- Nasce desligada em toda instancia: com a chave desligada o registro da mensagem recebida segue como antes.
-- Ligar so depois que a Automacao registrar o convite com origemTipo=AVALIACAO e as opcoes dos botoes (docs/21 §13).
-- ON CONFLICT preserva uma chave ja ligada se a migration for reaplicada.
INSERT INTO configuracao_automacao (chave, valor, tipo, descricao)
VALUES
    ('atendimento.resposta_avaliacao_no_finalizado', 'false', 'BOOLEAN',
     'A resposta do cliente ao convite de avaliação fica no atendimento finalizado, sem abrir um atendimento novo.')
ON CONFLICT (chave) DO NOTHING;
