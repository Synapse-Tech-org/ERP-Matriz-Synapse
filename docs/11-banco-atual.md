# 11. Banco de Dados — Estado Atual

Documentação do schema **como está implementado**, extraída das migrations Flyway. Diferente do `03-modelo-dados-postgres.md`, que é o documento de *projeto* — onde os dois divergirem, este vence.

**Código:** 148 migrations, de V1 a V150 (V100 e V137 não existem) · 108 tabelas (incluindo a partição default) · 18 tipos enumerados · índices de regra e otimização · políticas RLS por domínio
**Última migration disponível:** `V150__catalogo_de_produtos.sql` (o estado aplicado é específico de cada instância)

---

## 1. Histórico de migrations

| Migration | Conteúdo |
|---|---|
| `V1__extensoes_e_tipos` | `pg_trgm` + 16 ENUMs |
| `V2__equipe` | `usuario`, `avaliacao`, rotinas, disponibilidade para IA, horários |
| `V3__configuracao_base` | `canal`, `canal_credencial`, `etapa_atendimento` |
| `V4__crm_core` | `lead`, `tag`, `lead_tag`, `lembrete`, `mensagem_programada`, `mensagem_rapida`, `evento_timeline`, `preferencia_usuario`, `arquivo_banco` |
| `V5__atendimento` | `atendimento`, `mensagem` (particionada) + funções de partição |
| `V6__campanhas` | `filtro_modular`, `campanha`, `campanha_mensagem`, `campanha_mensagem_metrica` |
| `V7__automacao_config` | `configuracao_automacao`, regras, festivas, resumo IA, telemetria |
| `V8__chat_interno` | conversa, participante, mensagem |
| `V9__infra_transversal` | `audit_log`, `feature_flag`, `outbox_evento` |
| `V10__indices` | Índices de otimização (os de regra de negócio ficam com suas tabelas) |
| `V11__refresh_token` | Sessão revogável |
| `V12__rls_isolamento_lead` | Políticas RLS nas 4 tabelas sensíveis |
| `V13__role_da_aplicacao` | Role `synapse_app` sem privilégio de dono |
| `V14__lead_ultima_interacao` | Coluna denormalizada para `semRetornoDias` |
| `V15__entrega_pendente_e_falhou` | `PENDENTE` e `FALHOU` no ciclo de entrega |
| `V16__outbox_e_webhook` | Retry da outbox + `webhook_entrada` |
| `V17__webhook_payload_texto` | `payload` de JSONB → **TEXT** (reverificação de HMAC) |
| `V18__campos_customizados` | `campo_customizado` + `lead.dados_customizados` |
| `V19__mensagem_rapida_chave_case_insensitive` | Unicidade de palavra-chave sem diferenciar maiúsculas/minúsculas |
| `V20__ator_estruturado_timeline` | `evento_timeline.ator_id` + `dados` JSONB |
| `V21__resultado_etapa` | ENUM `resultado_etapa`, coluna em etapa e unicidade parcial de `GANHO` |
| `V22__indice_historico_etapa` | Índice `(tipo, criado_em)` para métricas e início explícito do histórico de transições |
| `V23__janela_alerta_cliente` | janela de alerta do cliente |
| `V24__telefone_canonico` | telefone canônico e restrições de formato |
| `V25__leitura_atendimento` | marca de leitura do atendimento |
| `V26__telefone_com_ddi_padrao` | normalização padrão com DDI |
| `V27__duracao_maxima_gravacao_audio` | limite configurável de gravação de áudio |
| `V28__senha_alterada_em` | controle do primeiro acesso/troca de senha |
| `V29__idempotencia_mensagens_automacao` | idempotência estreita para mensagens da Automação |
| `V30__mensagens_interativas` | campos de mensagens interativas |
| `V31__idempotencia_mensagens_recebidas` | idempotência de mensagens recebidas |
| `V32__idempotencia_comandos_automacao` | idempotência de comandos internos |
| `V33__recurso_preenchimento_automatico_ia` | feature de preenchimento automático da IA |
| `V34__backfill_disponibilidade_ia` | backfill de disponibilidade para IA |
| `V35__linhas_singleton_da_automacao` | linhas singleton de configuração |
| `V36__participacao_e_pedidos_de_entrada` | participação em atendimento e pedidos de entrada |
| `V37__chat_interno_leitura_e_rls` | `lido_ate`, índice temporal e RLS do chat interno |
| `V38__comando_reset_da_automacao` | comando de reset da Automação |
| `V39__perfil_de_usuario` | campos do perfil do usuário |
| `V40__foto_de_usuario` | foto de usuário |
| `V41__leitura_atendimento_por_usuario` | `atendimento_leitura`, leitura isolada por usuário e RLS |
| `V42__feedbacks_de_usuarios` | `feedback_usuario` e ENUM `tipo_feedback` |
| `V43__avaliacao_unica_por_atendimento` | UK `atendimento_id` + índice `criado_em` em `avaliacao` |
| `V44__reserva_webhook_avaliacao` | reserva/lease da intenção de avaliação na outbox |
| `V45__reacoes_de_mensagem` | `mensagem_reacao` (FK composta da partição) e `chat_interno_mensagem_reacao` (RLS de participação) |
| `V46__referencia_e_id_externo_de_mensagem` | `mensagem_id_externo` (wamid) e `mensagem_referencia` (citação/encaminhamento) |
| `V47__lead_codigo` | `lead.codigo VARCHAR(20)`, CHECK somente dígitos, nullable |
| `V48__foto_de_perfil_do_lead` | `lead.foto_referencia`, `lead.foto_hash`, `lead.foto_atualizada_em` |
| `V49__modo_de_transferencia` | parâmetro de modo de transferência da Automação |
| `V50__telefone_nono_digito` | funde os pares com/sem nono dígito e normaliza `lead.telefone`; cria `app_telefone_com_ddi`, `app_telefone_canonico` e `app_telefone_fora_da_regra` |
| `V51__backfill_disponibilidade_ia_subgestor` | disponibilidade de IA para subgestor |
| `V52__erro_entrega_da_mensagem` | motivo de erro de entrega da mensagem |
| `V53__ultima_mensagem_do_lead_em` | última mensagem denormalizada do lead |
| `V54__grupos_chat_interno` | grupos e participação do chat interno |
| `V55__toggle_avaliacao_atendimento` | feature toggle da avaliação |
| `V56__escala_avaliacao_0_a_10` | escala de avaliação de 0 a 10 |
| `V57__video_na_mensagem` | tipo de mensagem de vídeo |
| `V58__endereco_de_envio_do_provedor` | endereço usado pelo provedor no envio |
| `V59__rls_finalizado_visivel_a_atendentes` | visibilidade RLS de finalizados |
| `V60__rls_agenda_colaborativa` | visibilidade colaborativa da Agenda |
| `V61__add_localizacao_tipo_mensagem` | tipo de mensagem de localização |
| `V62__marca_da_instancia` | configuração da marca por instância |
| `V63__identidade_da_marca` | identidade persistida da marca |
| `V64__idempotencia_envio_manual` | chave de idempotência do envio manual |
| `V65__acoes_mensagens_chat_interno` | ações e tombstones do chat interno |
| `V66__edicao_mensagens_chat_interno` | edição textual no chat interno |
| `V67__backoff_webhook_entrada` | `proxima_tentativa_em` e índice da fila de entrada para retentativas duráveis com backoff |
| `V68__ev05_resumo_e_preenchimento` | Marcos de atualização do resumo/preenchimento automático e intervalos configuráveis do EV-05 |
| `V69__versao_eventos_atendimento` | sequência monotônica `atendimento.versao_evento` e função técnica estreita para eventos canônicos |
| `V70__finalizacao_automatica_por_inatividade` | parâmetro `atendimento.finalizar_apos_horas` (24 horas por padrão, faixa 1–720) para o scheduler de atendimentos humanos inativos |
| `V71__estrategia_distribuicao_ia` | parâmetro BOOLEAN `ia.distribuicao.sequencial`; false preserva menor carga, true habilita rodízio por recência |
| `V72__toggle_finalizacao_automatica` | parâmetro BOOLEAN `atendimento.finalizar_inativos.habilitado`; false por padrão, opt-in por instância para o scheduler de inatividade |
| `V73__normalizar_prefixo_discagem_leads` | remove trunk `0`/operadora `0XX` de telefones BR por comprimento, funde importados sem conversa com o gêmeo que tem conversa e reporta ambiguidades; é imutável e só executada pelo runner controlado, nunca no boot normal |
| `V74__configuracao_fidelizacao_aniversario` | adiciona título e ícone às datas festivas e cria a configuração de aniversário; os registros festivos continuam sendo cadastrados dinamicamente |
| `V75__solicitacoes_resumo_ia` | ciclo idempotente das solicitações assíncronas de resumo por IA |
| `V76__idempotencia_midia_chat_interno` | reserva idempotente por participante/conversa/payload para upload de mídia sem duplicar arquivo, mensagem ou evento |
| `V77__remover_checkpoint_runner_v73` | remove a tabela operacional temporária após a execução controlada da V73 |
| `V78__convites_de_atendimento` | convite como pedido de entrada; um convite pendente por atendimento e destinatário |
| `V79__comando_reset_geral_da_automacao` | parâmetro `automacao.comando_reset_geral` (também zera etapa e resumo do lead) |
| `V80__idempotencia_comandos_automacao_lead` | `comando_automacao_lead_idempotencia` |
| `V81__contato_compartilhado_e_descartes_de_webhook` | tipo de mensagem `CONTATO` e registro de itens descartados em `webhook_entrada` |
| `V82__reacao_do_cliente` | `mensagem_reacao_cliente`, separada da reação do usuário do CRM |
| `V83__gestao_permissoes` | `permissao_politica`, perfis, exceções por usuário e histórico |
| `V84__reserva_de_envio_da_automacao` | `envio_automacao_reserva`: reserva atômica antes do envio pela Automação |
| `V85__origem_e_reserva_proativa_da_automacao` | `mensagem_origem_automacao`, `envio_proativo_reserva` e chaves `automacao_proativa.*` |
| `V86__origem_da_participacao` | origem em `atendimento_participante` (participação consentida ou não) |
| `V87__convite_pendente_somente_leitura_e_vigente` | RLS: convite pendente só lê, e só enquanto vigente |
| `V88__precificacao_meta_observada` | `meta_precificacao_entrada` e `meta_precificacao_observada` |
| `V89__gestao_consulta_leitura_do_responsavel` | RLS: gestão lê a posição de leitura do responsável |
| `V90__outbox_despachado_em` | `outbox_evento.despachado_em`: despacho sem resultado não é reenviado |
| `V91__campanha_template_em_massa` | `campanha_template*`, `campanha_envio_dia`, `contato_optout` e chaves `campanhas.*` |
| `V92__papel_operador` | valor `OPERADOR` em `papel_usuario` |
| `V93__permissoes_e_rls_operador` | permissões e RLS do operador |
| `V94__finalizacao_em_massa` | `finalizacao_em_massa`, itens, avisos e limites configuráveis |
| `V95__foto_do_grupo_do_chat_interno` | criador e foto do grupo em `chat_interno_conversa` |
| `V96__encaminhamento_do_chat_interno_ao_cliente` | `chat_interno_encaminhamento_cliente` |
| `V97__resultado_comercial_do_atendimento` | resultado comercial no ciclo do atendimento |
| `V98__presenca_historico` | `presenca_historico` e linha de disponibilidade para todos |
| `V99__presenca_automatica_chave` | chave `presenca.automatica`, desligada |
| `V101__informacoes_do_chatbot_no_historico` | `atendimento_informacao_chatbot` e flag `informacoes_chatbot_historico`, desligada |
| `V102__resultado_comercial_da_automacao` | a Automação pode registrar o resultado comercial |
| `V103__setores` | `setor`, `usuario_setor` e flag `setores`, desligada |
| `V104__distribuicao_vinculo_e_chaves` | `lead_atendente_vinculado` e três chaves `ia.distribuicao.*`, desligadas |
| `V105__responsavel_do_ciclo_de_resumo_ia` | responsável do ciclo em `solicitacao_resumo_ia` |
| `V106__limite_painel_operacional` | `atendimentos.limite_sem_resposta_minutos` |
| `V107__usuarios_de_teste` | conta de teste em `usuario`, fora dos números da equipe |
| `V108__cancelamentos_flag` | flag `cancelamentos`, desligada |
| `V109__registros_cancelamento_agendamento` | `cancelamento_agendamento` |
| `V110__marcador_de_template_na_mensagem` | `mensagem.envio_de_template` |
| `V111__acesso_a_clientes` | RLS: negação adicional de acesso a clientes pela permissão da Gestão |
| `V112__correlacao_de_mensagem_por_canal` | `mensagem_correlacao_canal` |
| `V113__transicao_explicita_de_canal` | `canal_transicao`, `canal_transicao_programada` e `atendimento_rota_canal` |
| `V114__leitura_autorizada_de_correlacao_para_citacao` | RLS: leitura da correlação de mensagem já visível |
| `V115__cache_foto_do_lead_por_canal` | `lead_foto_captura` |
| `V116__dados_cliente_ficha_flag` | flag `dados_cliente_ficha`, desligada |
| `V117__coleta_nps_pos_atendimento` | NPS em `avaliacao` e chaves `avaliacao_atendimento.nps_*`, desligado |
| `V118__mensagens_rapidas_gerais` | `mensagem_rapida.geral` |
| `V119__exclusao_reversivel_de_lembrete` | exclusão lógica de `lembrete` |
| `V120__respostas_de_feedback` | resposta em `feedback_usuario` |
| `V121__anexo_de_feedback` | anexo de imagem em `feedback_usuario` |
| `V122__observacoes_de_consultas` | flag `variante_clinica`, desligada, e `clinica.observacoes_consultas` |
| `V123__configuracao_da_regua_clinica` | `clinica.regua_consultas` |
| `V124__agenda_de_agendamentos` | `agendamento`, um horário de início por profissional |
| `V125__flags_abas_atendimentos` | flags `atendimentos_aba_interno` e `atendimentos_finalizados_so_no_menu`, desligadas |
| `V126__configuracoes_gerais_fim_do_expediente` | `finalizacao_fim_expediente_execucao` e chaves da finalização no fim do expediente, desligada |
| `V127__parametros_mensagens_sistematicas` | chaves `sistematicas.*` e `fidelizacao.excluir_finalizados` |
| `V128__presenca_operacional_gestao` | `presenca_gestao_historico` e ajuste temporário de presença |
| `V129__conteudo_do_agente` | `ia.faq` e `automacao.mensagens_sistema` |
| `V130__banco_de_arquivos` | flag `banco_arquivos`, desligada, e validação em `arquivo_banco` |
| `V131__formatos_de_anexo_no_banco_de_arquivos` | mais formatos aceitos em `arquivo_banco` |
| `V132__pastas_dinamicas_do_banco_de_arquivos` | `pasta_arquivo_banco` |
| `V133__habilitacao_da_saudacao_ia` | `ia.saudacao.habilitada`, desligada |
| `V134__parametros_distribuicao_da_ia` | `ia.distribuicao.por_setor` e `ia.distribuicao.fora_expediente`, desligadas |
| `V135__classificacao_do_funil_chaves` | chaves `funil.classificacao.*`, desligada |
| `V136__descricao_da_etapa` | descrição "quando usar" em `etapa_atendimento` |
| `V138__telefonia_ramal_do_usuario` | `ramal_do_usuario` e flag `telefonia`, desligada |
| `V139__fila_aguardando_humano` | `fila_aguardando_humano` e chave `ia.distribuicao.fila_aguardando_humano`, desligada |
| `V140__ferias_e_substituto` | `ferias_usuario`, `substituto_em_ferias` e histórico; cria a extensão `btree_gist` |
| `V141__preferencia_do_atendimento_por_usuario` | `atendimento_preferencia_usuario`: não lida, fixado e silenciado |
| `V142__resposta_de_avaliacao_no_finalizado` | chave `atendimento.resposta_avaliacao_no_finalizado`, desligada |
| `V143__janela_da_resposta_de_avaliacao` | `atendimento.resposta_avaliacao_janela_minutos` (180, faixa 1–1440) |
| `V144__limite_diario_do_resumo` | `resumo.limite_diario` (0). A tela trata 0 como sem limite; a automação trata como limite atingido |
| `V145__opcoes_da_lista_e_perfil_da_ia` | chaves `ia.distribuicao.lista.*` e `ia.perfil.*`; grava `ia.distribuicao.ferias_substituicao = true`, que o código não lê mais |
| `V146__setor_da_preferencia_de_atendente` | `ia.distribuicao.setor_do_vinculo` |
| `V147__status_em_massa` | flag `gestao.status_em_massa`, desligada, e autor em `presenca_historico` |
| `V148__usuario_em_varios_setores` | remove `ux_usuario_setor_usuario`: um usuário pode ter vários setores |
| `V149__campo_customizado_desativavel` | `campo_customizado.ativo` |
| `V150__catalogo_de_produtos` | `produto*`, `catalogo_estado` e flag `automacao_produtos`, desligada |

