# Memória do agente e resumo do EV-05

## 1. Explicação simples

O WhatsApp mostra a conversa inteira com aquele número. O CRM, por outro lado, divide essa conversa em **atendimentos**. Uma pessoa pode ter vários atendimentos no CRM, mesmo que, no WhatsApp, pareça tudo uma conversa só.

São três coisas diferentes:

| O que é | Para que serve |
| --- | --- |
| **Histórico do CRM** | Guarda as mensagens do atendimento: cliente, IA, atendente e outras mensagens registradas. |
| **Memória da IA** | É o bloco de notas da IA para aquele cliente, guardado no PostgreSQL. Acompanha o cliente mesmo se o CRM encerrar o atendimento. Guardamos a fala do cliente e a resposta registrada, inclusive quando o turno sai por uma ferramenta da IA. |
| **Buffer** | Espera alguns segundos para juntar mensagens que o cliente mandou em sequência. É temporário e não guarda a conversa entre turnos. |

O `#reset` limpa o bloco de notas do cliente e cancela o lote do atendimento atual que estiver esperando. **Não apaga as mensagens do WhatsApp ou do CRM.** Encerrar o atendimento por inatividade não limpa mais a memória que o próximo atendimento vai consultar.

O botão **Gerar resumo** agora usa o mesmo bloco de notas da IA, mesmo quando o atendimento humano acabou de abrir. Se a memória estiver vazia, o fluxo não chama a IA nem consome o teto tentando resumir um “oi” solto do CRM.

### O que aconteceu na Disbrel antes da mudança

Conferência em leitura no CRM e na Automação, no horário de Brasília:

| Atendimento | Registro encontrado |
| --- | --- |
| **Anterior, da madrugada** | Aberto às 01h26 e encerrado às 03h14. Ficaram nele 23 mensagens no total, 11 delas a partir de 01h36. A memória da IA tinha 2 entradas: uma fala do cliente e uma resposta da IA. |
| **Novo, das 13h46** | Aberto às 13h46m27s. Tinha uma única mensagem às 13h46m34s, registrada como **atendente**, e nenhuma entrada na memória da IA. Foi esse atendimento que o resumo consultou. |

Então o print está certo: **havia várias mensagens desde o reset**. O que eu precisava ter dito é que **uma só estava no atendimento que o resumo recebeu**. A IA de resumo foi chamada, mas devolveu o campo de resumo vazio (`FALHA_RESUMO_VAZIO`). Não há registro da saída bruta que permita afirmar por que ela não produziu texto. A conversa da madrugada não foi passada para essa análise.

## 2. Explicação técnica

### Entrada, buffer e sessão

1. O webhook resolve o vínculo da mensagem no CRM por ID externo e obtém o `atendimentoId`. O fluxo de resposta da IA exige um atendimento ativo em `EM_IA`; comandos e cliques têm tratamentos próprios.
2. Entradas comuns são agrupadas no Redis por instância, provedor e atendimento. A janela padrão é 10 segundos de silêncio, com espera máxima de 45 segundos desde a primeira entrada do lote. A retirada do lote é atômica. O texto agrupado entra como a mensagem atual; áudio, imagem ou documento passam pelo tratamento de mídia antes de compor o lote.
3. A memória persistente usa o **PostgreSQL da Automação**, na tabela `public.n8n_chat_histories`. O nome veio da estrutura reutilizada; não é o banco de produção do n8n. A chave nova é `lead:<leadId>`, no banco isolado da instância. No Redis, a fila temporária e seu índice expiram em uma hora sem novas entradas; a reserva de um lote expira em dez minutos. O lote é removido normalmente ao ser processado ou cancelado.

### Leitura, roteamento e escrita

