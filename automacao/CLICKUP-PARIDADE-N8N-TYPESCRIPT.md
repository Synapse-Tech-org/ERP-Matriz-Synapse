# Task: concluir a paridade n8n e TypeScript

Objetivo: substituir os fluxos por etapas, mantendo CRM e provedores existentes.
Marque um item quando o criterio descrito estiver comprovado. Homologacao nao
autoriza troca de destino em producao. Inventario: [auditoria](AUDITORIA-PARIDADE-N8N-TYPESCRIPT-2026-12-01.md).

## P0: conversa e diagnostico em homologacao

- [x] Confirmar repasse do CRM e respostas de texto do agente no WhatsApp.
- [x] Confirmar transferencia direta no CRM e aviso com o nome atribuido no WhatsApp.
- [ ] Validar persistencia do login apos expirar o token curto, recarregar e reiniciar.
- [ ] Validar API externa: 401 sem credencial, consulta de etapas com token temporario e nenhuma exposicao de conteudo.
- [ ] Registrar os descartes antes da fila: tipo ignorado, fora do publico e duplicado. Implementado localmente; validar o filtro Descartada em HML.
- [ ] Distinguir router, triagem, ferramenta, envio e registro no painel da imagem implantada. Aceite e registro ja separados localmente; validar em HML.
- [ ] EV-03: enviar lista, receber clique, confirmar atribuicao certa e validar precedencia das configuracoes do CRM.
- [ ] `#reset`: ler `automacao.comando_reset`, limpar memoria e confirmar; nao repetir a devolucao ja feita pelo CRM. Implementado; validar em HML.
- [ ] `#sair`: lista e finalizacao do antigo confirmadas em HML. Correcao local do repasse do clique; falta confirmar a atribuicao do novo atendimento apos publicar.

## P1: entrada e funcoes da Estrutural

- [ ] EV-00 e EV-08: encontrar o convite vigente, rotear antes da IA, registrar nota ou encerrar sem nota; testar clique duplicado, janela de 180 min e limpeza.
- [ ] EV-08: ligar o disparo apos finalizacao, respeitar configuracao, testar blocos em massa e sem responsavel humano.
- [ ] EV-06: rotear recusa de follow-up e retomada do ciclo.
- [ ] EV-13: baixar e tratar audio, imagem e documento com limites e falhas identificaveis.
- [ ] EV-16: agregar mensagens no buffer por atendimento e evitar resposta duplicada.
- [ ] EV-01 e EV-02: validar horario, contexto, FAQ e guardas antes da transferencia.
- [ ] EV-03: validar falta de atendente e lembrete de retorno; manter excecoes de um cliente fora do codigo compartilhado.

## P1: jornada Femina

- [ ] Ligar modo deterministico, reset externo, estado, menus, CPF, convenios e encaminhamento por especialidade.
- [ ] Validar handoff e texto, botoes e listas pela Z-API, com comprovante no CRM.
- [ ] Darwin: buscar horarios, cadastrar/identificar paciente, criar, confirmar, cancelar e remarcar.
- [ ] Reconciliar estado local com Darwin e registrar cancelamentos detectados.
- [ ] Lembretes de 72h e 24h: validar publico, cadencia, deduplicacao, comprovante e espera de resposta.
- [ ] Reativacao de 90 dias e follow-up: validar criterios, regras de janela e opt-out.

## P2: rotinas e fechamento

- [ ] Estrutural: revisar EV-05 resumo, EV-14 foto, EV-15 limpeza de follow-up e EV-17 JEV.
- [ ] Comparar fidelizacao e mensagens festivas por categoria, janela e provedor.
- [ ] EV-99: consolidar alertas operacionais, registrar causa e definir recuperacao sem reenvio duplicado.
- [ ] Concluir matriz de homologacao por filho e provedor, com evidencias e plano de retorno ao fluxo anterior.
