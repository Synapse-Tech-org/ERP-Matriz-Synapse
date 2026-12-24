# Prompt E241 — Fila de nova tentativa: endpoint `aguardar-atendente` (adaptar o PR #384)

Número: E241 provisório; confirme o próximo livre em `docs/prompts/`.
Executor: Codex.
Origem: reunião com a Fêmina (09/12). Substitui o E237 v1 (fila automática dentro do `transferir-proximo-humano`) e o E237 v2 (transferir para atendente offline). Nenhum dos dois deve ser executado.
Base: o PR #384 (branch `claude/fila-aguardando-humano-automacao-583c4d`, head `b33b6fd`) já tem a tabela, o job, as travas e o selo. A tarefa é adaptar esse trabalho, não refazer.
Produção: Estrutural, Fêmina e Disbrel rodam a mesma imagem. A chave nasce desligada. Com ela desligada, nada muda em nenhuma instância.
Proibido: deploy, Dokploy/VPS, segredo em chat ou repositório, mesclar, marcar PR como pronto.

## 0. Protocolo anti-alucinação (igual ao E229 §0)

* Todo nome só entra no código ou no relatório se você achou por `git grep`/leitura nesta sessão. Cite `arquivo:linha`.
* Rotule: `verificado (arquivo:linha)`, `inferido` ou `não verificado`.
* CI verde só com número do run. Não edite teste existente para passar.

## 1. Decisão da reunião (não mudar)

* O `POST /internal/v1/atendimentos/{id}/transferir-proximo-humano` fica exatamente como está na branch de teste: sem 202, sem campo novo, sem fila dentro dele. O comportamento dele com a chave desligada ou ligada é o mesmo de hoje.
* Endpoint novo e separado: a automação chama `POST /internal/v1/atendimentos/{id}/aguardar-atendente` só quando a transferência devolveu 409 com `motivo = SEM_ATENDENTE_ONLINE`.
* O CRM guarda o atendimento numa fila e ele mesmo tenta a transferência de novo depois. A automação não faz retry.

## 2. Regra de cirurgia (crítica — não pode mudar nem quebrar)

Fatos (verifique e cite):

* Na Fêmina, a atendente de cirurgia fica fora do rodízio por desenho (`disponibilidade_atendente_ia.disponivel_para_ia = false`). A automação transfere os casos de cirurgia direto para ela pelo destino explícito: `POST /internal/v1/atendimentos/{id}/transferir` com `atendenteId`, que usa `TransferirAtendimentoDaAutomacaoUseCase.executar(atendimentoId, atendenteId)` e não exige presença.
* Por isso, cirurgia nunca gera o 409 e nunca entra na fila.

O que a implementação tem que garantir, cada item com teste próprio:

1. A fila só usa o rodízio. A nova tentativa chama o mesmo caminho de `executarNoSetor`: vinculado elegível, depois rodízio, estratégia ativa, setor, presença e bloqueio de gestão. Um atendente com `disponivel_para_ia = false` nunca recebe pela fila, mesmo sendo o único online.
2. Vinculado fora do rodízio não recebe pela fila. Se o lead já foi atendido pela atendente de cirurgia (vínculo), e o atendimento novo cai na fila pelo rodízio geral, ela não é escolhida, porque `disponivelPorId` exige `disponivel_para_ia`. Prove com teste.
3. Transferência explícita tira da fila na hora. Se um atendimento está na fila e é transferido pelo destino explícito (`/transferir` com `atendenteId`), o item sai da fila na mesma transação (`motivo_saida = ATENDIMENTO_MUDOU`) e nunca mais é tocado pelo job. Vale também para transferência manual, assumir, finalizar e devolver para a IA.
4. O endpoint `/transferir` (destino explícito) não muda em nada além do item 3: mesmas validações, respostas e eventos.
5. Não altere `disponivel_para_ia` de ninguém, nem a consulta do rodízio.

## 3. O que já existe no PR #384 (revalide lendo a branch)

