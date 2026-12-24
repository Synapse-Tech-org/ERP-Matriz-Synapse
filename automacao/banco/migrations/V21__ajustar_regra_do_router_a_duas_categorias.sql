-- Retira somente o trecho provisionado na V20; conserva o restante da regra editavel.
UPDATE automacao_infra.prompt_conversa
SET valor = NULLIF(btrim(regexp_replace(valor, ' ?Se nenhuma categoria se aplicar, use OUTRO[.]', '', 'g')), '')
WHERE chave = 'conversa.ia.regra.router'
  AND strpos(valor, 'Se nenhuma categoria se aplicar, use OUTRO.') > 0;
