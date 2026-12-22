# 21. O que foi entregue para a Automação (E51)

Documento de passagem para o **Dylan**. Responde três coisas: o que existe agora que não existia,
o que muda no que ele já construiu, e o que ainda depende de resposta dele.

Base de tudo aqui: `http://synapse-backend-internal:8080/internal/v1`, header
`X-Synapse-Token: <SYNAPSE_TOKEN_INTERNO>`. **O Swagger é a fonte da verdade** — se este documento
divergir dele, o Swagger está certo. `/swagger-ui` e `/v3/api-docs` no domínio do CRM.

---

## 1. Resumo em cinco linhas

Foram abertos **quatro contratos internos na entrega E51**: listar atendimentos em andamento, criar
lembrete, sobrescrever o resumo da IA, e aplicar tag do catálogo ao lead. Todos exigem
`X-Synapse-Token` e papel de serviço; nenhum deles aparece na API de usuário. A varredura por
`GET /api/v1/atendimentos?visao=TODOS` **sai de cena** e é substituída por
`GET /internal/v1/atendimentos/em-andamento`. Nenhuma ação de infraestrutura é necessária: os
parâmetros novos têm padrão seguro. Ficaram **fora** desta entrega o FAQ institucional e a avaliação
de atendimento.

Esta etapa acrescenta o contrato **EV-05**, descrito na seção 5, para resumo e preenchimento
automático por ciclo do n8n; ele não cria um quinto cron no backend.

---

## 2. Os quatro contratos novos

### 2.1 `GET /internal/v1/atendimentos/em-andamento`

Substitui a varredura. Devolve o **mínimo** para a Automação decidir — nunca histórico, nunca
conteúdo de mensagem.

```text
GET /internal/v1/atendimentos/em-andamento
    ?atividadeDesde=2026-08-25T00:00:00Z
    &atividadeAte=2026-08-25T23:59:59Z
    &pagina=0
    &tamanho=20
X-Synapse-Token: <SYNAPSE_TOKEN_INTERNO>
```

```json
{
  "atendimentos": [
    {
      "atendimentoId": "1f2e...",
      "leadId": "9c7a...",
      "status": "EM_IA",
      "responsavel": null,
      "ultimaMensagemEm": "2026-08-25T14:32:10Z"
    },
    {
      "atendimentoId": "b30d...",
      "leadId": "44f1...",
      "status": "EM_ATENDIMENTO",
      "responsavel": { "id": "7e11...", "nome": "Ana Ribeiro" },
      "ultimaMensagemEm": "2026-08-25T13:05:44Z"
    }
  ],
  "pagina": 0,
  "tamanho": 20,
  "temMais": true
}
```

O que precisa ficar claro antes de montar o nó:

- **Recorte por estado, não por visão.** Devolve `EM_IA` e `EM_ATENDIMENTO`. `FINALIZADO` nunca
  aparece. São os três estados que existem no domínio; não há outros.
- **`responsavel` é `null` quando o atendimento está com a IA.** Não trate isso como erro.
- **`ultimaMensagemEm` é `null` quando ainda não há mensagem nenhuma.** Nesse caso o filtro de data
  usa o início do atendimento — ou seja, um atendimento recém-criado e ainda mudo **entra** no
  recorte de "mudou desde a última passagem", que é o comportamento que você quer.
- **Ordenação:** última atividade decrescente, `id` como desempate. É estável entre páginas.
- **O teto de página é do servidor.** O padrão da instância é **20** (`SUPORTE_TAMANHO_PAGINA`).
  Pedir `tamanho=500` **não dá erro** — devolve 20. Quem decide se acabou é o campo `temMais`, não a
  contagem de itens. Não existe total global aqui, de propósito.
- `atividadeDesde` posterior a `atividadeAte` responde **400**.

**O padrão de uso é incremental:** guarde o instante da última varredura e mande em
`atividadeDesde`. Sem isso você volta a varrer tudo, só que por outra porta.

### 2.2 `POST /internal/v1/atendimentos/{id}/lembretes`

Para o caso de transferência fora do expediente gerar um lembrete de retomada.

```text
POST /internal/v1/atendimentos/{id}/lembretes
X-Synapse-Token: <SYNAPSE_TOKEN_INTERNO>
Idempotency-Key: workflow-123-lembrete-1
Content-Type: application/json
```

```json
{ "texto": "Retornar com o orçamento", "dataHora": "2026-08-26T13:00:00Z" }
```

```json
{
  "id": "e5b2...",
  "atendimentoId": "1f2e...",
  "leadId": "9c7a...",
  "atendenteId": "7e11...",
  "texto": "Retornar com o orçamento",
  "dataHora": "2026-08-26T13:00:00Z",
  "origemAutomatica": true,
  "status": "PENDENTE"
}
```

- **O lembrete é do atendente responsável pelo atendimento no instante da chamada.** Não existe
  destinatário no corpo, e não há identidade técnica dona de lembrete.
- **Atendimento sem responsável humano é recusado com `409`.** Lembrete sem dono não aparece para
  ninguém e vira lixo silencioso — é recusa deliberada, não bug. Se você precisa lembrar alguém de
  um atendimento que está com a IA, transfira primeiro.
- **Idempotência:** o `Idempotency-Key` é obrigatório (sem ele, `400`). Repetir a **mesma chave com
  o mesmo texto e a mesma data** devolve a resposta original, sem criar um segundo lembrete. Repetir
  a mesma chave com conteúdo diferente, ou em outro atendimento, responde **409**. Gere a chave a
  partir de algo estável do workflow — não de um timestamp de execução, ou o retry vira lembrete
  novo.

### 2.3 `POST /internal/v1/atendimentos/{id}/resumo`

```text
POST /internal/v1/atendimentos/{id}/resumo
X-Synapse-Token: <SYNAPSE_TOKEN_INTERNO>
```

```json
{ "resumo": "Cliente solicitou orçamento de box e aguarda medidas." }
```

```json
{ "atendimentoId": "1f2e...", "leadId": "9c7a...", "resumo": "Cliente solicitou..." }
```

- **Sobrescreve.** É um retrato do estado atual, não um histórico. O resumo anterior não fica em
  lugar nenhum. Se a IA precisar de histórico de resumos, isso é outra conversa.
- Grava no lead do atendimento e **aparece na ficha do lead imediatamente**, com o selo de IA.
- **Limite de 8000 caracteres**, configurável por instância
  (`AUTOMACAO_RESUMO_IA_TAMANHO_MAXIMO`). Acima disso, **422**. Não há truncamento silencioso: ou
  cabe, ou é recusado. Resumo de IA cresce sozinho se ninguém o impedir.
- Não pede `Idempotency-Key` — sobrescrever duas vezes com o mesmo texto dá no mesmo.

### 2.4 Tags: `GET /internal/v1/tags` e `POST /internal/v1/leads/{id}/tags`

