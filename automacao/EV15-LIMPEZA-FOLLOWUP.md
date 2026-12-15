# EV-15 | Limpeza de follow-ups no fim do expediente

- Ativação: painel da Automação → Prompts da IA → **Limpar follow-ups no fim do expediente**.
  O padrão é desligado. Só administradores alteram o toggle. A alteração vale na próxima rodada do follow-up.
- Horário: último fechamento do dia, em Brasília, com tolerância de cinco minutos.
  Usar o expediente do CRM e, se não houver configuração de horário, a FAQ legada.
  A rodada recupera o fechamento mais recente se o serviço estava desligado naquele momento.
- Escopo: somente ciclos anteriores ao fechamento. Só registros TypeScript ADIADO sem comprovante são
  marcados CANCELADO_FIM_EXPEDIENTE; reservas, resultados incertos, envios e registros legados são preservados.
  Ciclos antigos ainda não materializados também são bloqueados enquanto o toggle está ligado.
- Diagnóstico: Execuções → Follow-up TypeScript. Procurar FOLLOWUPS_CANCELADOS_FIM_EXPEDIENTE,
  CICLO_CANCELADO_FIM_EXPEDIENTE ou LIMPEZA_SEM_EXPEDIENTE.
- Corte: não manter o EV-15 do n8n e a limpeza TypeScript ativos na mesma instância. O n8n antigo usa um
  filtro mais amplo, que não preserva todos os estados técnicos atuais.

Para testar: deixe um follow-up pendente antes do fechamento, confira que ele não sai na manhã seguinte
e envie uma nova mensagem do cliente. Após nova resposta da equipe ou IA, o ciclo novo pode ter follow-up normalmente.
Teste também com o toggle desligado. Não é necessário criar variável de ambiente.
