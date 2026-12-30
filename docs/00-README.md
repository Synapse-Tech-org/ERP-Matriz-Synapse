# Documentação do Synapse CRM

Índice geral. Cada linha diz o que o documento cobre e se ele ainda vale.

- **Vigente:** descreve o sistema de hoje ou um procedimento em uso.
- **Histórico:** registro de uma data. Não use como descrição do estado atual.

Quando um documento e o código divergirem, o código vence.

**Números repetidos.** Os números 24, 44, 46, 47, 48, 51, 61, 64, 71, 72 e 73 têm mais de um arquivo. Eles não foram renumerados porque o código cita os documentos pelo número. Use o nome completo do arquivo, como aparece abaixo.

## Comece por aqui

| Documento | O que cobre | Situação |
|---|---|---|
| [`13-estado-do-projeto.md`](./13-estado-do-projeto.md) | Retrato atual: linhas de código, módulos e chaves por instância | Vigente |
| [`14-pendencias-de-funcionalidade.md`](./14-pendencias-de-funcionalidade.md) | O que ainda falta no produto | Vigente |
| [`AGENTS.md`](../AGENTS.md) | Regras do repositório: arquitetura, proibições, testes e commits | Vigente |
| [`README.md`](../README.md) | Ambiente local, variáveis, deploy e CI | Vigente |

## Arquitetura e banco

| Documento | O que cobre | Situação |
|---|---|---|
| [`01-arquitetura-geral.md`](./01-arquitetura-geral.md) | Stack, módulos e estratégia de tempo real | Vigente |
| [`02-modelo-dominio-classes.md`](./02-modelo-dominio-classes.md) | Classes do domínio na primeira versão; não cobre os módulos novos | Vigente |
| [`03-modelo-dados-postgres.md`](./03-modelo-dados-postgres.md) | Modelo de projeto do banco; o `11` vence quando divergirem | Histórico |
| [`04-adrs-e-api.md`](./04-adrs-e-api.md) | Decisões de arquitetura e contrato da API | Vigente |
| [`05-rastreabilidade-requisitos.md`](./05-rastreabilidade-requisitos.md) | Requisitos e onde cada um foi implementado | Vigente |
| [`06-analise-consolidada-e-padroes.md`](./06-analise-consolidada-e-padroes.md) | Análise dos requisitos e padrões de projeto | Vigente |
| [`07-base-pai-multitenancy.md`](./07-base-pai-multitenancy.md) | Base PAI: uma instância por cliente, sem fork | Vigente |
| [`11-banco-atual.md`](./11-banco-atual.md) | Schema como está nas migrations, até a V150 | Vigente |
| [`12-diagramas-banco.md`](./12-diagramas-banco.md) | Diagramas do banco até a V47 | Histórico |
| [`graphify-piloto.md`](./graphify-piloto.md) | Grafo do código para investigar dependências | Vigente |

## Operação e deploy

| Documento | O que cobre | Situação |
|---|---|---|
| [`10-infraestrutura-deploy.md`](./10-infraestrutura-deploy.md) | Hospedagem e requisitos do ambiente | Vigente |
| [`15-operacao-watchdog-externo.md`](./15-operacao-watchdog-externo.md) | Monitor externo de `/health/critical` | Vigente |
| [`18-runbook-pendencias-operacionais.md`](./18-runbook-pendencias-operacionais.md) | Runbook geral de operação | Vigente |
| [`80-sentry.md`](./80-sentry.md) | Captura de erros no Sentry: o que vai, o que não vai, ligar e testar | Vigente |
| [`39-runbook-consistencia-envio-atendimento.md`](./39-runbook-consistencia-envio-atendimento.md) | Diagnóstico de um envio sem reenviar mensagem | Vigente |
| [`41-runbook-upgrade-controlado-v73.md`](./41-runbook-upgrade-controlado-v73.md) | Execução controlada da V73 | Vigente |
| [`48-habilitar-data-nascimento-estrutural.md`](./48-habilitar-data-nascimento-estrutural.md) | Habilitar `data_nascimento` na ficha | Vigente |
| [`71-paginas-de-erro-e-indisponibilidade.md`](./71-paginas-de-erro-e-indisponibilidade.md) | Páginas de erro e limites de disponibilidade | Vigente |
| [`75-usuarios-de-teste.md`](./75-usuarios-de-teste.md) | Contas de teste fora dos números da equipe | Vigente |