```text
GET /internal/v1/tags
```

```json
[ { "id": "3a90...", "nome": "Orçamento", "cor": "#1F74E0", "icone": "tag" } ]
```

```text
POST /internal/v1/leads/{leadId}/tags
```

```json
{ "tagId": "3a90..." }
```

```json
{ "leadId": "9c7a...", "tag": { "id": "3a90...", "nome": "Orçamento", "cor": "#1F74E0", "icone": "tag" } }
```

**A trava mais importante desta entrega: a Automação nunca cria tag.** Ela aplica UUID que veio do
catálogo. Tag que não existe é recusada com **422 nomeando o UUID recusado** — não é criada, não é
aproximada por nome, não é ignorada.

O motivo é prático: sem essa regra, em duas semanas o catálogo tem "orçamento", "Orçamento",
"orcamento" e "ORÇAMENTO", e os filtros da tela param de significar alguma coisa. Quem cria tag é
gente, na tela de Tags.

- **O corpo aceita `tagId`, não nome.** Leia o catálogo, case pelo nome no seu lado, mande o UUID.
- **Reaplicar tag que o lead já tem é sucesso**, não erro. Pode repetir à vontade em retry.
- Lead inexistente responde **404**.
- Toda aplicação por IA fica **auditada como `AUTOMACAO`** — dá para saber depois que não foi uma
  pessoa que colocou aquela tag.

---

## 3. O que muda no que já está construído

### 3.1 Pare de usar `GET /api/v1/atendimentos?visao=TODOS`

Essa rota é da **API autenticada de usuário**: exige JWT de uma pessoa. E o conceito de `visao` é da
tela — ele recorta por papel e por dono, porque os atendentes trabalham por comissão e cada um vê o
que é seu (RN-CRM-01). **A Automação não tem papel nem dono**, então não existe valor de `visao`
que signifique o que ela precisa; `TODOS` só parecia funcionar.

O substituto é `GET /internal/v1/atendimentos/em-andamento`, que recorta por **estado**, que é o
conceito certo.

> **Pergunta em aberto, e ela é a primeira da lista:** com que credencial os workflows chamam essa
> rota hoje? Os workflows não estão versionados no repositório, então não deu para confirmar do
> nosso lado. Se houver JWT de uma pessoa real guardado numa credential do n8n, isso precisa ser
> dito agora — é rotação de credencial, não ajuste de workflow.

### 3.2 Duas transferências, e elas não são a mesma coisa

Esse ponto estava descrito errado no documento anterior e foi corrigido:

- `POST /internal/v1/atendimentos/{id}/transferir` — **exige `atendenteId` no corpo** e honra a
  escolha. Só aceita usuário **ativo** com papel `ATENDENTE` ou `SUBGESTOR`; gestor,
  administrador, IA e UUID inexistente respondem **422**. Quando o n8n recebeu um pedido explícito
  do cliente, pode reatribuir atendimento aberto (`EM_IA` ou `EM_ATENDIMENTO`), inclusive trocando o
  responsável humano atual; `FINALIZADO` responde **409**.
- `POST /internal/v1/atendimentos/{id}/transferir-proximo-humano` — **não aceita destinatário**. O
  CRM escolhe: menor quantidade de atendimentos abertos, depois quem está há mais tempo sem receber,
  depois o `id` para desempate determinístico. Quem nunca recebeu vem antes de quem já recebeu. Esse
  rodízio é estrito a atendimentos `EM_IA` e nunca reatribui uma conversa já assumida por humano.
  **409 sem destino (E222):** quando ninguém é elegível, o corpo continua `409`, título
  `Operacao nao pode ser aplicada` e detalhe `nenhum atendente esta online e disponivel para receber a
  conversa`, e ganha o campo aditivo `motivo`: `SEM_ATENDENTE_ELEGIVEL` (nenhum usuário ativo com papel
  `ATENDENTE`/`SUBGESTOR`), `SEM_ATENDENTE_DISPONIVEL_PARA_IA` (há elegíveis, mas nenhum marcado em
  `disponibilidade_atendente_ia`, ou sem linha nela), `SEM_ATENDENTE_ONLINE` (há marcados, nenhum com
  presença `ONLINE`) ou `NAO_DETERMINADO`. Cada 409 deste tipo também grava um WARN
  `[TRANSFERENCIA_SEM_DESTINO]` no log do backend com as contagens depois de cada filtro, a estratégia e se o
  lead tinha responsável — sem nome, telefone ou e-mail. Outros `409` do endpoint (atendimento fora de
  `EM_IA`, finalizado, chave reutilizada) não trazem `motivo`.

Se o workflow não tem um motivo de negócio para apontar a pessoa, use a segunda e deixe o rodízio
decidir. `GET /internal/v1/atendentes/disponiveis` já devolve a lista **na ordem recomendada** — o
primeiro item é o destino sugerido. Não reordene no workflow.

Quando o cliente cita uma pessoa pelo nome, a Automação pode resolver o UUID sem manter uma tabela
própria de usuários:

```text
GET /internal/v1/atendimentos/atendentes?nome=Daiane
X-Synapse-Token: <SYNAPSE_TOKEN_INTERNO>
```

O CRM faz busca case-insensitive por substring e devolve `200` com todos os candidatos, cada um
contendo apenas `id` e `nome`. O filtro é o mesmo da transferência explícita (`ativo = TRUE` e papel
`ATENDENTE` ou `SUBGESTOR`), sem filtrar `disponivel_para_ia`; portanto a Automação deve tratar
ambiguidade e então chamar `/transferir` com o UUID escolhido. Sem correspondência, a lista é `[]`;
nome ausente ou em branco é `400`, e token ausente ou inválido é `401`.

Para finalizar um único atendimento, use `POST /internal/v1/atendimentos/{id}/finalizar` sem corpo.
Exija `Idempotency-Key`; a transição marca o atendimento e o lead como `FINALIZADO` e registra
`AUTOMACAO` na timeline, auditoria e evento pós-commit, sem usuário técnico ou UUID fictício. A
resposta contém apenas os IDs, status, instante de finalização e origem; não expõe telefone,
histórico ou mensagens. A mesma chave e atendimento devolvem a resposta original, enquanto uma chave
reutilizada em outro atendimento/operação ou uma segunda finalização com chave nova responde `409`.

---

## 4. O que continua exatamente igual

> **Atualização E213 (25/09/2026).** O repasse deixou de levar mensagens de grupo e reentregas:
> POST sem grupo segue cru e com a assinatura original; POST misto segue no mesmo envelope sem os
> itens de grupo e, na Meta, com `X-Hub-Signature-256` recalculada com o mesmo App Secret; POST só de
> grupo e reentrega do mesmo POST não são repassados. Detalhe em `docs/44`, Fase 2 item 3.

