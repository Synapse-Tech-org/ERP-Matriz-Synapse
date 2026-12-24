-- Mesmo texto anterior, agora editavel e lido do painel, sem sobrescrever configuracao existente.
INSERT INTO automacao_infra.prompt_conversa(chave,valor,atualizado_por)
VALUES ('conversa.ia.prompt.imagem',
  'Descreva de forma objetiva tudo que aparece na imagem. Se houver texto, medidas, nomes ou numeros, transcreva. Responda em portugues brasileiro.',
  'provisionamento')
ON CONFLICT(chave) DO NOTHING;