* Migration `V137__fila_aguardando_humano.sql`: chave `ia.distribuicao.fila_aguardando_humano` (`BOOLEAN`, `'false'`); tabela `fila_aguardando_humano` com índice único parcial (um ativo por atendimento), índice FIFO, RLS, grants e `motivo_saida` `DISTRIBUIDO`, `ATENDIMENTO_MUDOU` ou `CANCELADO`.
* Classes: `DistribuirFilaAguardandoHumanoUseCase`, `FilaAguardandoHumanoRepositorio(Jdbc)`, `AgendadorDaFilaAguardandoHumano`, `RodadaDaFila`, `ResultadoDaDistribuicao`, `LeituraDaFilaAguardandoHumano`, `MotivoSaidaDaFila`.
* Mudanças em `TransferirAtendimentoDaAutomacaoUseCase`, `ComandosAutomacaoUseCase` e `TransferenciaAutomacaoInternalController`.
* Selo, filtro e toggle no frontend; `FilaAguardandoHumanoIT`.

Leia o PR inteiro antes e liste o que fica, o que muda e o que sai.

## 4. O que fazer

### 4.1 Base e migration

* Crie uma branch nova a partir de `origin/codex/frontend-automacao-hml` atualizada (hoje `1fa9d00`), por exemplo `feat/fila-aguardar-atendente`. Traga o trabalho do PR #384 por cherry-pick ou reaplicando, e resolva os conflitos.
* Migration: a branch de teste vai hoje até a V136, então a V137 está livre. Revalide na hora do PR. Se a numeração mudou, renomeie; não reaproveite número ocupado.

### 4.2 Remover a fila de dentro do `transferir-proximo-humano`

* Desfaça no `transferir-proximo-humano` tudo o que o PR #384 mudou: o 202, `primeiraVez` e o enfileiramento automático.
* Prove com teste de contrato (`internal-v1-snapshot.json`) que a resposta do endpoint, com a chave ligada e desligada, é idêntica à da branch base.

### 4.3 Endpoint novo

`POST /internal/v1/atendimentos/{id}/aguardar-atendente`, no mesmo controller dos comandos de transferência da automação:

* Autenticação e idempotência iguais às dos outros comandos internos: `X-Synapse-Token`, `Idempotency-Key` obrigatória; a mesma chave devolve a mesma resposta.
* Corpo opcional `{ "setorId": "<uuid>" }`, com a mesma validação de setor do `transferir-proximo-humano`. O setor é guardado no item.
* Chave desligada: 409 com `motivo = FUNCIONALIDADE_DESABILITADA`, sem gravar nada. Siga o padrão de `InformacoesDoChatbotInternalController`.
* Atendimento inexistente: 404.
* Atendimento que não está `EM_IA` ou que já tem atendente: 409 com `motivo = ATENDIMENTO_NAO_AGUARDA` (nome a confirmar no padrão do projeto). Isso cobre o caso de cirurgia já transferida.
* Antes de enfileirar, dentro do mesmo lock de distribuição (`bloquearDistribuicaoDaAutomacao()`), tenta o rodízio uma vez. Se agora houver alguém, transfere e responde `{ "resultado": "TRANSFERIDO", "atendenteId", ... }`. Isso evita a corrida entre o 409 e esta chamada.
* Sem ninguém: grava o item (FIFO) e responde 202 com `{ "resultado": "AGUARDANDO", "atendimentoId", "aguardandoDesde", "primeiraVez" }`.
  * Repetição (outra `Idempotency-Key`) para um atendimento já na fila: 202 com `primeiraVez: false` e o mesmo `aguardandoDesde`; não duplica.
* Documentação: OpenAPI e o inventário do contrato `/internal/v1` em `docs/`.

### 4.4 Nova tentativa (job)

* Mantenha o job do PR #384 (rodada FIFO, `FOR UPDATE SKIP LOCKED`, lock de distribuição, uma transação por item, pula os demais itens do mesmo setor quando um não acha destino).
* Intervalo configurável por propriedade com valor padrão de 120 segundos (decisão pendente da Fêmina; 2 minutos é o padrão sugerido). Mantenha também a tentativa imediata quando a presença de alguém muda (listener de `PresencaDoUsuarioAlterada`, depois do commit, assíncrono).
* Revalidação por item: se o atendimento não está mais `EM_IA` ou já tem atendente, o item fecha com `ATENDIMENTO_MUDOU` sem transferir. Essa revalidação continua mesmo com o item 2.3, como segunda proteção.
* Sem limite de espera (decisão pendente). Deixe o código pronto para um limite futuro, sem implementar.
* Log com o marcador `[FILA_AGUARDANDO_ATENDENTE]` em entrar, distribuir, sair e rodada sem destino. Só IDs e tempo de espera, sem dado do paciente.