> `pgcrypto` foi removida na E01b — Postgres 13+ tem `gen_random_uuid()` nativo. **As extensões exigidas são `pg_trgm` (V1) e `btree_gist` (V140).**

### Configuração de finalização automática

`configuracao_automacao.atendimento.finalizar_apos_horas` é uma configuração de negócio editável
por instância. A V70 cria a linha em instalações existentes sem sobrescrever valor já ajustado;
o valor inicial é 24 horas, com faixa validada de 1 a 720 horas. O job consulta a linha a cada
rodada e considera a última mensagem de qualquer lado do atendimento, usando `iniciado_em` como
fallback quando não há mensagem. Apenas `EM_ATENDIMENTO` entra na varredura; `EM_IA` permanece na
fila de Potenciais.

O parâmetro `configuracao_automacao.atendimento.finalizar_inativos.habilitado` é a trava por
instância criada na V72. Ele usa o tipo `BOOLEAN` já suportado pelo schema e pelo CRUD e nasce
`false` em todas as instâncias. O scheduler lê a chave em cada rodada: ausente ou `false` é um
estado normal, sem seleção de candidatos e sem alerta; somente `true` habilita o uso do limiar
acima. Assim, ligar ou desligar a finalização exige apenas alterar o valor da configuração, sem
redeploy. O limiar de 24 horas continua separado e não é o liga/desliga.

