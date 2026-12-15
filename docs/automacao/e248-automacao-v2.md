# E248 — Automação V2: relatório

> Abas, cartões e férias mudaram na E250. Vale [e250-automacao-mockup.md](e250-automacao-mockup.md) onde os dois divergirem.

Base: `codex/frontend-automacao-hml` (`6f35fe3`). Só o layout V2 muda; o V1 fica como estava. `automacao/`, rotas, chaves de configuração e banco não mudam. Em `automacao.mensagens_sistema`, o backend passou a aceitar três mensagens a mais (ver o catálogo).

## Nova organização

| Grupo | Aba | `?aba=` |
| --- | --- | --- |
| Assistente de IA | Comportamento (antes "Parâmetros") | `geral` |
| Assistente de IA | Personalidade (desenhada, "Em breve") | `personalidade` |
| Assistente de IA | Base de conhecimento (editor da FAQ) | `conhecimento` |
| Assistente de IA | Distribuição | `distribuicao` |
| Mensagens automáticas | Mensagens do sistema | `sistema` |
| Mensagens automáticas | Follow-up | `followUp` |
| Mensagens automáticas | Fidelização | `fidelizacao` |
| Mensagens automáticas | Finalização (nova) | `finalizacao` |
| — | Avançado (só administrador) | `avancado` |

Os links antigos continuam abrindo a aba equivalente.

## O que saiu de Avançado e o que ficou

Saíram a FAQ (`ia.faq`), as mensagens (`automacao.mensagens_sistema`) e todas as chaves de comportamento, distribuição, envio, avaliação, follow-up, fidelização e finalização listadas abaixo com um cartão.

Ficaram, por não terem leitor no código ou lugar próprio: `automacao.saudacao`, `atendimento.pedido-entrada-expiracao-minutos`, `ia.resumo.a_cada_mensagens`, `followup.botao_sim_id`, `followup.botao_nao_id`, `followup.primeiro.minutos`, `followup.segundo.minutos`, `followup.tentativas.maximo`, `fidelizacao.dias_sem_contato`, `campanha.intervalo_padrao_dias` e `anexo.tamanho_maximo_*_mb`. Também aparece em Avançado qualquer chave que o mapa não conheça e qualquer JSON que o editor próprio não consiga ler.

## Mapa de chaves

Fonte única: `frontend/src/lib/automacao/mapa-de-chaves.ts`. `clinica.*` continua na tela da régua clínica.

