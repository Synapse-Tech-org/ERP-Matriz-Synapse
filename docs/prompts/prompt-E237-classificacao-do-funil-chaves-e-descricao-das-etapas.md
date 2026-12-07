Prompt E237 — Classificação do funil: duas chaves da Automação e descrição das etapas

> Texto recebido em 06/12/2026, salvo como chegou. Número E237 confirmado como o próximo livre: `docs/prompts/` vai até E231 e
> E232–E236 já aparecem em outros documentos (E236 foi usado na PR #379). Decisão do responsável durante a execução: a descrição
> das etapas fica no card "Classificação do funil" da Automação (não havia tela de gestão de etapas).

Número: confirme o próximo livre em docs/prompts/.
Executor: Codex. Pedido do Dylan (n8n), contrato fechado com ele. O CRM só guarda e expõe os valores; quem usa é o n8n. Nenhuma regra nova roda no CRM.
Produção: Estrutural, Fêmina e Disbrel rodam a mesma imagem. A chave nasce desligada e a descrição nasce vazia: depois do deploy, nada muda em nenhuma instância até alguém ligar.
Proibido: deploy, Dokploy/VPS, segredo em chat ou repositório, mesclar, marcar PR como pronto.

0. Protocolo anti-alucinação (igual ao E229 §0)
Todo nome (tabela, coluna, chave, endpoint, DTO, componente, texto) só entra no código ou no relatório se você achou por git grep/leitura nesta sessão. Cite arquivo:linha.
Rotule: verificado (arquivo:linha), inferido ou não verificado.
CI verde só com número do run. Não edite teste existente para passar.
1. O contrato (fechado com o Dylan, não mudar nomes nem tipos)
Campo	Onde o n8n lê	Tipo e valor inicial
funil.classificacao.habilitada	parametros[].valor em GET /internal/v1/automation-config, identificado pela chave	BOOLEAN, "false"
funil.classificacao.inatividade_minutos	parametros[].valor no mesmo endpoint	INT, "5"; faixa de 1 a 1440 minutos
descricao	em cada objeto de GET /internal/v1/etapas, junto de id, nome, ordem e resultado	texto opcional, até 1.000 caracteres; vazio ou null é aceito
Os dois endpoints /internal/v1 mudam só por acréscimo. Nenhum campo existente muda de nome, tipo ou ordem. Confira o formato atual de cada resposta antes de mexer e mostre no relatório o JSON de antes e de depois.
O valor sai como string em parametros[].valor, igual às outras chaves ("false", "5"). Confirme no código como as chaves existentes já saem e siga o mesmo formato.
2. Parte A — as duas chaves da Automação
Migration (próximo número livre em origin/main na hora do PR; hoje há números em aberto em PRs pendentes, revalide).
INSERT das duas chaves em configuracao_automacao com ON CONFLICT (chave) DO NOTHING, no padrão da V99 (presenca.automatica) e da V71 (ia.distribuicao.sequencial).
Use as colunas que a tabela já tem para tipo, faixa e descrição: tipo, valor_min, valor_max, unidade, descricao. Confirme os nomes no schema.
funil.classificacao.habilitada: BOOLEAN, 'false'.
funil.classificacao.inatividade_minutos: INT (confirme o nome do tipo inteiro que a tabela aceita), '5', mínimo 1, máximo 1440, unidade minutos.
Motivo de precisar da migration: o PUT de configuração só altera chave que já existe (AtualizarConfiguracaoAutomacaoUseCase.java:57).
Validação: a faixa de 1 a 1440 é validada pelo mesmo mecanismo das outras chaves com mínimo e máximo. Valor fora da faixa ou não inteiro é recusado com o erro que o PUT já usa. Teste os dois.
Cache: a configuração da Automação tem cache (AUTOMACAO_CONFIG_CACHE_TTL) e invalidação por evento. Confirme que salvar uma das chaves novas invalida o cache como as outras, para o n8n ver o valor novo sem esperar o TTL.
Tela de Automação: um toggle "Classificação do funil" (desligado por padrão) e um campo numérico "Tempo de inatividade" em minutos, desabilitado enquanto o toggle estiver desligado.
Use os componentes, o padrão de salvar e as permissões que a tela de Automação já usa para as outras chaves. Não crie endpoint novo para a tela.
Textos novos em textos.json. Uma linha de ajuda curta sob o toggle dizendo que a classificação é feita pela Automação (n8n) e que o tempo é a inatividade do cliente antes de classificar. Confirme o texto exato com o que a tela já usa para itens parecidos.
Mostre no relatório em que seção da tela os dois campos ficaram, com captura.
3. Parte B — descrição da etapa ("Quando usar esta etapa")
Antes de tudo, confira se a etapa já tem uma coluna ou campo chamado descricao (tabela das etapas do funil, DTO, frontend). Se já existir com outro uso, pare e reporte: o contrato do Dylan usa esse nome e não pode haver dois significados.
Migration: coluna nova, texto, aceita NULL, com limite de 1.000 caracteres no banco (CHECK ou tipo com limite, no padrão do projeto). Sem preenchimento: todas as etapas existentes ficam NULL.
Cadastro das etapas (tela onde o gestor cria e edita etapas): campo opcional "Quando usar esta etapa", texto de várias linhas, com contador até 1.000. Vazio salva como NULL (ou vazio, conforme o padrão; diga qual). Use o endpoint de edição de etapa que já existe, acrescentando o campo.
Validação no backend: mais de 1.000 caracteres é recusado com o erro padrão do projeto. Remova espaços só nas pontas.
GET /internal/v1/etapas: acrescente descricao em cada objeto. Etapa sem descrição devolve null (confirme com o contrato do Dylan: "vazio ou null é aceito").
Isolamento: a etapa é configuração da instância; confira se a tabela tem RLS e, se tiver, que a migration e a leitura pelo /internal/v1 funcionam no contexto que já usam (lembre o incidente de migration silenciosa com FORCE ROW LEVEL SECURITY).
4. Testes
Integração:
a migration cria as duas chaves com os valores iniciais;
rodar a migration de novo não muda um valor já alterado;
GET /internal/v1/automation-config devolve as duas chaves no formato das outras;
o PUT aceita 1 e 1440 e recusa 0, 1441 e texto;
salvar invalida o cache.
Integração da etapa:
salvar e ler a descrição;
1.000 caracteres passa e 1.001 é recusado;
vazio vira NULL;
GET /internal/v1/etapas traz descricao, inclusive null;
os campos antigos não mudam.
Testes de componente da tela de Automação (toggle, campo desabilitado, salvar) e do cadastro de etapa (campo, contador, limite).
clean verify, typecheck, lint, build. CI do PR com número do run.
5. Entrega
Um PR em rascunho, a partir de origin/main atualizada. Commits separados para Parte A e Parte B.
Atualize o inventário do contrato /internal/v1 em docs/, se existir, com os dois acréscimos.
6. Relatório final
Branch, hash, PR, run do CI e números das migrations.
JSON de antes e depois de GET /internal/v1/automation-config e GET /internal/v1/etapas (com dados de teste).
Onde ficaram os campos nas telas, com capturas.
O que ficou sem prova.
Um texto curto para eu repassar ao Dylan:
os nomes exatos;
os valores iniciais;
como ligar a chave na instância;
a confirmação de que nada muda até alguém ligar.