---

## 2. Tipos enumerados

| Tipo | Valores |
|---|---|
| `papel_usuario` | ATENDENTE, SUBGESTOR, GESTOR, ADMINISTRADOR, OPERADOR (V92) |
| `status_presenca` | ONLINE, AUSENTE, OFFLINE |
| `status_basico_lead` | IA, EM_ATENDIMENTO, FINALIZADO |
| `status_atendimento` | EM_IA, EM_ATENDIMENTO, FINALIZADO |
| `remetente_tipo` | LEAD, ATENDENTE, SISTEMA, IA |
| `tipo_mensagem` | TEXTO, AUDIO, IMAGEM, DOCUMENTO, BOTOES, LISTA, SISTEMA, VIDEO, LOCALIZACAO, CONTATO |
| `status_entrega` | PENDENTE, ENVIADO, ENTREGUE, LIDO, FALHOU |
| `status_lembrete` | PENDENTE, CONCLUIDO |
| `status_msg_prog` | AGENDADA, ENVIADA, CANCELADA |
| `status_campanha` | RASCUNHO, ATIVA, PAUSADA, ENCERRADA |
| `contexto_filtro` | ATENDIMENTOS, AGENDA, CAMPANHA |
| `tipo_rotina` | PLANTAO, FECHADO |
| `dia_semana` | SEG…DOM |
| `origem_evento` | SISTEMA, AUTOMACAO, USUARIO |
| `gatilho_resumo` | A_CADA_X_MENSAGENS, AO_FINALIZAR, AMBOS |
| `tipo_conversa_chat` | DIRETA, GRUPO |
| `resultado_etapa` | EM_ANDAMENTO, GANHO, PERDIDO |
| `tipo_feedback` | SUGESTAO, ERRO |