- O turno lê até 100 entradas, devolvidas em ordem cronológica. O executor envia ao modelo as últimas `ia.contexto.mensagens` entradas (padrão 20; configuração aceita de 5 a 100). O limite conta falas, não pares. A entrada atual vem separada e não é descontada desse limite.
- O **router** recebe a entrada atual e suas instruções, sem o histórico. Ele retorna uma categoria. Só **um** agente de resposta roda depois: triagem ou institucional. Ambos leem a mesma memória do lead; não há uma cópia para cada agente.
- Na Disbrel, o agente de resposta recebe as instruções do painel e os dados do CRM, como FAQ e opções de destino, no contexto de sistema. O histórico vai como uma sequência de mensagens com papéis `user` e `assistant`; a fala atual vai no final como `user`. O router não entra nesse histórico. Na configuração atual da Disbrel, triagem usa Responses com `store: false`, e router e institucional usam Chat Completions. A memória é reconstruída pela aplicação em cada chamada, sem encadear IDs de resposta do provedor.
- Depois de uma resposta de texto enviada e registrada no CRM, `registrarTurno` escreve o par `human` / `ai` em um único `INSERT`. Quando a ferramenta termina em menu, aviso ou transferência, o turno também é gravado. Se não houve resposta registrada, entra só a fala do cliente. Mensagens humanas do CRM, cliques e respostas sistemáticas não são importados para essa memória.
- `#reset` invalida o lote atual e apaga a memória do lead e a sessão legada do atendimento atual, sem editar o CRM. `#sair` também preserva a limpeza explícita da memória. Nas primeiras leituras, a Automação reaproveita a memória legada do **atendimento que o CRM vinculou ao lead**. Sessões de atendimentos já fechados não são importadas automaticamente.

### Configuracao por instancia

Em **Prompts da IA > Memoria da IA**, o administrador escolhe uma das duas
opcoes e salva. O valor e persistido em automacao_infra.prompt_conversa
(conversa.memoria.escopo); nao exige variavel de ambiente nem deploy para
trocar a opcao depois de instalada a versao.

- LEAD (padrao): preserva o contexto entre atendimentos.
- ATENDIMENTO: o agente so le falas associadas ao atendimento atual.
  Ao iniciar outro atendimento, comeca com contexto vazio. Os turnos
  anteriores permanecem no PostgreSQL para o resumo.

Cada nova fala persistida na sessao do lead inclui o atendimentoId confirmado
pelo CRM no JSON da mensagem. O EV-05 mantem a leitura por lead. Mensagens
antigas da sessao do lead sem ID de atendimento continuam no historico,
mas nao sao atribuidas ao atendimento atual por suposicao: podem ficar de
fora da conversa na primeira mudanca de modo. A limpeza explicita por comando
permanece como antes. Nao e criada outra copia da memoria no Redis.

O buffer e independente da escolha. Quando chega o evento de finalizacao,
o executor cancela as chaves daquele atendimento; caso o CRM nao envie esse
evento (por exemplo, no encerramento automatico), a retirada do lote e a
verificacao de atendimento ativo descartam o buffer. A expiracao das chaves
tambem continua protegendo contra residuos caso o executor fique indisponivel.

### Recorte do EV-05

O EV-05 chama `GET /internal/v1/ev05/atendimentos/{id}/contexto` só para validar o vínculo e o corte de gravação (`contextoAte`). O CRM ainda exige `EM_ATENDIMENTO`. As falas enviadas ao modelo de resumo vêm de `n8n_chat_histories`, na mesma sessão do agente, com até 100 entradas. Se não há fala do cliente, o painel registra `MEMORIA_LEAD_VAZIA` e não consome cota. Não há leitura do Redis nem mistura com as mensagens do atendimento atual.

**Código de referência:** [memória](src/conversa/agente/memoria.ts), [buffer](src/conversa/buffer-redis.ts), [fluxo do turno](src/conversa/agente/turno-webhook.ts), [roteamento e payload](src/conversa/agente/modelo.ts), [janela do histórico](src/conversa/agente/responder.ts), [executor EV-05](src/ev05/processar.ts) e [contexto do CRM](../backend/crm-atendimento/src/main/java/com/synapse/crm/atendimento/application/internal/ContextoEv05UseCase.java).