- O repasse do webhook da Meta: payload cru, `X-Hub-Signature-256` repassado, retentativa com recuo
  exponencial até 8 tentativas, workflow precisa estar **ativado** (a URL de produção, não a de
  teste).
- `POST /internal/v1/eventos` continua sendo a única coisa que atualiza a telemetria da Automação.
  Não existe scheduler no CRM: a frequência do snapshot é a frequência dos eventos que você manda.
- `GET /internal/v1/regras/follow-up` e `/regras/fidelizacao` continuam somente leitura, somente
  regras ativas. Quem executa follow-up e fidelização é o n8n (RN-CRM-07).
- Nada de acesso direto ao banco do CRM. A role do n8n não tem permissão lá, e escrita direta não
  dispara WebSocket, outbox, timeline nem métrica — a linha existe no banco e é como se não
  existisse no produto.

---

## 5. EV-05 — contrato de ciclo do n8n

O EV-05 não cria job no CRM. O n8n executa o cron (cinco horas) e usa
`GET /internal/v1/automation-config/ev05` para obter, separadamente, `resumo.habilitado` e
`resumo.intervaloHoras`, e `preenchimentoAutomatico.habilitado` e
`preenchimentoAutomatico.intervaloHoras`. Os intervalos vêm de `configuracao_automacao` e têm
faixa persistida (1–720 horas).

**Limite diário (`resumo.limite_diario`, V144).** Publicado na lista `parametros` de
`GET /internal/v1/automation-config` e em `GET /internal/v1/automation-config/resumo.limite_diario`, no mesmo
formato dos demais; não aparece em `/automation-config/ev05`.

```json
{
  "chave": "resumo.limite_diario",
  "valor": "0",
  "unidade": "execucoes",
  "tipo": "INT",
  "valorMin": 0,
  "valorMax": 100000,
  "descricao": "Máximo de execuções de resumo e preenchimento automático por dia, somando toda a instância. 0 = sem limite. Renova à meia-noite, no horário de Brasília.",
  "atualizadoEm": "2026-12-15T12:00:00Z"
}
```

- `valor` é texto com um inteiro de 0 a 100000. **`0` = sem limite** (valor inicial), e não "nenhuma execução".
- O limite soma resumo e preenchimento automático, juntos ou separados, na instância inteira. Não é por lead
  nem por atendimento.
- A contagem renova à meia-noite de `America/Sao_Paulo`.
- Quem conta e respeita o limite é a automação. O CRM só guarda e publica o valor: não conta execuções e não
  bloqueia nada, nem o pedido sob demanda da seção 5.1, que também passa pela automação.

`GET /internal/v1/ev05/candidatos` pagina somente `EM_ATENDIMENTO` (`atendimentoId`, `leadId`,
`situacao`, `atualizadoEm`). Para cada candidato, o workflow pode consultar `.../leads/{leadId}/resumo`,
`.../leads/{leadId}/preenchimento` e `.../atendimentos/{atendimentoId}/contexto`. O contexto é
limitado pelo teto de histórico da instância e sinaliza `conteudoSuficiente`; não expõe telefone,
notas, URL assinada, token ou payload do provedor.

As escritas são idempotentes e exigem `Idempotency-Key`:

```text
POST /internal/v1/ev05/leads/{leadId}/resumo
{ "leadId": "...", "resumo": "...", "contextoGeradoEm": "..." }

POST /internal/v1/ev05/leads/{leadId}/preenchimento
{ "leadId": "...", "email": "...", "cpf": "...", "empresa": "...", "localizacao": "..." }
```

O resumo substitui o retrato atual e recusa contexto obsoleto. O preenchimento normaliza e valida
e-mail/CPF, nunca limpa nem sobrescreve campo manual e informa por campo `APLICADO`,
`IGNORADO_JA_PREENCHIDO`, `IGNORADO_INVALIDO` ou `AUSENTE`; a avaliação é marcada mesmo sem
aplicação. Replay da mesma chave devolve a mesma resposta; chave incompatível responde `409`,
chave ausente `400`, recurso inelegível `404` e dados inválidos `422` (RFC 7807).

### 5.1 Resumo sob demanda iniciado pelo CRM

O navegador chama apenas `POST /api/v1/atendimentos/{atendimentoId}/resumo-ia` com uma chave UUID
estável no header `Idempotency-Key`. O CRM grava o ciclo `PENDENTE` e publica o pedido leve na
Transactional Outbox; a resposta `202` não significa que a IA terminou. Se a mesma chave for
repetida para o mesmo atendimento, o CRM devolve o mesmo ciclo; outra combinação de atendimento/lead
responde `409`.

O publisher assíncrono do CRM chama o webhook configurado em `AUTOMACAO_RESUMO_IA_URL`:

```text
POST {AUTOMACAO_RESUMO_IA_URL}
CRM-Synapse-RES: <AUTOMACAO_RESUMO_IA_TOKEN>
Idempotency-Key: <solicitacaoId>
```

```json
{
  "atendimentoId": "uuid",
  "leadId": "uuid"
}
```

O workflow n8n usa o valor de `Idempotency-Key` como solicitação e mantém a chave e o estado em Data Table persistida no banco próprio do n8n. Ele
responde imediatamente `202` (nova) ou `200` (replay), atualiza `PROCESSANDO`, consulta o contexto
limitado, gera o texto no provedor de IA e grava pela rota EV-05 abaixo:

```text
GET  /internal/v1/ev05/atendimentos/{atendimentoId}/contexto
POST /internal/v1/ev05/leads/{leadId}/resumo
POST /internal/v1/ev05/leads/{leadId}/resumo-status
```

Na escrita, `Idempotency-Key` é exatamente `solicitacaoId` e `contextoGeradoEm` é exatamente o
`contextoAte` retornado. O status recebe `PROCESSANDO`, `CONCLUIDO` ou `FALHOU`; falhas de rede/5xx
são retentadas com backoff limitado, enquanto 4xx (inclusive `409` de ciclo obsoleto) não entram em
retry automático. O CRM publica `RESUMO_IA_STATUS` depois do commit e nunca apaga o resumo anterior
quando uma nova geração falha. O endpoint de status recusa evolução de atendimento finalizado,
transferido ou substituído e não aceita mensagem de erro com token, telefone, URL ou payload.
Exceção explícita de recuperação: `FALHOU` com `erroCodigo: CICLO_OBSOLETO` encerra uma
solicitação comprovadamente obsoleta sem gravar texto nem executar nova geração. `diagnosticoCodigo`
opcional/null informa entrega incerta ou ciclo obsoleto no GET público; o estado não muda por demora.
Veja a [auditoria de 13/10](auditorias/resumo-ia-fluxo-20261013.md).

O arquivo `docs/n8n/resumo-ia-sob-demanda.json` é o template versionado sem credenciais. Após importar,
configure a Header Auth `SYNAPSE_TOKEN_INTERNO` para o CRM e a validação do webhook com
`AUTOMACAO_RESUMO_IA_TOKEN`; não coloque segredos no JSON exportado.