---

## 3. Tabelas por domínio

### 3.1 Equipe

**`usuario`** — `id`, `nome`, `email` (UK), `senha_hash`, `papel`, `status_presenca`, `ativo`, `criado_em`, `senha_alterada_em` (V28, E29 — `NULL` = senha provisória, nunca trocada pelo dono)
**`refresh_token`** — `id`, `usuario_id`, `token_hash` (UK, SHA-256), `familia`, `expira_em`, `revogado_em`, `criado_em`
**`avaliacao`** — `id`, `atendimento_id` (UK), `atendente_id`, `nota` (CHECK 0–10 desde a V56), campos de NPS (V117), `comentario`, `criado_em`
**`horario_trabalho`** — `id`, `aplicavel_a`, `dia_semana`, `inicio`, `fim` (CHECK `fim > inicio`)
**`rotina_disponibilidade`** / **`rotina_disponibilidade_atendente`** — plantão e fechado por dia
**`disponibilidade_atendente_ia`** — `atendente_id` (PK), `disponivel_para_ia`, `atualizado_em`
**`setor`** / **`usuario_setor`** (V103; vários setores por usuário desde a V148)
**`presenca_historico`** (V98) / **`presenca_gestao_historico`** (V128) — mudanças de presença e ajustes da gestão
**`ferias_usuario`** / **`substituto_em_ferias`** / **`substituto_em_ferias_historico`** (V140) — períodos sem sobreposição por usuário
**`permissao_politica`**, **`permissao_perfil`**, **`permissao_perfil_item`**, **`permissao_usuario`**, **`permissao_usuario_excecao`**, **`permissao_historico`** (V83) — ver `docs/47-gestao-permissoes.md`
**`ramal_do_usuario`** (V138) — ramal da telefonia