## Automação e contrato interno

| Documento | O que cobre | Situação |
|---|---|---|
| [`16-acesso-da-automacao.md`](./16-acesso-da-automacao.md) | Como a automação acessa o CRM | Vigente |
| [`19-variaveis-da-automacao.md`](./19-variaveis-da-automacao.md) | Variáveis dos workflows do n8n | Vigente |
| [`21-entrega-contratos-internos-automacao.md`](./21-entrega-contratos-internos-automacao.md) | Contratos de `/internal/v1` | Vigente |
| [`25-runbook-ev05.md`](./25-runbook-ev05.md) | Diagnóstico do resumo (EV-05) pelo n8n | Vigente |
| [`35-runbook-webhook-avaliacao.md`](./35-runbook-webhook-avaliacao.md) | Avaliação após o encerramento | Vigente |
| [`49-diagnostico-automacao-duplicidade.md`](./49-diagnostico-automacao-duplicidade.md) | Diagnóstico de mensagens repetidas | Histórico |
| [`50-envio-unico-da-automacao.md`](./50-envio-unico-da-automacao.md) | Reserva de envio único da automação | Vigente |
| [`51-origem-e-frequencia-das-mensagens-automaticas.md`](./51-origem-e-frequencia-das-mensagens-automaticas.md) | Origem e limite das mensagens automáticas | Vigente |
| [`62-investigacao-409-proximo-humano-fmna.md`](./62-investigacao-409-proximo-humano-fmna.md) | Investigação do 409 sem atendente online | Histórico |
| [`69-informacoes-do-chatbot-no-historico.md`](./69-informacoes-do-chatbot-no-historico.md) | Card com o que o chatbot coletou | Vigente |
| [`79-ferias-e-substituto.md`](./79-ferias-e-substituto.md) | Férias e substituto. Desde a V145 as férias valem sempre | Vigente |
| [`contrato-conteudo-agente.md`](./contrato-conteudo-agente.md) | FAQ e mensagens do sistema lidas pela automação | Vigente |
| [`automacao/e248-automacao-v2.md`](./automacao/e248-automacao-v2.md) | Reorganização da tela Automação | Vigente |
| [`automacao/e250-automacao-mockup.md`](./automacao/e250-automacao-mockup.md) | Abas atuais da Automação e opções da lista | Vigente |
| [`automacao/e258-catalogo-de-produtos.md`](./automacao/e258-catalogo-de-produtos.md) | Catálogo de produtos | Vigente |
| [`automacao/e258-medicoes.md`](./automacao/e258-medicoes.md) | Medições de busca do catálogo | Histórico |
| [`automacao/e258-medicoes-importacao.md`](./automacao/e258-medicoes-importacao.md) | Medições de importação do catálogo | Histórico |
| [`n8n/README.md`](./n8n/README.md) | Workflows e SQL do n8n | Vigente |
| [`n8n/agendamentos.md`](./n8n/agendamentos.md) | Agendamentos no n8n | Vigente |
| [`n8n/cancelamentos-crm.md`](./n8n/cancelamentos-crm.md) | Envio de cancelamentos ao CRM | Vigente |
| [`n8n/filtro-de-grupo.md`](./n8n/filtro-de-grupo.md) | Filtro de mensagens de grupo no n8n | Vigente |
| [`automacao/README.md`](../automacao/README.md) | Serviço de automação em TypeScript | Vigente |

## Canais de WhatsApp

