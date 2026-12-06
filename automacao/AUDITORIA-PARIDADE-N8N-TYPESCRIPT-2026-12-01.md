# Auditoria de paridade: n8n publicado e automacao TypeScript

Data: 01/12/2026, America/Sao_Paulo. Comparacao com a homologacao no commit
`a6db47d1` (TLS privado; o executor de conversa continua do `576c2889`).
Nao autoriza cutover, push, deploy, mutacao no n8n nem reenvio de eventos.

## Fonte e criterio

- Inventario consultado por GET na API do n8n dos tres ambientes: Estrutural (25 workflows, 18 ativos),
  Femina (18, 15 ativos) e homologacao (27). Nenhum export local do n8n foi usado como fonte.
- Para Estrutural e Femina, conferidos detalhes de cada workflow e inspecionados nos, referencias de
  subfluxo e comportamento dos caminhos principais. Nos ativos, a fonte e `activeVersion`, nao o
  rascunho do editor. Na entrada da Femina o rascunho diverge no no `fluxo teste`.
- `Parcial`: tem caminho runtime, mas nao preserva todo o comportamento. `Isolado`: tem codigo
  sem chamada no runtime de conversa. `Falta`: sem fluxo TypeScript equivalente na revisao.
  `Substituido`: responsabilidade coberta por outro contrato, sem copiar no por no.
- Ativo significa publicado, nao frequencia de uso nem evidencia de envios. A leitura estatica e os
  testes locais nao comprovam entrega real em cada provedor. Configuracao do CRM, prompts preenchidos
  em HML e dados operacionais de cada filho nao foram extraidos.

## P0: mensagens de 01/12 sem resposta em homologacao

- **Confirmado:** CRM registrou entradas de 08:44, 09:00, 09:06 e 09:08; nao ha novas linhas de
  **Conversa IA** no print. Consulta no n8n HML para `Q4LshQqfcloscgEV`: ultima entrada registrada
  30/11 as 17:11 BRT; nao ha registros desse fluxo no periodo da manha de 01/12.
- **Confirmado:** o proxy TLS chega a automacao, com `401 TOKEN_REPASSE_INVALIDO` no probe sem token.
  O POST `req-1s2` das 09:00:21 BRT retornou `202` e coincide com o teste de `#reset`. Nao
  foi correlacionado por ID de mensagem; o log anterior termina as 09:03:51 BRT e **nao** cobre
  os dois textos das 09:06 e 09:08.
- **Defeito de observabilidade:** `src/conversa/webhook.ts` devolve 202 mesmo quando o adaptador retorna
  zero mensagens, o numero nao corresponde exatamente a lista de teste ou o tipo fica fora do escopo.
  So se cria execucao quando o worker comeca (`src/conversa/runtime.ts`); 202 sem registro tambem pode
  indicar fila sem consumo ou job deduplicado. O atendimento fora de EM_IA e avaliado no worker, por isso
  **sozinho nao explica** a falta de uma linha nova. A causa exata dessas duas mensagens nao esta provada.
- **Diagnostico:** buscar POST pelo caminho `/internal/v1/conversa/eventos` e correlacionar reqId/status
  em 12:06 e 12:08 UTC. Sem POST, ler backend/outbox de repasse no mesmo periodo. Com 202 sem rodada,
  conferir lista efetiva, telefone efetivamente normalizado, nome de instancia, `fromMe`, timestamp/JID
  Evolution e estado da fila `conversa-agente-texto`. Preservar todos os numeros de teste autorizados.
  Instrumentar resultado da entrada (enfileirado, deduplicado, sem mensagem normalizada, fora da lista,
  tipo ignorado e erro) sem logar texto, telefone, token ou JSON bruto.
- **Router:** execucao anterior `ia_956803c2-2bf7-8ef8-8af2-9ea87a192360` parou em
  `INTENCAO_NAO_RECONHECIDA`. O TypeScript so aceita `DUVIDA_INSTITUCIONAL` ou
  `TRIAGEM_OU_TRANSFERENCIA`. Conferir o prompt no painel e formalizar a saida da classificacao;
  nao transferir por fallback quando a intencao for ambigua. Isso e separado do 202 sem execucao.

