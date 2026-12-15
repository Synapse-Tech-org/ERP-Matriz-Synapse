# EV-99 | Alertas operacionais

1. No Dokploy, preencher ALERTAS_AUTOMACAO_WEBHOOK_URL com o webhook do canal privado do Discord.
   O Compose entrega o segredo apenas à Automação. Não colocar a URL no CRM, no repositório ou no chat.
2. Após deploy autorizado, em **Prompts da IA**, ligar **Enviar alertas ao Discord**.
   O toggle nasce desligado e pode ser alterado sem deploy.
3. Em **Execuções → Alertas operacionais**, abrir o incidente para ver causa, contagem, execução de origem,
   orientação de recuperação e estado da notificação.

O EV-99 lê execuções TypeScript com erro ou interrupção já registradas no banco.
Agrupa por fluxo, causa e hora. Só falhas críticas recentes são notificadas.
Cada pulso roda uma vez por minuto e não chama o WhatsApp, o CRM ou a IA.
Se o Discord devolve 429, repete só a notificação, com limite. Timeout ou 5xx ficam como INCERTO:
não há reenvio automático sem comprovante. A rotina não detecta queda total da Automação ou do banco.

Homologar primeiro em canal privado de teste, com falha controlada: conferir um incidente no painel e um
alerta no Discord. Repetir a mesma falha dentro da mesma hora e conferir que a contagem aumenta sem
nova notificação. Com toggle desligado, o painel continua registrando as falhas. Não usar dados de clientes no teste.