### 4.5 Saída imediata da fila (item 2.3)

* No caso de uso canônico de transferência e nos de assumir, finalizar e devolver para a IA, feche o item ativo do atendimento na mesma transação da mudança, com `ATENDIMENTO_MUDOU`.
* A distribuição feita pela própria fila fecha com `DISTRIBUIDO` e não pode ser fechada duas vezes.
* Se esses casos de uso já publicam um evento de mudança de atendimento dentro da transação, use-o. Senão, chame o repositório da fila diretamente e justifique.

### 4.6 Frontend

* Mantenha do PR #384 o selo "Aguardando atendente · há X min", o filtro e o toggle da chave na tela de Automação. Ajuste os textos para "Aguardando atendente" e o texto de ajuda do toggle para o comportamento novo: a automação coloca na fila e o CRM tenta de novo.
* Tudo visível só com a chave ligada. Prove que a listagem não piorou: `EXPLAIN (ANALYZE, BUFFERS)` antes e depois, como no E225.

## 5. Testes (integração, além dos que o PR #384 já tem e continuam valendo)

* `transferir-proximo-humano` idêntico ao da base, com a chave ligada e desligada (snapshot de contrato).
* `aguardar-atendente`: chave desligada → 409 `FUNCIONALIDADE_DESABILITADA`, nada gravado; alguém ficou online entre o 409 e a chamada → `TRANSFERIDO`; ninguém online → 202 com `primeiraVez: true`; repetição → 202 com `primeiraVez: false` e o mesmo `aguardandoDesde`; mesma `Idempotency-Key` → mesma resposta; atendimento já com atendente ou fora de `EM_IA` → 409; setor inválido → recusado como no `transferir-proximo-humano`.
* Job: ninguém online → nada muda; alguém fica online → recebe o mais antigo, `DISTRIBUIDO`; duas rodadas simultâneas → nenhuma transferência dupla; setor respeitado; estratégia menor carga e sequencial; fim de pausa de gestão sem evento → distribui na rodada periódica.
* Cirurgia (§2): (a) atendente com `disponivel_para_ia = false`, online e sozinha → a fila não transfere para ela; (b) lead vinculado a ela, atendimento na fila do rodízio geral → ela não é escolhida; (c) item na fila + transferência explícita para ela → item fechado na mesma transação, e o job nunca o toca; (d) a transferência explícita continua funcionando com ela offline e com a chave ligada ou desligada.
* Saídas: finalizar, assumir, transferir manualmente e devolver para a IA fecham o item na hora.
* Componentes: selo, filtro, toggle.
* `clean verify`, typecheck, lint, build. CI do PR com número do run.

## 6. Entrega

* PR em rascunho com base em `codex/frontend-automacao-hml`.
* Commits separados: trazer o PR #384; remover a fila do `transferir-proximo-humano`; endpoint novo; saída imediata; frontend; documentação.
* O PR #384 fica sem merge. No relatório, recomende fechá-lo e cite o PR novo.
* Observação para o operador: a Fêmina só recebe a mudança quando ela chegar à imagem que a Fêmina roda (promoção da branch de teste para a `main`, ou troca de tag, que é decisão do responsável). Depois do deploy, ligar `ia.distribuicao.fila_aguardando_humano` na Fêmina só depois que o n8n tratar o endpoint novo.

## 7. Relatório final

* Branch, hash, PR, run do CI, número da migration e a tag `br-<sha>` depois do merge na branch de teste.
* Tabela "fica / muda / sai" do PR #384.
* JSON de exemplo de `aguardar-atendente` nos quatro casos: desabilitado, transferido, aguardando e repetição.
* Prova dos quatro testes de cirurgia, com `arquivo:linha`.
* `EXPLAIN` da listagem, antes e depois.
* O que ficou sem prova.
* Texto curto para o Dylan: quando chamar o endpoint novo (só no 409 com `SEM_ATENDENTE_ONLINE`); o corpo, com o mesmo `setorId` da transferência; mandar o aviso ao paciente só com `primeiraVez: true`; não fazer retry; cirurgia continua pelo `/transferir` com `atendenteId`, sem nenhuma mudança.