## Estrutural: jornada de conversa

| Workflow da API | Cobertura na homologacao | O que falta ou difere |
|---|---|---|
| EV-00 Entrada `FNCKnkLKsvU2qMKL` | Parcial: entrada pelo CRM, autenticacao do repasse, adaptadores e fila por mensagem | Portar roteamento de avaliacao pendente, recusa de follow-up, midia, buffer e encaminhamento apos agregacao. A assinatura original do provedor fica no CRM; nao duplicar endpoint direto. Caminho copy/teste legado nao e requisito do TypeScript. |
| EV-01 Orquestrador `ifYNV5emHaYerNHC` | Parcial: atendimento por ID externo, guarda EM_IA, FAQ e equipe remotas, prompts no painel, router/triagem/institucional separados, memoria, reserva e registro de texto | **P0: `#reset`**. A versao ativa segue `Mensagem e reset?` → `Resetar memoria Postgres` → `Preparar resposta para envio`, limpando memoria e enviando confirmacao. No TS, `MemoriaAgente.resetar` existe, mas `turno-webhook.ts` ignora todo comando `#`. Faltam tambem `#sair` com equipe (limpeza da memoria e follow-up, encerramento/desvinculo e lista), digitando, foto na primeira entrada, contexto completo de horario/equipe/triagem, gatilho de transferencia declarada com validacao e paridade da sessao/historico. Nao autorizar transferencia a partir de qualquer frase gerada. |
| EV-02 FAQ `jWXxbeR7g2PIkelX` | Substituido no caminho de conversa por FAQ ativa do CRM | Validar paridade de categorizacao/horario: o n8n usava tambem o identificador `nome`; a API atual devolve pergunta e resposta. |
| EV-03 Transferencia `nglTw6N8vO6Pddr7` | Parcial: rodizio, destino disponivel, lista e clique, aviso configuravel e lembrete no CRM | Validar lista, clique, indisponibilidade e lembrete ponta a ponta. Faltam telemetria do fluxo, resumo/contexto operacional da transferencia e tratamento completo de disponibilidade fora do horario (inclui destino offline especifico, nao habilitado no TS). A opcao `Outros` atrelada a uma pessoa nao deve virar padrao para os filhos. |
| EV-08 Avaliacao `tKAG5YpkDxzb2gPn` | Isolado: decisao basica da resposta | Faltam gatilho de finalizacao, toggle, envio de botoes, estado pendente Redis por lead/telefone, validacao e registro de nota, agradecimento, encerramento sem nota e limpeza do estado. Entrada TS hoje nao despacha o clique de avaliacao. |
| EV-12 Busca ID `4ZCtNxasGfd6O1uG` | Substituido para repasse TypeScript por consulta exata de mensagem recebida e guarda EM_IA | O caminho legado por telefone/lead (incluindo alternativa de formato do telefone) nao equivale a essa consulta; os consumidores que nao nascem de um webhook devem resolver seu proprio atendimento. |
| EV-13 Midias `nksMZg1fZma1w3A5` | Implementado localmente no agente: download por provedor, transcricao, descricao e extracao PDF | Validar comportamento real de cada provedor e erros em HML. Video e OCR ficam fora. |
| EV-14 Fotos `coJzT7iKvN6AIol5` | Falta | Faltam busca/atualizacao/remocao da foto, chamada no primeiro contato e lote noturno com cursor; checar o que o CRM ja cobre nativamente antes de copiar chamadas legadas. |
| EV-16 Buffer `9X5hZh0dr34H5vDl` | Implementado localmente: janela de 10 s, lote por atendimento com reserva atomica no Redis | Validar Evolution com varias mensagens, outra conversa simultanea, redelivery e entrada durante processamento em HML. A V16 foi preservada, mas a tabela nao e usada pelo novo buffer. |

