-- E250: opcoes da lista de atendentes enviada ao cliente e perfil da IA editavel no CRM.
--
-- Lista: com so_disponiveis = true (padrao, comportamento de hoje) a lista mostrada ao cliente so tem quem esta
-- disponivel. Com false, a Automacao pede tambem os indisponiveis (incluirIndisponiveis) e atendente_indisponivel
-- diz o que fazer quando o cliente escolhe um deles: OBRIGATORIO (so aquele atendente), NAO_OBRIGATORIO (segue
-- para o rodizio) ou ESCOLHA (o cliente decide). Esta so vale com so_disponiveis = false.
--
-- Perfil: vazio = a Automacao continua usando o valor do proprio painel dela. A coluna valor e TEXT NOT NULL sem
-- CHECK de conteudo, entao '' e aceito. ON CONFLICT preserva o que ja foi configurado se a migration for reaplicada.
INSERT INTO configuracao_automacao (chave, valor, tipo, descricao)
VALUES
    ('ia.distribuicao.lista.so_disponiveis', 'true', 'BOOLEAN',
     'A lista de atendentes enviada ao cliente tem só os disponíveis (comportamento atual). Desligada, inclui os indisponíveis.'),
    ('ia.distribuicao.lista.atendente_indisponivel', 'ESCOLHA', 'TEXT',
     'O que fazer quando o cliente escolhe um atendente indisponível: OBRIGATORIO, NAO_OBRIGATORIO ou ESCOLHA. Só vale com a lista completa.'),
    ('ia.perfil.nome', '', 'TEXT',
     'Nome da assistente. Vazio: a Automação usa o do próprio painel.'),
    ('ia.perfil.instrucoes', '', 'TEXT',
     'Instruções gerais da assistente. Vazio: a Automação usa as do próprio painel.'),
    ('ia.perfil.tom', '', 'TEXT',
     'Tom da assistente: Formal, Equilibrado ou Próximo. Vazio: a Automação usa o do próprio painel.'),
    ('ia.perfil.tamanho', '', 'TEXT',
     'Tamanho das respostas: Curtas, Médias ou Detalhadas. Vazio: a Automação usa o do próprio painel.')
ON CONFLICT (chave) DO NOTHING;

-- Ferias passam a valer sempre; a chave deixa de ser lida. A linha fica, como true, para que um rollback da
-- aplicacao continue respeitando as ferias.
UPDATE configuracao_automacao SET valor = 'true' WHERE chave = 'ia.distribuicao.ferias_substituicao';