| Chave | Aba | Cartão | Controle | Rótulo |
| --- | --- | --- | --- | --- |
| `automacao.habilitada` | Comportamento | — | controle próprio da aba | — |
| `ia.saudacao.habilitada` | Comportamento | Saudação e apresentação | pelo tipo (interruptor, número ou texto) | Cumprimentar no início da conversa |
| `ia.comportamento.apresentar_assistente_virtual` | Comportamento | Saudação e apresentação | pelo tipo (interruptor, número ou texto) | Apresentar-se como assistente virtual |
| `ia.comportamento.informar_precos_da_base` | Comportamento | Como a IA responde | pelo tipo (interruptor, número ou texto) | Informar preços da base de conhecimento |
| `ia.contexto.mensagens` | Comportamento | Como a IA responde | pelo tipo (interruptor, número ou texto) | Mensagens lembradas na conversa |
| `ia.resposta.atraso_segundos` | Comportamento | Como a IA responde | pelo tipo (interruptor, número ou texto) | Espera antes de responder |
| `ia.resposta.max_sequencia` | Comportamento | Como a IA responde | pelo tipo (interruptor, número ou texto) | Respostas seguidas no máximo |
| `ia.transferir_apos_mensagens` | Comportamento | Quando a IA transfere | pelo tipo (interruptor, número ou texto) | Sugerir transferência após |
| `transferencia.por_lista` | Comportamento | Quando a IA transfere | pelo tipo (interruptor, número ou texto) | Transferir por lista |
| `ia.preenchimento_automatico` | Comportamento | Ficha do cliente e resumo | pelo tipo (interruptor, número ou texto) | Preenchimento automático |
| `resumo.limite_diario` | Comportamento | Ficha do cliente e resumo | pelo tipo (interruptor, número ou texto) | Limite diário do resumo (E250) |
| `ia.preenchimento_automatico.intervalo_horas` | Comportamento | Ficha do cliente e resumo | pelo tipo (interruptor, número ou texto) | Intervalo entre preenchimentos |
| `ia.resumo.intervalo_horas` | Comportamento | Ficha do cliente e resumo | pelo tipo (interruptor, número ou texto) | Intervalo entre resumos |
| `automacao.comando_reset` | Comportamento | Comandos de reinício | pelo tipo (interruptor, número ou texto) | Comando para voltar à IA |
| `automacao.comando_reset_geral` | Comportamento | Comandos de reinício | pelo tipo (interruptor, número ou texto) | Comando para recomeçar do zero |
| `automacao.comando_reset_texto_confirmacao` | Comportamento | Comandos de reinício | área de texto | Resposta de confirmação |
| `funil.classificacao.habilitada` | Comportamento | — | controle próprio da aba | — |
| `funil.classificacao.inatividade_minutos` | Comportamento | — | controle próprio da aba | — |
| `ia.faq` | Base de conhecimento | — | editor de FAQ | — |
| `ia.distribuicao.por_botoes` | Distribuição | — | controle próprio da aba | — |
| `ia.distribuicao.sequencial` | Distribuição | Como escolher quem recebe | pelo tipo (interruptor, número ou texto) | Distribuir em sequência |
| `ia.distribuicao.atendente_vinculado` | Distribuição | Como escolher quem recebe | pelo tipo (interruptor, número ou texto) | Priorizar o atendente do cliente |
| `ia.distribuicao.perguntar_preferencia` | Distribuição | Como escolher quem recebe | pelo tipo (interruptor, número ou texto) | Perguntar a preferência |
| `ia.distribuicao.por_setor` | Distribuição | Como escolher quem recebe | pelo tipo (interruptor, número ou texto) | Triagem por setor |
| `ia.distribuicao.fila_aguardando_humano` | Distribuição | Quando ninguém está disponível | pelo tipo (interruptor, número ou texto) | Fila aguardando atendente |
| `ia.distribuicao.ferias_substituicao` | Distribuição | Quando ninguém está disponível | pelo tipo (interruptor, número ou texto) | Respeitar férias e substitutos |
| `ia.distribuicao.fora_expediente` | Distribuição | Fora do expediente | interruptor e aviso | — |
| `automacao.mensagens_sistema` | Mensagens do sistema | — | editor de mensagens | — |
| `sistematicas.somente_horario_comercial` | Mensagens do sistema | Quando enviar | pelo tipo (interruptor, número ou texto) | Enviar somente nos horários abaixo |
| `sistematicas.expediente` | Mensagens do sistema | Quando enviar | janelas por dia da semana | — |
| `sistematicas.meta.template_nome` | Mensagens do sistema | Modelo aprovado na Meta | pelo tipo (interruptor, número ou texto) | Nome do modelo |
| `sistematicas.meta.template_idioma` | Mensagens do sistema | Modelo aprovado na Meta | pelo tipo (interruptor, número ou texto) | Idioma do modelo |
| `sistematicas.meta.parametro_texto` | Mensagens do sistema | Modelo aprovado na Meta | pelo tipo (interruptor, número ou texto) | Campo do modelo que recebe o texto |
| `avaliacao_atendimento.habilitada` | Mensagens do sistema | Avaliação do atendimento | somente leitura, com link | Pesquisa de satisfação |
| `avaliacao_atendimento.nps_habilitado` | Mensagens do sistema | Avaliação do atendimento | somente leitura, com link | Pergunta de recomendação (NPS) |
| `avaliacao_atendimento.nps_pergunta` | Mensagens do sistema | Avaliação do atendimento | somente leitura, com link | Texto da pergunta de recomendação |
| `automacao_proativa.avaliacao.habilitada` | Mensagens do sistema | Avaliação do atendimento | pelo tipo (interruptor, número ou texto) | Permitir envio do convite de avaliação |
| `atendimento.resposta_avaliacao_no_finalizado` | Mensagens do sistema | Avaliação do atendimento | pelo tipo (interruptor, número ou texto) | Manter a resposta na conversa encerrada |
| `atendimento.resposta_avaliacao_janela_minutos` | Mensagens do sistema | Avaliação do atendimento | pelo tipo (interruptor, número ou texto) | Prazo para responder ao convite |
| `automacao_proativa.habilitada` | Mensagens do sistema | Envio proativo | pelo tipo (interruptor, número ou texto) | Mensagens iniciadas pela automação |
| `automacao_proativa.cooldown_horas` | Mensagens do sistema | Envio proativo | pelo tipo (interruptor, número ou texto) | Intervalo entre mensagens do mesmo tipo |
| `automacao_proativa.teto_diario_por_lead` | Mensagens do sistema | Envio proativo | pelo tipo (interruptor, número ou texto) | Máximo por cliente em um dia |
| `automacao_proativa.campanha.habilitada` | Mensagens do sistema | Envio proativo | pelo tipo (interruptor, número ou texto) | Permitir campanhas |
| `automacao_proativa.lembrete.habilitada` | Mensagens do sistema | Envio proativo | pelo tipo (interruptor, número ou texto) | Permitir lembretes |
| `automacao_proativa.outro.habilitada` | Mensagens do sistema | Envio proativo | pelo tipo (interruptor, número ou texto) | Permitir outros envios |
| `automacao_proativa.follow_up.habilitada` | Follow-up | Envio de follow-up | pelo tipo (interruptor, número ou texto) | Enviar follow-ups |
| `followup.limite_envios_por_rodada` | Follow-up | Envio de follow-up | pelo tipo (interruptor, número ou texto) | Envios por rodada |
| `followup.encerrar_pos_followup_minutos` | Follow-up | Envio de follow-up | pelo tipo (interruptor, número ou texto) | Encerrar se não houver resposta |
| `followup.janela_texto_livre_minutos` | Follow-up | Envio de follow-up | pelo tipo (interruptor, número ou texto) | Janela para texto livre |
| `followup.botao_sim_titulo` | Follow-up | Envio de follow-up | pelo tipo (interruptor, número ou texto) | Texto do botão de sim |
| `followup.botao_nao_titulo` | Follow-up | Envio de follow-up | pelo tipo (interruptor, número ou texto) | Texto do botão de não |
| `automacao_proativa.fidelizacao.habilitada` | Fidelização | Envio de fidelização | pelo tipo (interruptor, número ou texto) | Enviar reativação de clientes |
| `automacao_proativa.festiva.habilitada` | Fidelização | Envio de fidelização | pelo tipo (interruptor, número ou texto) | Enviar datas festivas |
| `automacao_proativa.aniversario.habilitada` | Fidelização | Envio de fidelização | pelo tipo (interruptor, número ou texto) | Permitir envio de aniversário |
| `fidelizacao.excluir_finalizados` | Fidelização | Envio de fidelização | pelo tipo (interruptor, número ou texto) | Não enviar para atendimentos finalizados |
| `fidelizacao.aniversario.habilitado` | Fidelização | — | controle próprio da aba | — |
| `fidelizacao.aniversario.mensagem` | Fidelização | — | controle próprio da aba | — |
| `atendimento.finalizar_fim_expediente.habilitado` | Finalização | Encerramento dos atendimentos | somente leitura, com link | Finalizar no fim do expediente |
| `atendimento.finalizar_fim_expediente.usar_expediente` | Finalização | Encerramento dos atendimentos | somente leitura, com link | Seguir o horário de cada dia |
| `atendimento.finalizar_fim_expediente.horario` | Finalização | Encerramento dos atendimentos | somente leitura, com link | Horário fixo de finalização |
| `atendimento.finalizar_inativos.habilitado` | Finalização | Encerramento dos atendimentos | somente leitura, com link | Finalizar atendimentos parados |
| `atendimento.finalizar_apos_horas` | Finalização | Encerramento dos atendimentos | somente leitura, com link | Tempo parado até finalizar |
| `atendimentos.limite_sem_resposta_minutos` | Finalização | Encerramento dos atendimentos | somente leitura, com link | Espera máxima por resposta |
| `atendimento.finalizacao_em_massa.limite_por_operacao` | Finalização | Finalização em massa | pelo tipo (interruptor, número ou texto) | Máximo por operação |
| `atendimento.finalizacao_em_massa.periodo_maximo_dias` | Finalização | Finalização em massa | pelo tipo (interruptor, número ou texto) | Período máximo |
| `atendimento.finalizacao_em_massa.lote` | Finalização | Finalização em massa | pelo tipo (interruptor, número ou texto) | Atendimentos por rodada |
| `alerta.horario_cliente.inicio` | Configurações gerais (fora) | — | — | — |
| `alerta.horario_cliente.fim` | Configurações gerais (fora) | — | — | — |
| `alerta.horario_cliente.seg` | Configurações gerais (fora) | — | — | — |
| `alerta.horario_cliente.ter` | Configurações gerais (fora) | — | — | — |
| `alerta.horario_cliente.qua` | Configurações gerais (fora) | — | — | — |
| `alerta.horario_cliente.qui` | Configurações gerais (fora) | — | — | — |
| `alerta.horario_cliente.sex` | Configurações gerais (fora) | — | — | — |
| `alerta.horario_cliente.sab` | Configurações gerais (fora) | — | — | — |
| `alerta.horario_cliente.dom` | Configurações gerais (fora) | — | — | — |
| `presenca.automatica` | Configurações gerais (fora) | — | — | — |
| `gravacao_audio.duracao_maxima_segundos` | Configurações gerais (fora) | — | — | — |
| `campanhas.envio_habilitado` | Campanhas (fora) | — | — | — |
| `campanhas.teto_diario_instancia` | Campanhas (fora) | — | — | — |
| `campanhas.limite_diario_padrao` | Campanhas (fora) | — | — | — |
| `campanhas.limite_meta_informado` | Campanhas (fora) | — | — | — |
| `campanhas.pausa.limiar_falha_pct` | Campanhas (fora) | — | — | — |
| `campanhas.pausa.janela_envios` | Campanhas (fora) | — | — | — |
| `campanhas.pausa.minimo_amostra` | Campanhas (fora) | — | — | — |
| `campanhas.conferencia_apos_minutos` | Campanhas (fora) | — | — | — |
| `campanhas.respondeu_janela_dias` | Campanhas (fora) | — | — | — |
| `automacao.saudacao` | Avançado | — | editor de linha (como antes) | — |
| `atendimento.pedido-entrada-expiracao-minutos` | Avançado | — | editor de linha (como antes) | — |
| `ia.resumo.a_cada_mensagens` | Avançado | — | editor de linha (como antes) | — |
| `followup.botao_sim_id` | Avançado | — | editor de linha (como antes) | — |
| `followup.botao_nao_id` | Avançado | — | editor de linha (como antes) | — |
| `followup.primeiro.minutos` | Avançado | — | editor de linha (como antes) | — |
| `followup.segundo.minutos` | Avançado | — | editor de linha (como antes) | — |
| `followup.tentativas.maximo` | Avançado | — | editor de linha (como antes) | — |
| `fidelizacao.dias_sem_contato` | Avançado | — | editor de linha (como antes) | — |
| `campanha.intervalo_padrao_dias` | Avançado | — | editor de linha (como antes) | — |
| `anexo.tamanho_maximo_imagem_mb` | Avançado | — | editor de linha (como antes) | — |
| `anexo.tamanho_maximo_audio_mb` | Avançado | — | editor de linha (como antes) | — |
| `anexo.tamanho_maximo_documento_mb` | Avançado | — | editor de linha (como antes) | — |