Atualizacao local de EV-01/02/03: o horario estruturado usa as chaves
`alerta.horario_cliente.*` ja publicadas pelo CRM e tem precedencia sobre a FAQ.
O expediente entra no contexto da triagem. Sem equipe online, a automacao usa
o aviso configurado; fora do expediente, com historico e sem escolha nominal
valida, nao transfere automaticamente. O nome explicito fora do expediente
e resolvido pelo contrato interno de atendentes do CRM, sem aliases ou
destinos especiais por cliente. Depois da atribuicao confirmada, a automacao
tenta criar o lembrete cinco minutos apos a proxima abertura. Testado com
contratos simulados; validar o lembrete real na HML antes de dar baixa.

## Estrutural: rotinas, suporte e testes

| Workflow da API | Cobertura e pendencias |
|---|---|
| EV-05 Resumo `K56hk1tbNXRAatMM` (ativo) | Falta executor equivalente: resumo manual/CRM, corte canonico, classificacao, preenchimento de lead e nascimento, etapas, reserva, estados e callbacks. Foi adiado na conversa inicial, mas faz parte do inventario. |
| EV-06 Follow-up `NTMZ14d3pNNuo2o0` (inativo no n8n) | Ha executor TS agendado com regras, reserva, comprovante, registro e encerramento. A recusa recebida e a reabertura do ciclo ainda nao estao conectadas a entrada de conversa TypeScript. Nao reativar o legado por causa desta auditoria. |
| EV-07 Fidelizacao/festivas `DvzVmajWrUIlDSGG` (inativo no n8n) | Ha executor TS para aniversario, festivas e fidelizacao, com deduplicacao e provedores. Pendente paridade por categoria, janela, templates Meta e conciliacao de falhas em cada filho; nao confundir com a reativacao 90 dias da Femina. |
| EV-11 JWT `GvCXzv5l0xHEZeCk` (ativo) | Nao copiar atualizacao de credencial do n8n. Rotas internas TS ja usam token de servico; cliente de login por sessao existe para caminhos publicos que precisarem dele. |
| EV-15 Limpeza `Z2J19flWC576eg79` (ativo) | Falta rotina equivalente que cancela follow-ups nao enviados no fim do expediente, pela janela da FAQ. Encerramento pos-envio do executor nao e a mesma operacao. |
| EV-17 JEV `IcjNpu2EcuacreAM` (ativo) | Implementado localmente: cursor, reserva por nova entrada do cliente, historico do CRM, criterios editaveis e atualizacao idempotente. Falta publicar, configurar e validar o corte no ambiente escolhido. Veja [EV-17](FUNIL-EV17.md). |
| EV-99 Erros `BKwxF1hPZufgsJnk` (ativo) | Parcial: painel de rodadas e logs com codigos. Falta paridade do tratamento central, especialmente recusas antes da fila e falhas por fase/provedor do webhook. |
| EV-09 `11jt3laOLT4REqg7`, EV-10 `MZKBEbScSoN7gcb7` | Reservados, inativos, sem jornada definida. |
| Copies: `uVhIKUyw3czlhuIB`, `8twV2VG6RyqpULui`, `qzB23Yfr6HiCbF3e`, `O83GXc4CTRjXj02R`, `V0pOklD4K8biXt2O`, `QJzvVGiwCB9vVQUT`, `E1m0KSlmiUCLJTmD` | Inventariados; nao migrar duplicatas de teste. Cobrir o comportamento compartilhado e testar pelo isolamento da homologacao. |

## Femina: jornada e agenda

