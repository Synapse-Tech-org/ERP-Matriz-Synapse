# Diagnostico de resposta repetida da Disbrel

Na Disbrel, as novas execucoes de Conversa IA mostram **Diagnostico do turno**
no detalhe do painel e o campo `diagnosticoTurno` em
`GET /painel/diagnostico/v1/execucoes/{id}`, pelo token de diagnostico ja usado
para consultar execucoes. Nao precisa de migration ou de uma env nova.
Execucoes antigas nao sao preenchidas retroativamente.

| Fase | Como interpretar |
| --- | --- |
| LOTE | Quantos itens sairam juntos do Redis. IDs repetidos e textos iguais normalizados sao medidos separadamente; textos iguais com IDs diferentes podem ser legitimos. |
| FILA / REEXECUCAO_BLOQUEADA | Contagem e limite de retries do job. Uma nova passagem pelo mesmo ID encontra o registro existente e nao chama o modelo de novo. |
| CRM_BUSCA_RETRY | Uma nova leitura do vinculo da mensagem vai ocorrer apos um 404 do CRM. Acontece antes de chamar a IA. |
| MEMORIA_LIDA / MODELO_PEDIDO | Total lido no Postgres e, por chamada, quantas falas do cliente e da IA foram realmente usadas. O router nao recebe memoria. |
| MODELO_HTTP | Chamadas ao fetch do cliente, status, duracao e ID de requisicao quando fornecido. `partesJson` conta fragmentos de transporte de **um JSON**, nao respostas nem tentativas. |
| MODELO_RETORNO | ID da conclusao quando fornecido, alternativas, uso de ferramenta e sinais de repeticao dentro do primeiro texto retornado. A comparacao de inicios e heuristica. |
| ENVIO / ENVIO_HTTP | Tentativa logica, se o texto era identico ao retorno do modelo e quantas chamadas HTTP de texto foram feitas ao provedor. |
| MEMORIA_GRAVADA | O par entrada/resposta foi escrito depois do envio aceito e do registro no CRM. |

Se `MODELO_RETORNO` apontar repeticao, `ENVIO.igualAoModelo` for 1 e
`ENVIO_HTTP.tentativas` for 1, o texto repetido ja veio do modelo e foi enviado
em um unico POST. Se a repeticao aparecer so em envios separados, compare
as execucoes e o lote antes de atribuir isso ao modelo. O cliente HTTP nao
repete POST em erro ou redirecionamento; o diagnostico nao observa retries
internos de provedores.

No detalhe de uma execucao, em **Diagnostico do turno > Requisicao ao
modelo > Body enviado a OpenAI (mascarado)**, administradores veem uma
copia da requisicao montada para OpenAI, incluindo o system renderizado,
o FAQ/contexto enviado, a ordem das mensagens e as ferramentas. Falas
do cliente e do assistente, midia e dados sensiveis sao omitidos ou
mascarados antes de gravar em `automacao_infra.followup_rodada.resultados`.
Headers e credenciais de integracao nao fazem parte do registro. As
APIs com token de diagnostico ou configuracao nao retornam o body.
O registro de body usa o diagnostico de turno da Disbrel, so vale para
chamadas JSON novas (nao para audio multipart) e nao e retroativo.

No incidente de 12/12/2026, a triagem recebeu um unico "oi" depois de um reset.
O prompt global salvo ja pedia uma pergunta por vez e o router apenas
classificava. O perfil salvo ainda tinha o nome Marcos, apesar da saudacao
por horario estar desligada. O contexto da triagem declara o expediente e
o executor tambem o acrescenta, mas nenhum dos dois trechos manda repetir
uma saudacao.

Na Disbrel, o agente de triagem e o institucional agora recebem o bloco de
contexto renderizado do CRM no mesmo `system` das instrucoes. A mensagem
atual continua sendo um unico `user`, depois do historico real, sem
alterar o router. `pedido.contextoCrmEm` indica onde entrou o bloco;
`pedido.instrucoes` continua omitindo seu conteudo dinamico. Outros filhos
mantem o formato anterior. A mudanca de formato nao confirma, sozinha, o
fim da repeticao nos retornos do modelo.

## Configuracao, fila e audio

- As instrucoes comerciais da Disbrel sao editadas em **Prompts da IA**:
  abertura, compra ou suporte, coleta de dados e momento de transferir.
  A aba **Regras do prompt** separa as instrucoes condicionais em oito
  grupos e mostra quando cada texto entra. A V20 grava os textos antigos
  na tabela `automacao_infra.prompt_conversa` sem substituir valores.
  Salvar vazio omite aquela instrucao, sem renascer o padrao. So
  administradores podem editar e as alteracoes valem na proxima chamada.