## Catálogo de eventos de mensagem

Levantado nas chamadas de `prepararMensagemSistema`/`prepararMensagem`, em `6f35fe3` (`hml`) e `8d802c3` (Disbrel). Marcadores aceitos: `{{v}}`, `{v}` e `[atendente]`.

| Evento | Variáveis | Onde é usado | `hml` | Disbrel | CRM aceita gravar |
| --- | --- | --- | --- | --- | --- |
| `TRANSFERENCIA_PARA_ATENDENTE` | `nome`, `atendente` | `turno-webhook.ts`, transferência confirmada | sim | sim | sim |
| `FORA_DO_EXPEDIENTE` | `nome`, `horario` | `turno-webhook.ts`, empresa fechada | sim | sim | sim |
| `SEM_ATENDENTES_DISPONIVEIS` | `nome` | `turno-webhook.ts`, ninguém para receber | sim | sim | sim |
| `PEDIDO_DE_AVALIACAO` | nenhuma | `fluxo-avaliacao.ts`, convite com três botões (limite 1024) | sim | sim | sim |
| `AGRADECIMENTO_PELA_AVALIACAO` | `nota`, `nome` | `fluxo-avaliacao.ts`, resposta com nota | sim | sim | sim |
| `TRANSFERENCIA_INDISPONIVEL` | `nome` | `turno-webhook.ts`, falha no encaminhamento | não | sim | sim, a partir deste PR |
| `TRANSFERENCIA_AGUARDANDO_ATENDENTE` | `nome` | `turno-webhook.ts`, fila no expediente | não | sim | sim, a partir deste PR |
| `TRANSFERENCIA_AGUARDANDO_FORA_EXPEDIENTE` | `nome` | `turno-webhook.ts`, fila fora do expediente | não | sim | sim, a partir deste PR |