| Workflow da API | Cobertura na homologacao | O que falta ou difere |
|---|---|---|
| Clinica Femina `cDvBa01PsPYIkJmm` | Parcial na normalizacao Z-API; runtime so inicia em AGENTE_IA | **P0: reset externo antes do modulo**, busca/selecao do atendimento, devolucao para IA quando cabivel, limpeza de estado e confirmacao. Ligar modo CHATBOT_DETERMINISTICO, deduplicacao compativel e encaminhamento ao modulo principal. |
| Modulo principal `E6bnCcnLmAF8PMTg` (170 nos) | Isolado: menu inicial, CPF e partes Darwin | Faltam ligar estado persistido e retomada; validacao e gravacao de dados antes de transferir; menus globais, respostas rapidas, convenios, profissionais, especialidades e busca de paciente; midias; tratamento de erros repetidos e intervencao humana; localizacao e encerramento; recusa de follow-up e liberacao em nova interacao. Falta a jornada completa de confirmar/cancelar/remarcar, inclusive espera persistida gerada por lembrete, resposta ambigua, acao em atendimento humano, supressao de reenvio e espelhamento do resultado no CRM. |
| Envio `z30aPm8PjyNOpKRs` | Parcial: apesar do nome legado, usa Z-API. TS tem modulos de texto e lista e botoes no follow-up | Falta ligar o contrato completo de envio no chatbot, com botoes de resposta, validacao de atendimento, comprovante e espelhamento por tipo. Testar entrega real sem depender do nome do workflow. |
| Handoff `muepVEluvNPJPbhd` | Parcial: existe transferencia generica da triagem IA | Falta ligar ao chatbot, regra configuravel de destino de cirurgia, rodizio e limpeza dos follow-ups depois da transferencia. Nao copiar ID de pessoa para o codigo compartilhado. |
| Horarios `WqzKZ5ovkeTmfOLv` | Isolado: consulta por dia no cliente Darwin | Falta jornada de busca dos dois dias, avanco de datas, limites e tentativas do subfluxo. |
| Criacao `uLlW0F5gEIiN8mcB` + pos-agendamento `pKUOvhIAcmv2V2YH` | Isolado: criacao para paciente identificado e modulo de pos-agendamento | Faltam fluxo completo de cadastro do paciente, selecao de convenio/procedimento, gravacao local e CPF, ponte para handoff e validacao integrada. |
| Confirmar `gDoiHzuSf8JcE4YY` | Falta rotina conectada | Buscar pendencia, validar, confirmar no Darwin e aplicar resultado ao estado, agenda e atendimento. |
| Cancelar `g3wWQ9hfYHC56SnJ` | Falta rotina conectada | Buscar elegivel, validar cancelamento no Darwin, persistir localmente e registrar no CRM. |
| Atualizar `Ogej3trWyNZMrDzx` | Isolado: operacao de remarcacao no adaptador | Ligar jornada; validar disponibilidade imediatamente antes de atualizar e espelhar o resultado local. |
| Checar `9qq67boOqcswoLZo` + sincronizar `TCYbVM9E8wsYzIhW` | Falta | Reconciliar estado local e Darwin e marcar cancelamento detectado. Checagem publicada; agendador de sincronizacao inativo. |

## Femina: mensagens proativas e auxiliares

| Workflow da API | Cobertura e pendencias |
|---|---|
| Envio de lembretes `sZWRND9YS6wnhSaV` (ativo) | Falta executor TypeScript de agenda. Portar ramos 72h/24h, publicos com CPF, janela e elegibilidade Darwin, textos do CRM, cursores, limites e cadencia, deduplicacao e comprovante, rodizio 72h quando habilitado e estado de espera consumido pelo chatbot. Isso nao e a rotina generica de mensagens sistematicas. |
| Reativacao `qzGAvHmIyAabMfHo` (ativo) | Falta paridade do fluxo dedicado: publico inativo de 90 dias, mensagem configurada, verificacao por lead, registro de sucesso/falha e intervalo entre envios. Existe fidelizacao TS, mas nao foi comprovado que cobre esses criterios. |
| Follow-up `aKmYgITO0HpAyZsX` (inativo) | Ha executor unificado em TS; validar janela/criterios Z-API e ligar recusa/retomada do ciclo na entrada TypeScript. |
| JWT `aCKJVhA9LzHDQOTF` (ativo) | Usar credenciais com escopo do CRM, sem reimplementar escrita de credencial no n8n. Validar sessao dos caminhos que exigirem API publica. |
| Modulo principal copy `ve0Ex75DfXFVpdL8`, diagnostico `XQPQsVgu0UA3aZR0` | Copy publicado no caminho de teste; nao portar separadamente. Diagnostico inativo, sem jornada de cliente. |

