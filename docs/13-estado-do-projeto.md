# 13. Estado do Projeto

Retrato de 24/12/2026, conferido no código. Se este arquivo divergir do repositório, o repositório vence.
O diário até 19/10/2026 está em [`arquivo/13-historico.md`](./arquivo/13-historico.md).

## Linhas de código

| Linha | Papel | Imagens no GHCR |
|---|---|---|
| `main` | O que a produção pode usar | SHA curto e `latest` |
| `codex/frontend-automacao-hml` (homologação) | Recebe as features e é testada antes de subir | `br-<SHA curto>` |

O caminho é feature → homologação → `main`, sempre com merge commit. A branch da feature é apagada depois do merge.
Em 24/12/2026 a homologação foi promovida para a `main` no PR #421 (E241 a E259), com o banco na migration V150.

**O merge não muda nenhum cliente.** Cada instância roda a imagem da sua `SYNAPSE_IMAGE_TAG`. Para saber o que está no ar, confira o Dokploy, não o git.

## O que existe

| Área | Situação no código |
|---|---|
| Atendimentos | Inbox em tempo real, convite e participação, transferência, finalização em massa e automática, menu do card, resposta à avaliação |
| Canais de WhatsApp | Meta Cloud, Uzapi/Autotic, Z-API e Evolution, com troca de canal controlada |
| Ficha do lead | Dados editáveis, campos customizados, mídias e documentos, resumo por IA, notas |
| Agenda | Lista e kanban, importação e exportação de leads em CSV, agenda de consultas (variante clínica) |
| Automação no CRM | Personalidade, base de conhecimento, distribuição, funil, mensagens do sistema, follow-up, fidelização, produtos |
| Automação TypeScript (`/automacao`) | Conversa, triagem, sistemáticas, funil, resumo e ficha, alertas, chatbot de clínica. Serviço separado, com zero réplicas por padrão |
| Equipe e Gestão | Perfis e permissões, setores, presença, férias, configurações gerais |
| Chat interno | Conversas, grupos, mídia, reações, encaminhamento ao cliente |
| Outros módulos | Dashboard (visão geral), relatório de atendimentos, campanhas de template, banco de arquivos, cancelamentos, telefonia fase 1 |

O que falta está em [`14-pendencias-de-funcionalidade.md`](./14-pendencias-de-funcionalidade.md).

## Chaves por instância

O valor real mora no banco de cada instância. As listas abaixo mostram só como a chave **nasce** nas migrations.

**Flags (`feature_flag`), todas desligadas ao nascer:**

| Flag | O que liga |
|---|---|
| `setores` | Setores e rodízio por setor |
| `informacoes_chatbot_historico` | Card com o que o chatbot coletou |
| `dados_cliente_ficha` | CPF e nascimento na ficha |
| `variante_clinica` | Agenda de consultas e recursos de clínica |
| `cancelamentos` | Tela de cancelamentos |
| `banco_arquivos` | Banco de arquivos |
| `telefonia` | Softphone e tela de telefonia |
| `atendimentos_aba_interno`, `atendimentos_finalizados_so_no_menu` | Abas da lista de Atendimentos |
| `automacao_produtos` | Catálogo de produtos |
| `gestao.status_em_massa` | Status de todos os usuários de uma vez (só homologação) |

Nenhuma migration cria `campanhas`, `relatorios`, `horarios`, `gestao_excecoes`, `chat_interno` nem as flags `*_layout_v2`. Elas vêm do provisionamento, do seed de desenvolvimento ou de ajuste manual.

**Parâmetros (`configuracao_automacao`), desligados ao nascer:**

- `presenca.automatica`
- `atendimento.finalizar_inativos.habilitado` e `atendimento.finalizar_fim_expediente.habilitado`
- `atendimento.resposta_avaliacao_no_finalizado`
- `avaliacao_atendimento.habilitada` e `avaliacao_atendimento.nps_habilitado`
- `funil.classificacao.habilitada` e `ia.saudacao.habilitada`
- `ia.distribuicao.sequencial`, `.por_setor`, `.por_botoes`, `.perguntar_preferencia`, `.atendente_vinculado` e `.fila_aguardando_humano`
- `fidelizacao.aniversario.habilitado`

**Atenção:** `resumo.limite_diario` nasce em `0`. A tela chama de "sem limite", mas `automacao/src/ev05/processar.ts` trata `0` como limite atingido e não gera resumo. Defina um valor maior que 0 onde a automação TypeScript gera resumo.

## Regras que não se revertem

- Uma instância por cliente, sem `tenant_id`.
- Visibilidade de lead em um lugar só, com RLS no banco como segunda camada.
- Publicação em fila só pela outbox. Despacho sem resultado registrado não é reenviado (V90).
- Migration aplicada nunca é editada. A V73 só roda pelo runner controlado ([`41`](./41-runbook-upgrade-controlado-v73.md)).

## Onde continuar

- Banco: [`11-banco-atual.md`](./11-banco-atual.md)
- Operação: [`18-runbook-pendencias-operacionais.md`](./18-runbook-pendencias-operacionais.md)
- Contrato com a automação: [`16`](./16-acesso-da-automacao.md) e [`21`](./21-entrega-contratos-internos-automacao.md)
- Índice completo: [`00-README.md`](./00-README.md)