As três últimas foram liberadas neste PR, por decisão do responsável: o `ConteudoDoAgente` recusava a gravação e a Disbrel só enviava o texto fixo do código. Sem mensagem ativa, a automação continua enviando esse texto padrão, e a tela mostra qual é. Desligar a mensagem, portanto, não silencia o aviso. Em instância cuja automação não tem fila de espera, elas não têm efeito, e a tela avisa.

**Reversão:** depois que uma delas for gravada, um backend anterior responde 503 em `/internal/v1/mensagens-sistema`, inclusive para as demais mensagens. Antes de voltar a versão, remova esses itens em Avançado.

## Personalidade: como trazer o dado para o CRM

Hoje `ia.perfil.nome`, `.instrucoes` (4000), `.tom` e `.tamanho` ficam no banco da automação (`listarPrompts()` em `modelo.ts`) e são editados pelo painel dela.

| | A) Mover para `configuracao_automacao` | B) CRM chamar o painel da automação |
| --- | --- | --- |
| Prós | Uma fonte, mesma permissão e auditoria das demais configurações; a automação já lê essa lista em `/internal/v1/automation-config` | Nenhuma migração de dado |
| Contras | Exige mudança na automação e cópia única dos valores atuais; o CRM precisa validar os mesmos limites, porque valor inválido faz a automação falhar com `PERFIL_INVALIDO` | Autenticação serviço a serviço nova, mais uma superfície exposta, e a tela passa a depender de a automação estar no ar |
| Esforço estimado | Pequeno: uma migration, validação no caso de uso e poucas linhas em `modelo.ts` | Médio a grande |