## Detalhe de paridade: avaliacao pendente (EV-00 e EV-08)

No EV-00 ativo, depois de interpretar a entrada e antes do buffer, o node
`Buscar avaliacao pendente no Redis` busca o convite pelo WhatsApp. O node
`Resposta de avaliacao pendente?` valida o JSON e o campo `iniciado_em`. A chave
existir nao basta: idade negativa, data invalida ou idade igual/superior a
180 minutos nao qualificam a entrada. Ela segue pelo caminho normal.

Dentro da janela, o EV-00 despacha a entrada para o EV-08, sem passar pelo router
da IA. Um botao valido vira nota para o atendimento e atendente do convite, nao
do atendimento atual. Texto livre na janela encerra sem nota; o EV-08 envia o
aviso correspondente e limpa a pendencia. O caminho com nota registra a
avaliacao, agradece e limpa as chaves por WhatsApp e por lead.

Para portar: persistir o convite somente apos o aceite do envio, isolar por
instancia/provedor, validar a idade e o botao, proteger contra duplicidade e
registrar o desfecho no painel. Sem convite valido, a conversa segue normalmente.
O tratamento deve vir antes da guarda `EM_IA`, pois o convite pertence a um
atendimento que ja foi finalizado.

Avanco de 03/12/2026 (local, pendente de HML): webhook de finalizacao, convite
via reserva proativa `AVALIACAO`, pendencia em PostgreSQL (V15) e resposta antes
da IA estao ligados. O executor grava a nota no atendimento original pela API
do CRM. A finalizacao feita por `#sair` ou pela recusa de follow-up nao envia
pesquisa. Veja [configuracao e casos de homologacao](AVALIACAO-FOLLOWUP-HML.md).

No EV-00 publicado da Estrutural, a recusa faz opt-out persistente por lead e
encerra o atendimento. O TypeScript reconhece os IDs do comprovante do envio
de follow-up e nao encerra um atendimento diferente do original. Nova
interacao muda o ciclo normal, mas nao revoga um opt-out existente.

## Detalhe de paridade: comandos

- `automacao.comando_reset` (print do CRM): o CRM ja usa esse literal para devolver
  atendimentos abertos para IA na entrada. Nao duplicar essa transicao no TS.
  Reconhecimento, limpeza da memoria e confirmacao validados em HML em 03/12/2026.
- `#sair` na Estrutural: no caminho com equipe, o EV-01 confere o literal sem
  distinguir maiusculas, limpa a memoria da sessao, cancela follow-ups ainda
  nao enviados, desvincula o responsavel do lead, pede ao EV-03 outra lista e
  finaliza o atendimento anterior. Nao ha resposta extra do modelo.
- A versao TS usa a finalizacao idempotente do CRM, que libera o responsavel
  atual do lead sem apagar o dono do historico. A lista de `#sair` abre uma
  pendencia no PostgreSQL da automacao, sem Redis ou TTL; a escolha so altera
  um atendimento novo e elegivel do mesmo lead. A lista normal nao muda.
  Envio, encerramento do antigo e clique com transferencia ao segundo atendente
  validados em HML. A limpeza interna nao foi inspecionada nos prints.

## Ordem recomendada

1. **P0**: rastrear recebimento 202 -> fila -> painel e corrigir contrato do router; confirmar ida e volta
   de texto sem alterar provedor junto com o teste.
2. **P0**: tratar `#reset` por modo/filho, fora do modelo. Testar limpeza da sessao certa, repeticao
   do mesmo evento e confirmacao so depois da operacao. Preservar semanticas diferentes do reset e do `#sair`.
3. **P1**: concluir entrada comum (buffer, midias, cliques, avaliacao e recusa), validar transferencia
   e completar o chatbot da Femina com suas dependencias Darwin.
4. **P1/P2**: rotinas proativas da Femina e fluxos auxiliares da Estrutural, com validacao por filho.
   So substituir o destino legado de um fluxo depois de passar seus testes de paridade em homologacao.