| Documento | O que cobre | Situação |
|---|---|---|
| [`23-contrato-foto-de-perfil-do-lead.md`](./23-contrato-foto-de-perfil-do-lead.md) | Contrato da foto de perfil do lead | Vigente |
| [`37-contrato-uazapi.md`](./37-contrato-uazapi.md) | Contrato da UazAPI, que não é o fornecedor contratado | Histórico |
| [`38-contrato-uzapi-autotic.md`](./38-contrato-uzapi-autotic.md) | Contrato da Uzapi/Autotic | Vigente |
| [`44-paridade-whatsapp-auditoria-e-plano.md`](./44-paridade-whatsapp-auditoria-e-plano.md) | Lacunas em relação ao WhatsApp e plano | Vigente |
| [`47-investigacao-midia-documento-410-uzapi.md`](./47-investigacao-midia-documento-410-uzapi.md) | Documentos com HTTP 410 na Uzapi | Histórico |
| [`48-templates-gestao-auditoria.md`](./48-templates-gestao-auditoria.md) | Auditoria da gestão de templates | Histórico |
| [`51-impacto-cobranca-meta-2026-10.md`](./51-impacto-cobranca-meta-2026-10.md) | Cobrança da Meta a partir de 01/10/2026 | Histórico |
| [`52-auditoria-recebimento-de-midias-uzapi.md`](./52-auditoria-recebimento-de-midias-uzapi.md) | Recebimento de mídias pela Uzapi | Histórico |
| [`58-status-entrega-uzapi.md`](./58-status-entrega-uzapi.md) | Status de entrega na Uzapi | Histórico |
| [`61-restricao-numeros-whatsapp.md`](./61-restricao-numeros-whatsapp.md) | Restrição de números por instância | Vigente |
| [`integracoes/evolution-api/provisionamento.md`](./integracoes/evolution-api/provisionamento.md) | Provisionamento da Evolution | Vigente |
| [`integracoes/evolution-api/auditoria-e-progresso.md`](./integracoes/evolution-api/auditoria-e-progresso.md) | Auditoria da integração Evolution | Histórico |
| [`integracoes/z-api/contrato-verificado.md`](./integracoes/z-api/contrato-verificado.md) | Contrato da Z-API | Vigente |
| [`integracoes/z-api/roteiro-operacional.md`](./integracoes/z-api/roteiro-operacional.md) | Operação da Z-API | Vigente |
| [`integracoes/z-api/webhooks-no-dokploy.md`](./integracoes/z-api/webhooks-no-dokploy.md) | Webhooks da Z-API no Dokploy | Vigente |
| [`integracoes/z-api/respostas-interativas.md`](./integracoes/z-api/respostas-interativas.md) | Botões e listas da Z-API | Vigente |
| [`integracoes/z-api/citacao-de-mensagens.md`](./integracoes/z-api/citacao-de-mensagens.md) | Citação de mensagens na Z-API | Vigente |

## Atendimentos e ficha

| Documento | O que cobre | Situação |
|---|---|---|
| [`24-menu-de-acoes-do-composer.md`](./24-menu-de-acoes-do-composer.md) | Menu de ações do composer | Vigente |
| [`24-notificacoes-tempo-real.md`](./24-notificacoes-tempo-real.md) | Notificações em tempo real | Vigente |
| [`40-consistencia-tempo-real-atendimentos.md`](./40-consistencia-tempo-real-atendimentos.md) | Eventos, snapshot e divergências no tempo real | Vigente |
| [`46-links-clicaveis-em-mensagens.md`](./46-links-clicaveis-em-mensagens.md) | Links clicáveis nas mensagens | Vigente |
| [`51-convite-atendimento-colaborativo.md`](./51-convite-atendimento-colaborativo.md) | Convite e atendimento colaborativo | Vigente |
| [`53-download-menu-mensagem.md`](./53-download-menu-mensagem.md) | Baixar pelo menu da mensagem | Vigente |
| [`59-finalizacao-em-massa.md`](./59-finalizacao-em-massa.md) | Finalização em massa | Vigente |
| [`64-legibilidade-chat.md`](./64-legibilidade-chat.md) | Contraste e legibilidade do chat | Vigente |
| [`70-visibilidade-de-atendimentos-em-ia-e-finalizados.md`](./70-visibilidade-de-atendimentos-em-ia-e-finalizados.md) | Visibilidade de atendimentos em IA e finalizados | Vigente |
| [`72-painel-operacional-atendimentos.md`](./72-painel-operacional-atendimentos.md) | Painel operacional | Vigente |
| [`73-auditoria-convite-colaborativo.md`](./73-auditoria-convite-colaborativo.md) | Auditoria do convite colaborativo | Histórico |
| [`73-inbox-chat-interno-em-atendimentos.md`](./73-inbox-chat-interno-em-atendimentos.md) | Conversas internas na inbox | Vigente |
| [`74-ficha-midias-e-documentos.md`](./74-ficha-midias-e-documentos.md) | Mídias, documentos e áudios na ficha | Vigente |
| [`76-edicao-telefone-do-lead.md`](./76-edicao-telefone-do-lead.md) | Edição do telefone do lead | Vigente |
| [`albuns-de-fotos-atendimentos.md`](./albuns-de-fotos-atendimentos.md) | Álbuns de fotos na conversa | Vigente |
| [`auditoria-negociacao-resultado-comercial.md`](./auditoria-negociacao-resultado-comercial.md) | Resultado comercial por atendimento | Histórico |
| [`compatibilidade-documentos-word.md`](./compatibilidade-documentos-word.md) | Envio e recebimento de documentos Word | Vigente |
| [`dados-cliente-ficha.md`](./dados-cliente-ficha.md) | CPF e nascimento na ficha | Vigente |
| [`darwin-identidade-lead.md`](./darwin-identidade-lead.md) | Consulta cadastral na Darwin | Vigente |