### 5.2 Informações do chatbot no histórico (docs/69)

Contrato **à parte** do resumo: `POST /internal/v1/atendimentos/{id}/informacoes-do-chatbot` grava um
card interno no histórico, depois da transferência, e **não** toca em `lead.resumo_ia`, no botão de
gerar nem no EV-05. Recurso desligado por padrão e habilitado por instância (feature flag). Contrato
completo, ordem das chamadas e comportamento de falha em
[`69-informacoes-do-chatbot-no-historico.md`](./69-informacoes-do-chatbot-no-historico.md).

## 6. O que ficou de fora, e por quê

- **FAQ institucional** — é etapa própria: precisa de tela para o cliente editar o conteúdo. Não
  adianta abrir endpoint para um dado que ninguém consegue cadastrar.
- **Avaliação de atendimento** — não entrou no escopo desta entrega.
- **Histórico completo de conversa por contrato interno** — o `em-andamento` deliberadamente não
  devolve conteúdo. Se a Automação precisa mesmo de histórico, é outra etapa; veja a pergunta 3
  abaixo.

---

## 7. Perguntas que dependem do Dylan

1. **Credencial.** Com que credencial os workflows chamam `/api/v1/atendimentos` hoje? (não deu para
   confirmar: workflows não versionados)
2. **Telemetria de envio.** O relatório mostra `Clientes Transferidos: 9` e `Mensagens Enviadas: 0`.
   O evento de transferência está chegando em `POST /internal/v1/eventos`; o de mensagem enviada,
   não. É emissão que falta no workflow, ou é outra coisa?
3. **Histórico.** "A API de mensagens atual não serve para recuperar todo o histórico útil" — qual é
   o caso concreto? Quantas mensagens, para decidir o quê? Sem o caso, não dá para desenhar o
   contrato certo, e histórico completo por rota interna é exatamente o tipo de coisa que não se
   abre por precaução.
4. **Isolamento por canal.** O `X-Synapse-Token` hoje é **por instância**, não por canal. Se os
   workflows vierem a atender mais de um canal na mesma instância, isso precisa mudar antes — não
   depois.
5. **Versionar os workflows.** Exportar o JSON e versionar em `automacao/workflows/`, sem
   credenciais. O que fica só no volume some junto com o volume — e foi exatamente o que impediu de
   responder a pergunta 1 sem perguntar.

---

## 8. Checklist de migração

- [ ] Trocar a varredura por `GET /internal/v1/atendimentos/em-andamento`, guardando o instante da
      última passagem em `atividadeDesde`.
- [ ] Paginar por `temMais`, não por contagem de itens; não assumir que `tamanho` pedido é o
      recebido.
- [ ] Tratar `responsavel: null` e `ultimaMensagemEm: null` como normais.
- [ ] Gerar `Idempotency-Key` estável (não derivada de timestamp de execução) para o lembrete.
- [ ] Ler `GET /internal/v1/tags` e aplicar por UUID; tratar 422 como "a tag não existe, avise
      alguém", nunca como "crie a tag".
- [ ] Conferir se alguma chamada ainda usa `/api/v1/...` com credencial de pessoa.
- [ ] Exportar e versionar os workflows.

---

## 9. E219 — origem das mensagens e reserva proativa (01/10/2026)

Detalhe, motivos e tabela de chaves em
[`51-origem-e-frequencia-das-mensagens-automaticas.md`](./51-origem-e-frequencia-das-mensagens-automaticas.md).
Tudo é **aditivo**: quem não mandar os campos novos continua funcionando.

| Contrato | Mudança |
|---|---|
| `POST /internal/v1/atendimentos/{id}/mensagens-enviadas` | Campos opcionais `origemTipo`, `origemRegraId`, `origemExecucaoId`. `chaveDeEnvio` passa a aceitar também a chave de uma reserva proativa e fecha a reserva na mesma transação. |
| `POST /internal/v1/atendimentos/{id}/responder` | Os mesmos três campos opcionais no corpo. Não entram no hash da `Idempotency-Key`. |
| `POST /internal/v1/leads/{leadId}/envios-proativos/reservas` | **Novo.** Antes de toda mensagem proativa: `201 podeEnviar=true` envia; `200 podeEnviar=false` + `motivo` não envia; `409` chave reutilizada com outro conteúdo. |
| `GET /internal/v1/envios-proativos/pendentes?reservadosAntesDe=` | **Novo.** Reservas sem resultado, para conferência. Nunca reenviar a partir dela. |
| `GET /internal/v1/envios-automacao/resumo-por-origem?de=&ate=` | **Novo**, somente leitura. Mensagens e leads por origem e dia. |

`origemTipo`: `RESPOSTA_IA`, `FOLLOW_UP`, `FIDELIZACAO`, `FESTIVA`, `ANIVERSARIO`, `AVALIACAO`,
`LEMBRETE` ou `OUTRO`. Ausente ou desconhecido grava `NAO_INFORMADA` e o backend registra
`[ORIGEM_NAO_INFORMADA]` no log.

Checklist do n8n para esta etapa:

- [ ] Reserva proativa antes de cada envio proativo, com `chave` e `ocorrencia` estáveis (`docs/51`).
- [ ] Não enviar quando `podeEnviar=false`; registrar o `motivo` na execução.
- [ ] `chaveDeEnvio` em `/mensagens-enviadas` depois do envio.
- [ ] `origemTipo`/`origemRegraId`/`origemExecucaoId` em toda mensagem, inclusive `RESPOSTA_IA`.
- [ ] Nó que consome `follow_ups_temporary` também reserva antes de enviar.
- [ ] Conferir `/envios-proativos/pendentes` periodicamente, sem reenvio automático.

## 10. E237 — classificação do funil: duas chaves e descrição das etapas (06/12/2026)

Contrato fechado com a Automação (n8n). O CRM **só guarda e expõe**; nenhuma regra de
classificação roda no CRM. Os dois endpoints mudam **só por acréscimo**: nenhum campo existente
muda de nome, tipo ou ordem (`internal-v1-snapshot.json` ganhou apenas
`EtapaCatalogoResposta.descricao`).

| Contrato | Mudança |
|---|---|
| `GET /internal/v1/automation-config` | Dois itens novos em `parametros[]`, no formato das outras chaves. `valor` é sempre string. |
| `GET /internal/v1/etapas` | Campo novo `descricao` no fim de cada objeto, depois de `resultado`. Etapa sem descrição devolve `null` explícito. |

| Chave | `tipo` | Valor inicial | Faixa | Uso pela Automação |
|---|---|---|---|---|
| `funil.classificacao.habilitada` | `BOOLEAN` | `"false"` | — | Liga a classificação. Compare com `"true"`. |
| `funil.classificacao.inatividade_minutos` | `INT` | `"5"` | 1 a 1440, `unidade` `minutos` | Inatividade do cliente antes de classificar. |

