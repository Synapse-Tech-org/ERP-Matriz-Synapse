# Task: concluir a paridade n8n e TypeScript

Objetivo: substituir os fluxos por etapas, mantendo CRM e provedores existentes.
Marque um item quando o criterio descrito estiver comprovado. Homologacao nao
autoriza troca de destino em producao. Inventario: [auditoria](AUDITORIA-PARIDADE-N8N-TYPESCRIPT-2026-12-01.md).

## P0: conversa e diagnostico em homologacao

- [x] Confirmar repasse do CRM e respostas de texto do agente no WhatsApp.
- [x] Confirmar transferencia direta no CRM e aviso com o nome atribuido no WhatsApp.
- [ ] Validar persistencia do login apos expirar o token curto, recarregar e reiniciar.
- [ ] Validar API externa: 401 sem credencial, consulta de etapas com token temporario e nenhuma exposicao de conteudo.
- [x] Registrar e exibir tipo ignorado antes da fila. Validado em HML em 03/12/2026 com foto: `TIPO_IGNORADO (1)`.
- [ ] Validar fora do publico, duplicado e filtro Descartada em HML. O print confirma o registro de descarte, mas ainda mostra o rotulo `discarded`.
- [x] Distinguir router, triagem, ferramenta, envio e registro no painel. A trilha de conversa ja havia sido consultada; em 03/12/2026 o reset mostrou aceite e registro em etapas separadas.
- [x] EV-03: enviar a lista normal, receber o clique e confirmar a transferencia ao escolhido. Validado em HML em 03/12/2026.
- [ ] EV-03: validar precedencia das configuracoes do CRM (lista e rodizio).
- [x] `#reset`: comando confirmado em HML em 03/12/2026, com `RESET_MEMORIA_LIMPA`, aceite e registro separados e `RESET_CONFIRMADO`.
- [x] `#sair`: lista e finalizacao do antigo verificadas em HML; em 03/12/2026 o clique da nova lista confirmou a transferencia ao segundo atendente. A IA nao respondeu apos o atendimento assumir modo humano.

## P1: entrada e funcoes da Estrutural

- [ ] EV-00 e EV-08: validar em HML nota no atendimento original, texto sem nota, clique duplicado e expiracao aos 180 min. Roteamento e persistencia implementados localmente.
- [ ] EV-08: validar em HML disparo individual, bloqueio em massa, sem responsavel e por `#sair`. Webhook e guardas implementados localmente.
- [ ] EV-06: validar em HML Sim, Nao e retomada do ciclo sem revogar opt-out. Roteamento de respostas referenciadas implementado localmente.
- [ ] EV-13: validar em HML audio, imagem, PDF e falha de midia sem perder o texto das outras mensagens. Implementado localmente.
- [ ] EV-16: validar em HML duas mensagens no mesmo lote, uma unica resposta, cancelamento e redelivery. Buffer Redis com reserva atomica implementado localmente.
- [ ] EV-01 e EV-02: validar em HML precedencia do expediente do CRM, fallback FAQ, contexto da triagem e guardas. Implementados e cobertos com fixtures locais.
- [ ] EV-01: validar em HML saudacao inicial por horario local (05:00, 12:00 e 18:00, como no n8n). Faixas fixas; o CRM envia somente o toggle ia.saudacao.habilitada.
- [ ] EV-03: validar em HML sem equipe online, pedido nominal fora do horario e lembrete no CRM cinco minutos depois da proxima abertura. Implementacao local sem excecoes por cliente; aviso e falha de lembrete cobertos por fixtures.
- [ ] DIS-ALT-03: validar a politica opt-in de distribuicao fora do horario por setor, o aviso e a lista de fallback. Atribuicao automatica sem presenca online ainda depende do CRM.
- [ ] DIS-NEW-05: validar catalogo, botoes/lista, clique e rodizio pelo setor escolhido. Validar no CRM a prioridade de vinculo sem sair do setor antes de habilitar os dois juntos. Classificacao automatica pelo assunto fica separada da escolha no WhatsApp.

## P1: jornada Femina

- [ ] Ligar modo deterministico, reset externo, estado, menus, CPF, convenios e encaminhamento por especialidade.
- [ ] Validar handoff e texto, botoes e listas pela Z-API, com comprovante no CRM.
- [ ] Darwin: buscar horarios, cadastrar/identificar paciente, criar, confirmar, cancelar e remarcar.
- [ ] Reconciliar estado local com Darwin e registrar cancelamentos detectados.
- [ ] Lembretes de 72h e 24h: validar publico, cadencia, deduplicacao, comprovante e espera de resposta.
- [ ] Reativacao de 90 dias e follow-up: validar criterios, regras de janela e opt-out.

## P2: rotinas e fechamento

- [ ] Estrutural: revisar EV-05 resumo, EV-14 foto, EV-15 limpeza de follow-up e EV-17 JEV.
- [ ] EV-05: migrar a classificacao de funil para TypeScript. Ler catalogo e criterios editaveis por filho no CRM; validar a etapa no catalogo, preservar a etapa atual quando nao houver decisao e usar escrita idempotente. Validar a troca de executor sem manter duas escritas ativas sobre a mesma etapa.
- [ ] Comparar fidelizacao e mensagens festivas por categoria, janela e provedor.
- [ ] EV-99: consolidar alertas operacionais, registrar causa e definir recuperacao sem reenvio duplicado.
- [ ] Concluir matriz de homologacao por filho e provedor, com evidencias e plano de retorno ao fluxo anterior.
