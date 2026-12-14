# Conteúdo do agente no CRM

A automação consulta o CRM da própria instância com o cabeçalho `X-Synapse-Token`. Os dois endpoints são de leitura e retornam HTTP 200 com um array em JSON. Itens inativos são omitidos e uma configuração vazia retorna `[]`. Um token ausente ou inválido retorna 401. Configuração persistida inválida retorna 503 com Problem Details.

| Método e rota | Cada item do array |
| --- | --- |
| `GET /internal/v1/faq/ativas` | `{"pergunta":"Qual o horário?","resposta":"Segunda a sexta."}` |
| `GET /internal/v1/mensagens-sistema` | `{"chave":"BOAS_VINDAS","texto":"Olá, {{nome}}!"}` |

O agente seleciona a mensagem pela chave. O CRM devolve o texto como foi salvo, incluindo marcadores, e o agente decide quando renderizar e enviar. Mensagens de fidelização têm seus próprios contratos.

Chaves de sistema aceitas:

- `BOAS_VINDAS`, `FORA_DO_EXPEDIENTE`, `FERIADO`
- `TRANSFERENCIA_PARA_ATENDENTE`, `SEM_ATENDENTES_DISPONIVEIS`, `AVISO_DE_DEMORA`, `APRESENTACAO_DO_ATENDENTE`
- `FINALIZACAO_DO_ATENDIMENTO`, `ENCERRAMENTO_POR_INATIVIDADE`, `PEDIDO_DE_AVALIACAO`, `AGRADECIMENTO_PELA_AVALIACAO`
- `TRANSFERENCIA_INDISPONIVEL`, `TRANSFERENCIA_AGUARDANDO_ATENDENTE`, `TRANSFERENCIA_AGUARDANDO_FORA_EXPEDIENTE`

As três últimas são da automação com fila de espera, que tem texto padrão para quando não há mensagem ativa. Depois que uma delas for gravada, um backend anterior a elas responde 503 em `/internal/v1/mensagens-sistema`: antes de voltar a versão, remova esses itens.

## Configuração

A migration cadastra dois parâmetros vazios. Uma conta com permissão para editar parâmetros da automação pode preenchê-los em Automação → Base de conhecimento e Mensagens do sistema (no layout V1, em Parâmetros avançados) ou via `PUT /api/v1/automacao/config/{chave}` autenticado com JWT. Envie `valor` como string contendo um array JSON.

- `ia.faq` recebe `[{"pergunta":"Qual o horário?","resposta":"Segunda a sexta.","ativo":true}]`.
- `automacao.mensagens_sistema` recebe `[{"chave":"BOAS_VINDAS","texto":"Olá, {{nome}}!","ativo":true}]`.

Todos os campos do item são obrigatórios. Pergunta, resposta e texto devem conter conteúdo. Cada chave de mensagem deve ser única. Com `ativo:false`, o item fica salvo e sai da resposta interna. Uma gravação inválida recebe 422. As alterações passam a valer após salvar, sem redeploy.

## Parâmetros de saudação e distribuição

Os três parâmetros são editáveis em **Automação → Parâmetros avançados** por uma conta
autorizada. A automação lê as chaves em `GET /internal/v1/automation-config` ou lê uma chave
por vez em `GET /internal/v1/automation-config/{chave}`, com `X-Synapse-Token`.

| Chave | Tipo | Valor inicial | Uso na automação |
| --- | --- | --- | --- |
| `ia.saudacao.habilitada` | `BOOLEAN` | `false` | Liga a saudação por horário na primeira resposta da IA. O executor define as faixas horárias. |
| `ia.distribuicao.por_setor` | `BOOLEAN` | `false` | Liga a triagem por setor. O executor oferece setores ativos que recebem da triagem e passa o `setorId` selecionado ao rodízio do CRM. |
| `ia.distribuicao.fila_aguardando_humano` | `BOOLEAN` | `false` | Com `true`, `POST /internal/v1/atendimentos/{id}/aguardar-atendente` guarda na fila quem não pôde ser transferido por ninguém estar online (`202`) e o CRM tenta de novo; com `false` o endpoint responde `409 FUNCIONALIDADE_DESABILITADA`. A automação avisa o cliente só com `primeiraVez=true` (docs/21, seção 11). |
| `ia.distribuicao.fora_expediente` | `TEXT` | `{"ativa":false}` | Guarda a configuração de encaminhamento fora do expediente, com setores, termos de identificação e aviso de indisponibilidade definidos pelo executor. Se o encaminhamento falhar, o executor pode oferecer a lista de atendentes disponíveis. |

O campo `valor` da API é sempre uma string. Compare os booleanos com `"true"` e interprete
o texto de `fora_expediente` como JSON. Salvar os parâmetros configura a instância. A decisão
de oferecer opções, encaminhar ou enviar a saudação pertence ao executor.