### 3.2 Configuração base

**`canal`** — `id`, `nome` (UK), `tipo`, `ativo`
**`canal_credencial`** — `id`, `canal_id`, `numero`, `identificador_externo`, `token_ref`, `ativo`, `vigente_desde`, `vigente_ate`

> `token_ref` é **referência** ao secret manager, nunca o token.
> `idx_canal_credencial_ativa` (único parcial `WHERE ativo`) garante no banco uma credencial ativa por canal.

**`etapa_atendimento`** — `id`, `nome`, `ordem` (UK), `cor_visual`, `resultado` (`EM_ANDAMENTO` por default; no máximo uma `GANHO` por índice único parcial)

### 3.3 CRM Core

**`lead`** — 25 colunas:

`id`, `nome`, `foto_url`, `telefone`, `email`, `cpf`, `empresa`, **`codigo`** (V47, somente dígitos), `localizacao`, `canal_origem_id`, `status_basico`, `etapa_atendimento_id`, `atendente_responsavel_id`, `notas`, `resumo_ia`, `num_atendimentos`, `num_mensagens`, `criado_em`, **`ultima_interacao_em`** (V14), **`dados_customizados`** JSONB (V18), **`foto_referencia`**, **`foto_hash`**, **`foto_atualizada_em`** (V48), **`resumo_ia_atualizado_em`** e **`preenchimento_automatico_avaliado_em`** (V68)