## Gestão, equipe e agenda

| Documento | O que cobre | Situação |
|---|---|---|
| [`47-gestao-permissoes.md`](./47-gestao-permissoes.md) | Permissões por perfil e exceções | Vigente |
| [`63-presenca-automatica-auditoria.md`](./63-presenca-automatica-auditoria.md) | Presença automática | Vigente |
| [`77-cancelamentos-agendamentos.md`](./77-cancelamentos-agendamentos.md) | Cancelamentos de agendamentos | Vigente |
| [`78-configuracoes-gerais.md`](./78-configuracoes-gerais.md) | Configurações gerais da instância | Vigente |
| [`agenda-de-consultas.md`](./agenda-de-consultas.md) | Agenda de consultas e Pacientes | Vigente |
| [`presenca-operacional-e-cobertura.md`](./presenca-operacional-e-cobertura.md) | Presença operacional da equipe | Vigente |
| [`telefonia/fase-1-softphone.md`](./telefonia/fase-1-softphone.md) | Telefonia, fase 1 | Vigente |

## Chat interno

| Documento | O que cobre | Situação |
|---|---|---|
| [`45-chat-interno-midia-e-paridade.md`](./45-chat-interno-midia-e-paridade.md) | Download, visualizador e paridade | Vigente |
| [`46-chat-interno-envio-video.md`](./46-chat-interno-envio-video.md) | Envio de vídeo | Vigente |
| [`47-chat-interno-contato-compartilhado.md`](./47-chat-interno-contato-compartilhado.md) | Contato compartilhado | Vigente |
| [`60-foto-do-grupo-do-chat-interno.md`](./60-foto-do-grupo-do-chat-interno.md) | Foto do grupo | Vigente |
| [`61-encaminhar-chat-interno-para-cliente-viabilidade.md`](./61-encaminhar-chat-interno-para-cliente-viabilidade.md) | Encaminhar do chat interno ao cliente | Vigente |

## Desempenho e incidentes

| Documento | O que cobre | Situação |
|---|---|---|
| [`42-auditoria-performance-pos-incidente-21-09.md`](./42-auditoria-performance-pos-incidente-21-09.md) | Consultas caras após o incidente de 21/09 | Histórico |
| [`43-dashboard-performance.md`](./43-dashboard-performance.md) | Custo da visão geral do dashboard | Histórico |
| [`44-dashboard-paridade-visual.md`](./44-dashboard-paridade-visual.md) | Paridade visual do dashboard | Histórico |
| [`64-e224-painel-fase2-guiada-pelas-ids.md`](./64-e224-painel-fase2-guiada-pelas-ids.md) | Painel: fase 2 da listagem por ids | Histórico |
| [`65-e225-contagem-das-abas-por-status.md`](./65-e225-contagem-das-abas-por-status.md) | Painel: contagem das abas | Histórico |
| [`66-e225-recarga-do-painel-em-rajadas.md`](./66-e225-recarga-do-painel-em-rajadas.md) | Painel: recarga em rajadas | Histórico |
| [`67-e225-lista-do-painel-com-teto.md`](./67-e225-lista-do-painel-com-teto.md) | Painel: lista com teto | Histórico |
| [`68-e225-observabilidade-do-pool-e-das-listagens.md`](./68-e225-observabilidade-do-pool-e-das-listagens.md) | Logs do pool de conexões | Vigente |
| [`incidente-inbox-atendimentos-2026-11-19.md`](./incidente-inbox-atendimentos-2026-11-19.md) | Lentidão da inbox em 19/11/2026 | Histórico |

