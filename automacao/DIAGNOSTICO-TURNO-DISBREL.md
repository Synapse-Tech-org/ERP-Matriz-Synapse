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

Nenhum desses eventos guarda prompt, conversa, CPF, telefone ou ID de mensagem
do WhatsApp. Os IDs tecnicos da OpenAI passam por validacao de formato. A
telemetria vai para o registro de execucao existente e nao muda a resposta.

No incidente de 12/12/2026, a triagem recebeu um unico "oi" depois de um reset.
O prompt global salvo ja pedia uma pergunta por vez e o router apenas
classificava. O perfil salvo ainda tinha o nome Marcos, apesar da saudacao
por horario estar desligada. O contexto da triagem declara o expediente e
o executor tambem o acrescenta, mas nenhum dos dois trechos manda repetir
uma saudacao. O ajuste de prompt pode ser testado separadamente: nome vazio e
uma unica pergunta de abertura sobre compra ou suporte, sem um segundo
"Como posso ajudar?" na mesma resposta.