As chaves nascem pela V135 com `ON CONFLICT (chave) DO NOTHING`; a descrição nasce pela V136 com
todas as etapas em `NULL`. **Depois do deploy nada muda em nenhuma instância até alguém ligar a chave.**

Onde a gestão edita: **Automação → aba Geral → card "Classificação do funil"** (no layout v2,
`gestao_layout_v2`: Automação → Assistente de IA → Parâmetros), logo abaixo de "Recursos de IA" e
acima de "Parâmetros avançados": toggle, tempo de inatividade e "Quando usar cada etapa". Capturas
em `docs/automacao/capturas/` (`classificacao-do-funil-desligada.png`,
`classificacao-do-funil-ligada.png`, `aba-geral-com-classificacao.png`). A chave e o tempo exigem `automacao.editar_parametros`;
a descrição da etapa usa o `PUT /api/v1/etapas/{id}` que já existia, restrito a `GESTOR` e
`ADMINISTRADOR`. Sem tela também dá para ligar por API:
`PUT /api/v1/automacao/config/funil.classificacao.habilitada` com `{"valor":"true"}`.

Regras da descrição: até 1.000 caracteres depois de remover espaços das pontas; vazio ou só
espaços grava `NULL`; `descricao` ausente no PUT preserva o valor atual; acima de 1.000 é recusado
com 400 Problem Details. O banco repete a regra num `CHECK`.

Checklist do n8n para esta etapa:

- [ ] Ler `funil.classificacao.habilitada` e só classificar com `"true"`.
- [ ] Converter `funil.classificacao.inatividade_minutos` de string para inteiro.
- [ ] Ler `descricao` de `/internal/v1/etapas` tratando `null` como "sem orientação".
- [ ] Mover o lead pela rota que já existe, `POST /internal/v1/leads/{leadId}/etapa`.

## 11. E241 — fila de nova tentativa: `aguardar-atendente` (09/12/2026)

Chave `ia.distribuicao.fila_aguardando_humano` (`BOOLEAN`, valor inicial `"false"`, V139), lida em
`GET /internal/v1/automation-config` como as outras `ia.distribuicao.*`. **Com a chave desligada nada muda em
nenhuma instância.**

**`POST /internal/v1/atendimentos/{id}/transferir-proximo-humano` não muda**, com a chave desligada ou ligada:
mesmos `200`, `409` e `422`, sem `202`. Quem enfileira é um endpoint separado. (O E242 acrescentou campos ao `200`: seção 12.)

### Quando chamar

A automação chama `POST /internal/v1/atendimentos/{id}/aguardar-atendente` **só** quando a transferência devolveu
`409` com `motivo = SEM_ATENDENTE_ONLINE`. Cabeçalhos como nos outros comandos: `X-Synapse-Token` e
`Idempotency-Key` (obrigatória). Corpo opcional, com o **mesmo** `setorId` da transferência, validado como no
`transferir-proximo-humano`:

```json
{ "setorId": "5b1d3c52-9d6e-4f6e-8a41-0c77f5a8e2d9" }
```

O CRM guarda o atendimento na fila (FIFO) e **ele mesmo** tenta a transferência de novo. A automação não faz retry.
Antes de enfileirar, o CRM tenta o rodízio uma vez, dentro do lock de distribuição: se alguém ficou online entre o
`409` e esta chamada, transfere na hora. Isso fecha a corrida.

### Respostas

| Situação | Resposta |
|---|---|
| Chave desligada | `409`, `motivo = FUNCIONALIDADE_DESABILITADA`; nada é gravado |
| Alguém online agora | `200`, `resultado = TRANSFERIDO` |
| Ninguém online | `202`, `resultado = AGUARDANDO`, `primeiraVez = true` |
| Atendimento já na fila (outra `Idempotency-Key`) | `202`, `primeiraVez = false`, mesmo `aguardandoDesde` |
| Atendimento com atendente ou fora de `EM_IA` | `409`, `motivo = ATENDIMENTO_NAO_AGUARDA` |
| Atendimento inexistente | `404` |
| `setorId` inválido | `422` com o mesmo `motivo` do `transferir-proximo-humano` |

Desabilitado (`409`):

```json
{
  "type": "about:blank",
  "title": "Operacao nao pode ser aplicada",
  "status": 409,
  "detail": "a fila de espera por atendente nao esta habilitada nesta instancia",
  "motivo": "FUNCIONALIDADE_DESABILITADA"
}
```

Transferido (`200`):

```json
{
  "resultado": "TRANSFERIDO",
  "atendimentoId": "8f0c0f0e-5a7e-4c55-9a77-3a1b6a2f0c11",
  "atendenteId": "2c9a41e7-6d0b-4b52-8d0e-3f1a7c5b9e10",
  "status": "EM_ATENDIMENTO"
}
```

Aguardando (`202`):

```json
{
  "resultado": "AGUARDANDO",
  "atendimentoId": "8f0c0f0e-5a7e-4c55-9a77-3a1b6a2f0c11",
  "aguardandoDesde": "2026-12-09T14:02:11.512Z",
  "primeiraVez": true
}
```

Repetição (`202`, o mesmo `aguardandoDesde`):

```json
{
  "resultado": "AGUARDANDO",
  "atendimentoId": "8f0c0f0e-5a7e-4c55-9a77-3a1b6a2f0c11",
  "aguardandoDesde": "2026-12-09T14:02:11.512Z",
  "primeiraVez": false
}
```

- **Envie a mensagem ao cliente apenas com `primeiraVez=true`.** O CRM não envia mensagem nem lembrete.
- Repetir a **mesma** `Idempotency-Key` devolve a resposta original, sem reavaliar nada. Por isso, para um
  atendimento que já está na fila, use uma chave nova se quiser a resposta com `primeiraVez=false`.
- Um `setorId` diferente numa nova chamada substitui o setor guardado no item; não duplica nem perde a posição.

### Como o CRM tenta de novo

- Em ordem de entrada, no setor pedido, pelo **mesmo caminho do `transferir-proximo-humano`**: atendente vinculado
  elegível e depois o rodízio (estratégia ativa, setor, presença e pausa de gestão). A rodada roda quando a presença
  de alguém muda e a cada `synapse.atendimento.fila-aguardando-humano.intervalo-ms` (**padrão 120000**, 2 minutos,
  valor sugerido pela Fêmina e ainda pendente de decisão). Cada rodada processa no máximo
  `synapse.atendimento.fila-aguardando-humano.limite-por-rodada` itens (padrão 50). Não há limite de espera por
  enquanto; o código está pronto para receber um.
- **Quem está fora do rodízio nunca recebe pela fila** (`disponivel_para_ia = false`), mesmo sendo o único online
  e mesmo sendo o vinculado do lead. Foi desenhado assim para a cirurgia da Fêmina.