## Planos e registros encerrados

| Documento | O que cobre | Situação |
|---|---|---|
| [`08-plano-execucao.md`](./08-plano-execucao.md) | Plano até 25/08/2026 | Histórico |
| [`09-escopo-primeira-entrega.md`](./09-escopo-primeira-entrega.md) | Recorte da primeira entrega | Histórico |
| [`17-plano-de-fechamento.md`](./17-plano-de-fechamento.md) | Plano de fechamento de agosto | Histórico |
| [`20-roteiro-deploy-17-08.md`](./20-roteiro-deploy-17-08.md) | Deploy de 17/08 | Histórico |
| [`22-bugs-abertos-26-08.md`](./22-bugs-abertos-26-08.md) | Bugs de 26/08, todos incorporados | Histórico |
| [`71-disbrel-requisitos-e-plano-de-implementacao.md`](./71-disbrel-requisitos-e-plano-de-implementacao.md) | Requisitos e plano da Disbrel; o código cita a §10 | Histórico |
| [`72-plano-de-mesclagem-e-deploy-disbrel.md`](./72-plano-de-mesclagem-e-deploy-disbrel.md) | Mesclagem e deploy da Disbrel | Histórico |
| [`PLANO-ETAPAS.md`](./PLANO-ETAPAS.md) | As 14 etapas iniciais | Histórico |
| [`relatorio-E83-webhook-avaliacao.md`](./relatorio-E83-webhook-avaliacao.md) | Entrega do webhook de avaliação | Histórico |
| [`relatorio-E83b-deadlock-finalizacao-mensagens.md`](./relatorio-E83b-deadlock-finalizacao-mensagens.md) | Correção de deadlock na finalização | Histórico |
| [`integracao-automacao-dylan.html`](./integracao-automacao-dylan.html) | Guia antigo de integração da automação | Histórico |
| [`arquivo/13-historico.md`](./arquivo/13-historico.md) | Diário do projeto até 19/10/2026 | Histórico |
| [`arquivo/incidente-atendimentos-2026-11-23.md`](./arquivo/incidente-atendimentos-2026-11-23.md) | Mensagens que só apareciam após F5, 23/11/2026 | Histórico |
| [`arquivo/relatorio-abertura-atendimento-agenda.md`](./arquivo/relatorio-abertura-atendimento-agenda.md) | Abertura de atendimento pela Agenda | Histórico |

## Pastas de apoio

| Pasta | O que guarda | Situação |
|---|---|---|
| [`arquivo/`](./arquivo/) | Documentos substituídos | Histórico |
| [`assets/`](./assets/), [`atendimentos/`](./atendimentos/), [`equipe/`](./equipe/), [`e256/`](./e256/) | Imagens e capturas citadas pelos documentos | Apoio |
| [`auditorias/`](./auditorias/) | Auditorias datadas de outubro de 2026 | Histórico |
| [`benchmarks/`](./benchmarks/) | Medições do painel | Histórico |
| [`diagnosticos/`](./diagnosticos/) | Consultas e scripts de diagnóstico | Apoio |
| [`evidencias/`](./evidencias/) | Provas de testes e telas por entrega | Histórico |
| [`integracoes/`](./integracoes/) | Demais documentos da Z-API e da Evolution, por fase | Histórico |
| [`prompts/`](./prompts/) | Pedidos de cada etapa | Histórico |
| [`refatoracao-frontend/`](./refatoracao-frontend/) | Registro da refatoração do frontend | Histórico |
| [`telefonia/`](./telefonia/) | Fase 1 e capturas | Vigente |