- `ESTADO_ATENDIMENTO` e `SAUDACAO_INICIAL` continuam sendo dados. A regra
  de saudacao aceita `{{saudacao_inicial}}`. O placeholder legado
  `{{instrucao_operacional_transferencia}}` continua vazio: os textos
  aplicaveis sao anexados uma unica vez pela aba de regras. A escolha dos
  textos nao altera as validacoes de transferencia nem o encaminhamento
  configurado no CRM.
- O router usa o texto de **Roteamento** e a regra complementar da aba
  de regras; o schema da API aceita apenas `DUVIDA_INSTITUCIONAL` e
  `TRIAGEM_OU_TRANSFERENCIA`. A triagem tem acesso a transferencia;
  o institucional nao recebe essa ferramenta. A V21 retira da regra
  complementar a instrucao antiga provisionada pela V20. O campo
  **Descricao de imagem**, populado pela V19, agora aparece na aba de
  regras com a mesma chave. Vazio, envia so a imagem e nao injeta texto.
- Fila: somente 409 `SEM_ATENDENTE_ONLINE` do rodizio, quando a fila esta
  habilitada no CRM, aciona `aguardar-atendente` com o mesmo setor. O aviso
  sai uma vez conforme o contrato e nao confirma transferencia enquanto o
  atendimento estiver aguardando. Substituto de ferias so e aceito quando
  confirmado pelo CRM. Com o vinculo ligado, o CRM pode priorizar um vinculado
  elegivel de outro setor. O setor enviado limita o rodizio quando nao ha
  vinculado elegivel; a Automacao nao bloqueia a combinacao.
- Midia Z-API na Disbrel nao exige `AUTOMACAO_CONVERSA_MIDIA_HOSTS_ZAPI`.
  O download usa HTTPS, confirma IPs publicos e conecta no IP validado,
  sem seguir redirecionamentos, sem passar tokens do canal e com limites
  de tempo e tamanho. O mesmo comportamento antigo fica nos outros filhos.

## Triagem via Responses

Na Disbrel, somente OPENAI_TRIAGEM usa POST /v1/responses, com store:false
e historico explicito em input. Com ferramentas, tool_choice:auto e
parallel_tool_calls:false. O painel mascara as falas e preserva o ID resp_.
Router e institucional continuam em Chat Completions. Nao ha segunda
tentativa em outro endpoint. O teste isolado nao garante o fim da repeticao.

## Card interno depois da transferencia

No painel da Disbrel, em **Prompts da IA**, o toggle **Enviar resumo na
transferencia** nasce desligado e vale sem deploy. A configuracao e
`conversa.transferencia.resumo.habilitado` e so o administrador pode
altera-la. Desligado, a ferramenta nao pede os campos do resumo e a
Automacao nao chama o endpoint do card, inclusive em uma lista ja enviada.

Na Disbrel, as duas ferramentas de transferencia podem devolver
`informacoes.solicitacao` e `informacoes.cpfInformado`. O prompt editavel
continua decidindo quais perguntas fazer e quando transferir. O TypeScript
so inclui o CPF se ele apareceu em uma fala do cliente; nao altera o
cadastro do lead nem envia o card ao WhatsApp.

A confirmacao do CRM (`EM_ATENDIMENTO`) libera o POST para
`/internal/v1/atendimentos/{id}/informacoes-do-chatbot` no mesmo
atendimento, com a chave da transferencia mais `:informacoes`. A
confirmacao ao cliente nao depende do card. Um timeout de rede ou 5xx
permite uma nova tentativa, com a mesma chave e corpo. O painel registra
apenas resultado, status HTTP e tentativas.

Se a triagem mostrar um menu, os dados ficam no Postgres tecnico com
validade de 30 minutos e limpeza periodica. So valem para uma opcao
daquele menu no mesmo atendimento. O clique so consome os dados depois da atribuicao confirmada;
`#reset` e `#sair` limpam a pendencia. Uma resposta `202 AGUARDANDO` nao
gera card. A atribuicao posterior da fila, sem callback para a Automacao,
nao faz parte desta entrega.

O CRM precisa disponibilizar a flag `informacoes_chatbot_historico` na
instancia, conforme o
[contrato do CRM](../docs/69-informacoes-do-chatbot-no-historico.md).
Com a flag desligada, o CRM devolve `409 FUNCIONALIDADE_DESABILITADA`;
a transferencia segue sem card e sem retry.