- Com a chave ligada, o item sai da fila **na mesma transação** de quem muda o atendimento, com
  `ATENDIMENTO_MUDOU`: transferir (manual, explícito ou pela automação), assumir, enviar mensagem, finalizar e
  devolver para a IA. Com a chave desligada essa saída não toca no banco (nada entra na fila); o que sobrou de
  quando ela estava ligada é fechado pela revalidação da rodada quando ela voltar. A rodada só fecha como
  `DISTRIBUIDO` o que ela mesma entregou. Cada item é revalidado na rodada como segunda proteção.
- Log no backend: `[FILA_AGUARDANDO_ATENDENTE]` em entrar, distribuir, sair e rodada sem destino, só com
  identificadores e tempo de espera.
- Desligar a chave não apaga a fila: quem ainda estiver esperando volta a ser distribuído se ela for religada.

### Cirurgia: não muda nada

Na Fêmina a atendente de cirurgia fica fora do rodízio por desenho. A automação transfere esses casos direto para
ela por `POST /internal/v1/atendimentos/{id}/transferir` com `atendenteId`, que não exige presença. Por isso a
cirurgia nunca recebe o `409 SEM_ATENDENTE_ONLINE`, nunca chama `aguardar-atendente` e nunca entra na fila.
Esse endpoint segue com as mesmas validações, respostas e eventos; só passa a tirar da fila o item que estiver ativo.

Checklist do n8n **antes** de ligar a chave:

- [ ] Chamar `aguardar-atendente` só no `409` com `motivo = SEM_ATENDENTE_ONLINE`, com o mesmo `setorId`.
- [ ] Tratar `200 TRANSFERIDO` como transferência feita e `202 AGUARDANDO` como sucesso.
- [ ] Mandar a mensagem ao cliente só com `primeiraVez=true`.
- [ ] Não fazer retry: o CRM tenta de novo.
- [ ] Remover o lembrete provisório e o plantão criados para o `409` de ninguém online.
- [ ] Rever o fluxo de `ia.distribuicao.fora_expediente`.
- [ ] Manter a cirurgia pelo `/transferir` com `atendenteId`, sem mudança.

## 12. E242 — férias com substituto e expediente na resposta (10/12/2026)

Chave `ia.distribuicao.ferias_substituicao` (`BOOLEAN`, valor inicial `"false"`, V140). Configuração pelo
operador em `docs/79-ferias-e-substituto.md`.

### Campos novos (aditivos)

Nas respostas de sucesso de `/transferir`, `/transferir-proximo-humano` e `/aguardar-atendente`. Nada foi
removido nem renomeado; `/modo-ia` não mudou.

| Campo | Quando vem | Significado |
|---|---|---|
| `dentroDoExpediente` | sempre, com a chave ligada ou desligada | o expediente da instância (`alerta.horario_cliente.*`) estava aberto quando o comando foi atendido. Não considera feriado: o CRM não tem cadastro de feriados |
| `redirecionadoPorFerias` | sempre | `true` quando o destino pedido estava de férias e outra pessoa recebeu |
| `destinoOriginalId` | só com `redirecionadoPorFerias = true` | quem foi pedido no `/transferir` |
| `destinoEmFerias` | sempre | `true` quando foi entregue a quem está de férias, porque não há substituto configurado |

Com a chave desligada, `redirecionadoPorFerias` e `destinoEmFerias` são sempre `false`. A repetição da mesma
`Idempotency-Key` devolve a resposta guardada, inclusive o `dentroDoExpediente` daquele momento.

### Exemplos

`200` de `/transferir` ou `/transferir-proximo-humano`, dentro do expediente, sem redirecionamento:

```json
{
  "atendimentoId": "8f0c0f0e-5a7e-4c55-9a77-3a1b6a2f0c11",
  "atendenteId": "2c9a41e7-6d0b-4b52-8d0e-3f1a7c5b9e10",
  "status": "EM_ATENDIMENTO",
  "dentroDoExpediente": true,
  "redirecionadoPorFerias": false,
  "destinoEmFerias": false
}
```

`200` de `/transferir` redirecionado por férias, fora do expediente:

```json
{
  "atendimentoId": "8f0c0f0e-5a7e-4c55-9a77-3a1b6a2f0c11",
  "atendenteId": "2c9a41e7-6d0b-4b52-8d0e-3f1a7c5b9e10",
  "status": "EM_ATENDIMENTO",
  "dentroDoExpediente": false,
  "redirecionadoPorFerias": true,
  "destinoOriginalId": "b7d1f6a2-0c39-4a8e-9f25-6e4d3c2b1a00",
  "destinoEmFerias": false
}
```

`200 TRANSFERIDO` de `/aguardar-atendente` (o rodízio já deixa de fora quem está de férias):

```json
{
  "resultado": "TRANSFERIDO",
  "atendimentoId": "8f0c0f0e-5a7e-4c55-9a77-3a1b6a2f0c11",
  "atendenteId": "2c9a41e7-6d0b-4b52-8d0e-3f1a7c5b9e10",
  "status": "EM_ATENDIMENTO",
  "dentroDoExpediente": true,
  "redirecionadoPorFerias": false,
  "destinoEmFerias": false
}
```

`202 AGUARDANDO`, fora do expediente:

```json
{
  "resultado": "AGUARDANDO",
  "atendimentoId": "8f0c0f0e-5a7e-4c55-9a77-3a1b6a2f0c11",
  "aguardandoDesde": "2026-12-10T22:02:11.512Z",
  "primeiraVez": true,
  "dentroDoExpediente": false,
  "redirecionadoPorFerias": false,
  "destinoEmFerias": false
}
```

### `/transferir` para quem está de férias (chave ligada)

| Configuração do destino | O que acontece |
|---|---|
| Rodízio | mesma escolha do `transferir-proximo-humano`, sem setor. Sem ninguém online: `409 SEM_ATENDENTE_ONLINE` |
| Um usuário | vai para o substituto, sem exigir que esteja online (como em toda transferência direta). Se ele está de férias ou deixou de receber atendimentos, segue como Rodízio |
| Ninguém (sem configuração) | entrega ao destino pedido, com `destinoEmFerias: true` |

### O que o n8n precisa fazer

- Escolher o texto ao cliente por `dentroDoExpediente`.
- Com `redirecionadoPorFerias = true`, mandar o texto normal: o cliente não fica sabendo.
- Continuar mandando a cirurgia pelo `/transferir` com `atendenteId`, sem consultar férias.
- No `409 SEM_ATENDENTE_ONLINE`, **inclusive o que vier de um redirecionamento**, seguir com
  `/aguardar-atendente` (com a chave da fila ligada). A fila entrega pelo rodízio, não à pessoa pedida
  originalmente, mesmo que ela volte antes.