> Contadores e `ultima_interacao_em` são **denormalizados**, escritos na mesma transação que registra mensagem/atendimento. `ultima_interacao_em` usa `GREATEST` para não retroceder em reentrega de webhook.
> `notas`, `resumo_ia` e `dados_customizados` **nunca entram em projeção de listagem**.
> `codigo` entra no card da lista de Atendimentos (`leadCodigo` na inbox). **Não** entra em `LeadResumo` (Agenda). Sem unique e sem índice de busca — o campo não é critério de filtro.
> Constraint `lead_codigo_somente_digitos`: `NULL` ou `^[0-9]+$`. A aplicação normaliza string vazia para `NULL` (`CodigoDoLead`).
> `telefone` é canônico desde a V24/V26 (somente dígitos, com DDI) e, desde a V50, inclui o **nono dígito** de celular brasileiro. Desde a V73, um prefixo de discagem nacional é removido somente quando, após o trunk `0` ou a operadora `0XX`, restam 10 ou 11 dígitos. Prefixos de serviço `0300`, `0400`, `0500`, `0800` e `0900`, entradas ambíguas e números de outros países ficam intactos para revisão. A regra vive em `TelefoneCanonico` (domínio) e em `app_telefone_canonico(entrada, ddi_padrao)` (SQL); `TelefoneNonoDigitoIT` reprova o build se as duas divergirem. `ux_lead_telefone` (único parcial) continua sendo a identidade de contato.

**`tag`** · **`lead_tag`** · **`lembrete`** · **`mensagem_programada`** · **`mensagem_rapida`** · **`evento_timeline`** (append-only; `ator_id` identifica quem executou e `dados` JSONB guarda, em `ETAPA_ALTERADA`, etapas anterior/nova e `responsavel_id` comercial) · **`preferencia_usuario`** · **`arquivo_banco`**

**`campo_customizado`** (V18) — `chave` (PK, CHECK de identificador seguro), `rotulo`, `tipo` (CHECK), `opcoes`, `obrigatorio`, `filtravel`, `ordem`, `ativo` (V149)

**`arquivo_banco`** e **`pasta_arquivo_banco`** (V130 a V132) — banco de arquivos, atrás da flag `banco_arquivos`
**`agendamento`** (V124) e **`cancelamento_agendamento`** (V109) — agenda de consultas e cancelamentos recebidos por API
**`lead_atendente_vinculado`** (V104) e **`lead_foto_captura`** (V115)

### 3.4 Atendimento

**`atendimento`** — `id`, `lead_id`, `canal_id`, `canal_credencial_id`, `atendente_id`, `status`, `iniciado_em`, `finalizado_em`, `versao_evento` (V69, ordem monotônica por ciclo)

**`mensagem`** — **particionada por `RANGE (enviado_em)`**, PK composta `(id, enviado_em)`:

`id`, `atendimento_id`, `remetente_tipo`, `remetente_id`, `tipo`, `conteudo`, `midia_url`, `midia_metadados`, `status_entrega`, `enviado_em`

Partições geridas por função, com janela relativa a `now()` — **não** há partições literais no SQL. Existe `mensagem_default` como rede de segurança de último recurso, com alarme diário se receber qualquer linha.

Tabelas ligadas ao atendimento: `atendimento_participante`, `pedido_entrada_atendimento`, `atendimento_informacao_chatbot` (V101), `atendimento_rota_canal` (V113), `atendimento_preferencia_usuario` (V141), `fila_aguardando_humano` (V139), `finalizacao_em_massa*` (V94) e `finalizacao_fim_expediente_execucao` (V126).