**Recomendação: A.**

## Decisões tomadas sem o prompt dizer

1. **Avaliação e finalização editadas em Gestão aparecem em leitura**, com link. O pedido lista essas chaves nas abas e também manda não ter duas fontes; a leitura atende os dois.
2. **Só administrador vê Avançado.** Para os demais, `?aba=avancado` abre Comportamento.
3. **Mensagem ainda não cadastrada só é criada com texto**: ligar vazia é recusado antes de enviar.
4. **Editor de horários próprio para `sistematicas.expediente` e `ia.distribuicao.fora_expediente`**, com a mesma validação da automação.
5. **Textos novos em `automacao.v2`** no `textos.json`, com o mesmo conteúdo como padrão no frontend, para instância com catálogo antigo não quebrar a tela.
6. **Cores da tela viraram tokens** e ela passou a acompanhar o tema escuro. Por isso saiu do `cor-destaque-vermelho.test.ts` o caso que a tratava como superfície sempre clara.

## Mudanças no backend

- `textos.json`: só acréscimo (bloco `automacao.v2`). Necessário porque o projeto proíbe texto fixo na interface.
- `ConteudoDoAgente.TipoMensagem`: três valores novos. O contrato de `/internal/v1/mensagens-sistema` ganha esses valores no enum de `chave`; o snapshot `internal-v1-snapshot.json` foi atualizado.

Sem migration e sem rota nova.

## Capturas

Em `capturas/e248/`: `antes-*.png` (tela anterior), `depois-*.png` (claro, 1440), `escuro-*.png` e `celular-*.png` (390×844) de Base de conhecimento e Mensagens do sistema. São geradas com dados sintéticos por `frontend/e2e/automacao-v2.visual.ts`, que também confere contraste de 4,5:1 nos dois temas e largura em 390 px.

## O que não foi provado

- Nada foi testado contra um backend real com os dados da Disbrel: os testes usam dados sintéticos no mesmo formato.
- A automação não foi executada lendo um valor gravado por estas telas; a garantia é a validação espelhada do `ConteudoDoAgente`.
- Salvar a FAQ ou as mensagens regrava o array inteiro: duas pessoas editando ao mesmo tempo, vale a última.
- Os limites de caracteres da FAQ (500 e 4000) e das mensagens são da tela; o backend não impõe.
- Navegação só por teclado não foi percorrida manualmente.
- Nem toda chave com controle amigável tem leitor neste repositório: não achei leitura de `automacao.habilitada`, `ia.transferir_apos_mensagens`, `ia.distribuicao.por_botoes`, `ia.distribuicao.perguntar_preferencia`, `avaliacao_atendimento.nps_habilitado` e `.nps_pergunta`, em `hml` nem na Disbrel. O n8n, que fica fora do repositório, pode ler alguma delas. Todas já eram editáveis antes; agora têm rótulo que sugere efeito.