- Um redirecionamento pedido sobre conversa **já em atendimento humano** e sem ninguém online devolve o mesmo
  `409`, mas o `/aguardar-atendente` responde `ATENDIMENTO_NAO_AGUARDA`: a conversa continua com quem está.

## 13. E245 — resposta à avaliação não abre atendimento novo (11/12/2026)

Chave `atendimento.resposta_avaliacao_no_finalizado` (`BOOLEAN`, valor inicial `"false"`, V142). Ligada na
tela de Automação, em "Regras de comportamento". Desligada, o comportamento é o de antes.

### Quando a regra vale

Todas as condições:

1. a chave está ligada;
2. o lead não tem atendimento aberto;
3. a mensagem recebida cita uma mensagem registrada com `origemTipo = "AVALIACAO"`;
4. o atendimento da mensagem citada está `FINALIZADO` e é o mais recente do lead;
5. a mensagem citada foi enviada há menos tempo que `atendimento.resposta_avaliacao_janela_minutos` (`INT`,
   de 1 a 1440, valor inicial `180`, V143). No limite exato já venceu. Valor que não seja um número positivo desliga a regra;
6. o texto recebido é uma das opções do convite, ignorando acento, caixa e espaços das pontas.

Convite sem `opcoes` não entra na regra. Texto livre citando o convite abre atendimento, como antes.

### O que muda quando vale

A mensagem é gravada no atendimento avaliado, que continua `FINALIZADO`. O CRM não abre atendimento, não
muda o status nem o responsável do lead, não notifica e não conta como não lida. A janela de 24 horas do
WhatsApp é renovada. O evento canônico é `MENSAGEM_RECEBIDA`, nunca `ATENDIMENTO_INICIADO`.
`POST /internal/v1/atendimentos/{id}/avaliacao` segue funcionando no atendimento finalizado.

### Campo novo (aditivo)

`GET /internal/v1/mensagens-recebidas/atendimento` e `GET /internal/v1/leads/{leadId}/atendimento-ativo`
passam a devolver `respostaDeAvaliacao` (sempre presente; em `atendimento-ativo` é sempre `false`).

```json
{
  "atendimentoId": "8f0c0f0e-5a7e-4c55-9a77-3a1b6a2f0c11",
  "leadId": "2c9a41e7-6d0b-4b52-8d0e-3f1a7c5b9e10",
  "status": "FINALIZADO",
  "ativo": false,
  "respostaDeAvaliacao": true
}
```

### Como registrar o convite

Nada mudou no contrato de `mensagens-enviadas`: ele já aceita `opcoes`, `tipo` e `origemTipo`. `opcoes` é um
**texto** com um JSON dentro; cada item pode ser `{"id","titulo"}` ou o próprio rótulo.

`POST /internal/v1/atendimentos/{id}/mensagens-enviadas`

```json
{
  "wamid": "<id da mensagem devolvido pelo provedor no envio>",
  "tipo": "BOTOES",
  "conteudo": "Como foi seu atendimento? Toque em uma opção",
  "opcoes": "[{\"id\":\"avaliacao:ruim\",\"titulo\":\"Ruim\"},{\"id\":\"avaliacao:bom\",\"titulo\":\"Bom\"},{\"id\":\"avaliacao:otimo\",\"titulo\":\"Ótimo\"}]",
  "origemTipo": "AVALIACAO"
}
```

- `titulo` tem que ser o mesmo rótulo que o cliente vê no botão: é com ele que o toque é comparado.
- Na Z-API, `wamid` é o `messageId` devolvido no envio, o mesmo que volta em `referenceMessageId` no toque.
- `chaveDeEnvio` continua opcional: envie só se o convite foi reservado antes do envio.
- Na Z-API e na Evolution, o CRM resolve a citação de qualquer mensagem registrada em `mensagens-enviadas` pelo
  `wamid`, desde que a mensagem citada seja do mesmo lead. Isso vale com a chave desligada também: a chave só
  decide onde a resposta fica, não se ela aparece citando a mensagem original. O toque no botão chega como
  `buttonsResponseMessage` ou `buttonReply` (`id`/`buttonId`/`selectedButtonId` e
  `text`/`message`/`title`/`selectedDisplayText`, sem conflito entre as chaves; sem rótulo, o identificador vira o texto).

### O prazo tem de ser o mesmo dos dois lados

O EV-00 e o EV-08 (`avaliacao_pendente_ttl_segundos` = `10800`) e o serviço `automacao/`
(`JANELA_AVALIACAO_MINUTOS` = `180`) esperam a avaliação por 3 horas. O CRM usa o mesmo prazo por padrão. Depois
dele o toque é uma mensagem comum: abre atendimento e segue para a conversa.

Para que um toque tardio não chegue à IA, aumente a chave do CRM (por exemplo `1440`, 24 horas). Nesse caso a
automação precisa ignorar `respostaDeAvaliacao = true` também quando ela mesma já não tem avaliação pendente.

### O que o n8n precisa fazer antes de ligar a chave

1. Registrar o convite como no exemplo acima. Hoje ele chega sem `origemTipo` e sem `opcoes`, e o CRM não
   adivinha o convite pelo texto.
2. No fluxo de avaliação, continuar lendo a resposta e gravando a nota no atendimento finalizado. Não haverá
   mais o atendimento `EM_IA` extra: o passo que o finalizava precisa aceitar que não existe atendimento
   aberto (não chamar a finalização, ou tratar o `409` como sucesso).
3. No fluxo de conversa, ignorar a mensagem quando `respostaDeAvaliacao = true` (ou `status = "FINALIZADO"`).

## Usuário em mais de um setor (E255)

Desde a V148 uma pessoa pode estar em zero, um ou vários setores. **Nenhum campo, rota ou formato dos contratos
internos mudou**: `GET /internal/v1/atendentes/disponiveis`, `transferir-proximo-humano` e `aguardar-atendente`
respondem exatamente como antes. O que muda é quem entra em cada rodízio, e só com a capacidade `setores` ligada
(desligada, nada muda):

| Pedido | Quem participa |
|---|---|
| Com `setorId` (X) | Quem está em X, desde que X esteja ativo e receba da triagem (validado antes, como sempre). Os outros setores da pessoa não importam: quem está em Vendas e Diretoria participa do rodízio de Vendas. |
| Sem `setorId` (rodízio geral) | Quem não tem setor, ou tem ao menos um setor ativo que recebe da triagem. Só fica de fora quem tem setores e **todos** são "não recebe" ou inativos. Antes bastava um setor assim para sair: Vendas + Diretoria saía, agora participa. |
| Atendente vinculado | Vale se a pessoa está em um setor ativo que recebe da triagem; com `ia.distribuicao.setor_do_vinculo`, se está nesse setor. Os demais setores dela não anulam o vínculo. |

Ninguém aparece duas vezes em `disponiveis` por estar em vários setores (os filtros de setor usam `EXISTS`, não
junção). Férias seguem a mesma regra: o substituto cobre quem tem ao menos um setor que recebe, ou nenhum setor.