Tabelas ligadas à mensagem: `mensagem_reacao`, `mensagem_reacao_cliente` (V82), `mensagem_correlacao_canal` (V112), `mensagem_origem_automacao` (V85) e as reservas de idempotência.

### 3.5 Campanhas

Em uso: `campanha_template`, `campanha_template_destinatario`, `campanha_template_dia`, `campanha_envio_dia` e `contato_optout` (V91).
Modelo original da V6, sem uso: `campanha`, `campanha_mensagem`, `campanha_mensagem_metrica`. `filtro_modular` guarda critérios em JSONB com índice GIN.

### 3.6 Automação — configuração

`configuracao_automacao` (chave-valor tipado com faixa min/max), `regra_follow_up`, `regra_fidelizacao`, `mensagem_festiva` (com título e ícone dinâmicos desde V74), `configuracao_resumo_ia` (singleton), `status_automacao_telemetria` (singleton). A chave `ia.distribuicao.sequencial` é BOOLEAN e controla a ordem do rodízio da IA sem redeploy.

Reservas e solicitações: `solicitacao_resumo_ia` (V75), `envio_automacao_reserva` (V84), `envio_proativo_reserva` (V85), `comando_automacao_idempotencia` e `comando_automacao_lead_idempotencia`.

Catálogo de produtos (V150, flag `automacao_produtos`): `produto`, `produto_coluna`, `produto_imagem`, `produto_importacao`, `produto_importacao_recusa`, `produto_exportacao`, `produto_acao_em_massa`, `produto_evento`, `produto_fonte` e `catalogo_estado`. Desenho em [`automacao/e258-catalogo-de-produtos.md`](./automacao/e258-catalogo-de-produtos.md).

### 3.7 Chat interno *(E44/E80/E86 — texto, mídia e entrada pela equipe)*

`chat_interno_conversa`, `chat_interno_participante` (com `lido_ate`), `chat_interno_mensagem` e `chat_interno_mensagem_reacao`. A V37 aplica RLS por participação e mantém o índice temporal da V10 de forma idempotente; a V45 protege as reações pelo mesmo recorte. A função booleana de participação usa a role `synapse_chat_rls` (NOLOGIN/BYPASSRLS) apenas para evitar recursão da própria política; a aplicação continua assumindo `synapse_app`.

### 3.8 Infraestrutura transversal

**`audit_log`** — `id` BIGINT identity, `ator_id`, `ator_tipo`, `acao`, `entidade_tipo`, `entidade_id`, `lead_id`, `dados_antes`, `dados_depois`, `ip`, `criado_em`
**`feature_flag`** — `chave` (PK), `habilitado`, `descricao`
**`outbox_evento`** — `id`, `tipo`, `payload`, `criado_em`, `publicado_em`, `tentativas`, `proxima_tentativa_em`, `ultimo_erro`, `avaliacao_reserva_id` (V44)
**`webhook_entrada`** — `id_externo` (PK, idempotência), `provedor`, **`payload` TEXT** (V17 — byte a byte, para reverificar HMAC), `recebido_em`, `processado_em`, `tentativas`, `proxima_tentativa_em` (V67), `ultimo_erro`, `esgotado_em`

**`atendimento_leitura`** (V41) — leitura por usuário, em vez de compartilhar o legado
`atendimento.lido_ate`. A V89 permite que gestor/subgestor/administrador consultem a linha
de leitura do responsável, mas a escrita continua limitada à própria linha. No cartão,
`naoLidas` soma mensagens do lead de todos os ciclos: para gestão com responsável, usa a
leitura do responsável exibido (do ciclo ativo, quando existir); para atendente/participante
ou atendimento sem responsável, usa a leitura pessoal. Após transferência, o novo responsável
não herda a posição do anterior, inclusive nos ciclos históricos. A contagem das abas mede
cartões por visão, não mensagens não lidas. **`feedback_usuario`** (V42) guarda feedbacks administrativos.
**`mensagem_id_externo`** e **`mensagem_referencia`** (V46) mantêm, respectivamente, o
`wamid` e a citação de resposta/encaminhamento sem depender da mensagem de origem.

---

## 4. Segurança no banco

### 4.1 Row-Level Security

