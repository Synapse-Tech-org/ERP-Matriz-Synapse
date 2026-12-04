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

## Configuração

A migration cadastra dois parâmetros vazios. Uma conta com permissão para editar parâmetros da automação pode preenchê-los em Automação → Geral → Parâmetros avançados ou via `PUT /api/v1/automacao/config/{chave}` autenticado com JWT. Envie `valor` como string contendo um array JSON.

- `ia.faq` recebe `[{"pergunta":"Qual o horário?","resposta":"Segunda a sexta.","ativo":true}]`.
- `automacao.mensagens_sistema` recebe `[{"chave":"BOAS_VINDAS","texto":"Olá, {{nome}}!","ativo":true}]`.

Todos os campos do item são obrigatórios. Pergunta, resposta e texto devem conter conteúdo. Cada chave de mensagem deve ser única. Com `ativo:false`, o item fica salvo e sai da resposta interna. Uma gravação inválida recebe 422. As alterações passam a valer após salvar, sem redeploy.

## Habilitação da saudação

A chave `ia.saudacao.habilitada` é do tipo `BOOLEAN` e nasce com valor `false`.
A gestão pode alterá-la em **Automação → Parâmetros avançados**. A Disbrel pode ativá-la
na própria instância. A automação consulta `GET /internal/v1/automation-config/ia.saudacao.habilitada`
com `X-Synapse-Token` e usa a string `valor` (`"true"` ou `"false"`) para decidir se envia a saudação.
A configuração não dispara o envio por conta própria.