API de gestão (aditiva): `PUT /api/v1/usuarios/{id}/setores` com `{ "setorIds": [...] }` troca o conjunto inteiro
(lista vazia = nenhum). As respostas dos PUTs de setor ganharam `setorIds`. **Obsoleto**: `PUT /api/v1/usuarios/{id}/setor`
(continua funcionando: um setor vira o conjunto de um, `null` esvazia) e o campo singular `setorId` das respostas
(o primeiro por nome). `GET /api/v1/setores` segue devolvendo uma `atribuicoes` por par pessoa-setor.

## Catálogo de produtos para a IA (E258)

Duas rotas novas, só de leitura, em `/internal/v1/produtos`. Autenticação igual às demais: `X-Synapse-Token`
(papel SERVICO). Com a flag `automacao_produtos` desligada, as duas respondem **404** com
`codigo = "CATALOGO_CATALOGO_DESLIGADO"`: leia como "esta loja não tem catálogo" e siga sem produtos. Erros em
Problem Details (`application/problem+json`), com `codigo` estável.

### `GET /internal/v1/produtos/busca?q=<pergunta>&limite=10` — caminho principal

`q` obrigatório, até 300 caracteres (pode ser a pergunta do cliente como veio). `limite` de 1 a 20 (padrão 10).
Fora disso: **400** `CATALOGO_ENTRADA_INVALIDA`. Meta: < 150 ms.

A pergunta vira termos sem acento e sem palavras vazias ("você", "tem", "quero", "de"…). Primeiro entram os
produtos que têm **todos** os termos; se vierem menos que `limite`, completa com os que têm **algum** termo.
Ordem por `relevancia` (soma da semelhança de cada termo, +1,0 se `q` for exatamente o código, +0,3 se todos os
termos aparecem), depois nome. Só produtos ativos. Sem termo útil, `itens: []`.

```
GET /internal/v1/produtos/busca?q=voce%20tem%20furadeira%20de%20impacto%3F&limite=3
X-Synapse-Token: <token>
```

```json
{
  "colunas": [
    { "chave": "preco", "rotulo": "Preço", "tipo": "MOEDA" },
    { "chave": "descricao", "rotulo": "Descrição", "tipo": "TEXTO_LONGO" },
    { "chave": "voltagem", "rotulo": "Voltagem", "tipo": "LISTA" }
  ],
  "itens": [
    {
      "id": "6c1f7a52-2d0e-4f7b-9a43-3f1c9e0b1d22",
      "nome": "Furadeira de Impacto 500W",
      "codigo": "FUR-IMP",
      "valores": { "preco": 299.90, "descricao": "Mandril 13 mm", "voltagem": "220V" },
      "fotoUrl": "https://<storage>/catalogo/...-g.webp?X-Amz-Expires=3600&...",
      "relevancia": 2.3
    }
  ],
  "versaoCatalogo": "W/\"0e5b9c1d2a7f43b18c66\""
}
```

- `colunas` lista só as colunas ativas marcadas "visível para a IA"; `valores` traz só essas chaves (as vazias
  não aparecem). `nome` e `codigo` vêm sempre fora de `valores`. `codigo` pode ser `null`.
- `preco` (MOEDA) e `estoque` (NUMERO) chegam como número JSON; SIM_NAO como booleano; LISTA, TEXTO e URL como texto.
- `fotoUrl` só existe quando há foto pronta: link assinado da variante grande, válido por **1 hora**. Não guarde
  o link; peça de novo.
- `versaoCatalogo` muda a cada alteração de produto ou coluna; serve para invalidar cache do seu lado.

### `GET /internal/v1/produtos/ativos?desde=<cursor>&limite=500` — sincronização (opcional)

Para quem quiser manter uma cópia local. `limite` de 1 a 1.000 (padrão 500).

1. **Retrato**: chame sem `desde`. Vêm só os ativos, em páginas. Enquanto `fim = false`, chame de novo com
   `desde = proximo`.
2. **Incremental**: guarde o último `proximo` (ele nunca é `null`) e chame periodicamente com `desde = proximo`.
   Vêm os criados e alterados e, para quem foi desativado ou excluído, uma lápide `{"id": "...", "removido": true}`.

```
GET /internal/v1/produtos/ativos?limite=2
X-Synapse-Token: <token>
```

```json
{
  "colunas": [ { "chave": "preco", "rotulo": "Preço", "tipo": "MOEDA" } ],
  "itens": [
    { "id": "0b7d…", "nome": "Broca 8 mm", "codigo": "BR-8", "valores": { "preco": 12.5 },
      "atualizadoEm": "2026-12-20T13:02:11.481Z" },
    { "id": "4e21…", "nome": "Furadeira de Impacto 500W", "codigo": "FUR-IMP", "valores": { "preco": 299.9 },
      "fotoUrl": "https://…", "atualizadoEm": "2026-12-20T13:05:40.007Z" }
  ],
  "proximo": "STE3NjY…",
  "fim": false,
  "versaoCatalogo": "W/\"0e5b9c1d2a7f43b18c66\""
}
```

Incremental com uma lápide:

```json
{ "colunas": [...], "itens": [ { "id": "0b7d…", "removido": true } ], "proximo": "STE3NjY…", "fim": true,
  "versaoCatalogo": "W/\"77a0…\"" }
```

- **ETag / 304**: a resposta traz `ETag`. Mande o mesmo valor em `If-None-Match` na próxima chamada com o mesmo
  `desde` e `limite`; se nada mudou no catálogo, a resposta é **304** sem corpo.
- **Repetição na fronteira é esperada**: o cursor do incremental volta 1 segundo para cobrir relógios de réplicas
  diferentes. Grave por `id` (upsert), nunca por "acrescentar".
- O `proximo` é opaco: não monte nem interprete.

### Para o Dylan (n8n)

O caminho recomendado é só a busca: quando o cliente perguntar por produto, preço ou disponibilidade, chame
`GET /internal/v1/produtos/busca?q=<texto do cliente>&limite=10` e entregue `colunas` + `itens` ao modelo como
contexto ("estes são os produtos do catálogo que podem responder; use os rótulos de `colunas` para explicar os
valores; se `itens` vier vazio, diga que não encontrou e ofereça um atendente"). Se a resposta for **404**, a loja
não tem catálogo: siga o fluxo atual sem produtos. Mande a foto pelo `fotoUrl` só na hora (ele expira em 1 hora).
A sincronização (`/ativos`) só vale a pena se vocês quiserem cache próprio; nesse caso, faça upsert por `id`,
apague quando vier `removido: true` e, **se `colunas` mudar de uma chamada para outra, refaça o retrato**
(começando sem `desde`), porque valores de colunas novas ou que voltaram a ser visíveis não chegam no incremental.