Nasceu na V12 em **`lead`**, **`atendimento`**, **`lembrete`** e **`mensagem_programada`**, com `FORCE ROW LEVEL SECURITY`. Hoje cobre também as tabelas do chat interno, `atendimento_leitura`, `atendimento_preferencia_usuario`, `atendimento_informacao_chatbot`, `atendimento_rota_canal`, `fila_aguardando_humano`, `mensagem_correlacao_canal`, `finalizacao_em_massa*`, `campanha_template*`, `campanha_envio_dia`, `contato_optout`, `agendamento`, `cancelamento_agendamento`, `lead_foto_captura`, `solicitacao_resumo_ia` e `feedback_usuario`. O catálogo de produtos não usa RLS: a autorização fica nos casos de uso.

Cada transação executa, antes de qualquer consulta:

```sql
SET LOCAL ROLE synapse_app;      -- role sem privilégio de dono (V13)
SET LOCAL app.usuario_id = '…';
SET LOCAL app.papel      = '…';
```

> **`SET LOCAL ROLE` é o que faz a proteção funcionar.** Dono de tabela ignora RLS; superusuário ignora inclusive com `FORCE`. Sem a troca de role, as políticas existem e ninguém está protegido.

| Contexto | Comportamento |
|---|---|
| Requisição autenticada | Conforme papel |
| Serviço (fila, jobs, outbox, migrations) | Vê tudo |
| Sem contexto | **Zero linhas** — falha fechado |

`lembrete` e `mensagem_programada` são mais restritivos que `lead`: não têm o escape de "lead em IA", porque são pessoais (`RN-CRM-04`).

### 4.2 Funções auxiliares

`app_usuario_id()`, `app_papel()`, `app_e_servico()`, `app_enxerga_todos_os_leads()`

---

## 5. Funções de manutenção

| Função | Papel |
|---|---|
| `criar_particao_mensagem(data)` | Cria a partição do mês |
| `garantir_particoes_mensagem(n)` | Garante n meses à frente (chamada com 3) |
| `particoes_mensagem_faltantes()` | Usada pela verificação de boot — **a aplicação não sobe sem partição do mês corrente e do próximo** |
| `mensagens_na_particao_default()` | Alarme se a rede de segurança receber linha |
| `outbox_esgotadas()` | Alarme de eventos que estouraram o retry |

---

## 6. Índices notáveis

**Regra de negócio (não são otimização):**

- `idx_canal_credencial_ativa` — único parcial, uma credencial ativa por canal
- `idx_etapa_ordem` — único, ordem do funil
- `idx_msg_rapida_atendente_chave` — único, palavra-chave por atendente, só nas pessoais
- `idx_msg_rapida_geral_chave` — único, palavra-chave das mensagens gerais (V118)
- `uq_fila_aguardando_humano_ativa` — único parcial, um item ativo por atendimento (V139)

**Busca e filtro:**

- `idx_lead_nome_trgm` — GIN trigram, busca por nome (`ILIKE '%…%'`)
- `idx_lead_dados_customizados` — GIN, campos customizados
- `idx_filtro_criterios` — GIN, árvore de critérios

**Parciais** (menores e mais rápidos): `idx_lead_status_basico`, `idx_msg_prog_envio`, `idx_outbox_pendente`, `idx_outbox_a_publicar`, `idx_webhook_a_processar`, `idx_refresh_token_familia_ativa`, `idx_usuario_papel`

**BRIN:** `idx_audit_criado_em` — barato para dados append-only cronológicos

---

## 7. Pré-requisitos de ambiente

Verificar **antes** do primeiro deploy (ver `docs/10` §2):

1. **`pg_trgm` e `btree_gist` disponíveis.** Exigem privilégio elevado; em Postgres gerenciado podem precisar ser habilitadas fora da migration, ou a V1 e a V140 falham.
2. **Usuário das migrations pode `CREATE ROLE`** e conceder `synapse_app` a si mesmo. Se o usuário das migrations for diferente do da aplicação, o `GRANT` vai para o errado e **o RLS deixa de funcionar** — faça um teste de fumaça logando como atendente.
3. **Pool em modo transaction** se usar PgBouncer. O RLS depende de `SET LOCAL`; `SET` de sessão vazaria contexto entre usuários.
4. **Partições cobertas.** O boot falha se faltar a do mês corrente ou próximo — por desenho.

---

## 8. Multi-tenancy

**Não existe `tenant_id` em nenhuma tabela.** O modelo é instância isolada por cliente: deploy e banco próprios por filho, isolamento físico.

O RLS aqui é **entre atendentes do mesmo cliente**, não entre clientes.

Extensibilidade por filho vive em `lead.dados_customizados` + `campo_customizado` — **nunca** em coluna nova específica do ramo do cliente.
