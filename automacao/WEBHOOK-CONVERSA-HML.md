# Repasse de conversa: piloto no crm-teste

O CRM continua recebendo o webhook do provedor. O novo destino **interno** do repasse do CRM,
na rede da mesma stack, e `POST http://synapse-automacao-internal:3100/internal/v1/conversa/eventos`.
Nao cadastrar esta URL na Evolution nem criar um dominio publico. O CRM envia o JSON original,
`X-Synapse-Webhook-Token` e `X-Synapse-Evento-Id` (UUID) a cada tentativa.

## Antes de mudar o destino

1. Publicar e implantar a imagem que contem a rota **somente na homologacao**, mediante autorizacao.
2. Nas envs de `crm-teste`, manter o provedor e a instancia de Evolution de teste.
   Configurar `AUTOMACAO_HABILITADA=true`, `AUTOMACAO_CONVERSA_WEBHOOK_HABILITADO=true`,
   `AUTOMACAO_CONVERSA_MODO=AGENTE_IA` e `AUTOMACAO_CONVERSA_MODELO` (ID de modelo autorizado para a conta).
   Fornecer `OPENAI_API_KEY`, `SYNAPSE_TOKEN_INTERNO` e `AUTOMACAO_WEBHOOK_REPASSE_TOKEN`
   pelo ambiente, nunca no repositorio. O ultimo segredo deve ser o mesmo no backend e no executor.
3. Definir `AUTOMACAO_RESTRICAO_NUMEROS_HABILITADA=true` e `AUTOMACAO_NUMEROS_TESTE`
   com o telefone completo de teste, so digitos (se houver mais de um, separar por virgula).
   Esta lista e da automacao TypeScript: nao mudar a restricao global do WhatsApp do CRM.
4. Preencher os seis prompts no painel do filho (global, router, institucional, triagem, contexto
   e contexto institucional). Se faltar algum, o consumidor nao inicia; nao ha prompt comercial embutido.
   No container da automacao, conferir `GET http://127.0.0.1:3100/health/liveness`:
   `capacidades.conversaDisponivel` deve estar `true`.
5. Somente na janela de teste: anotar o destino anterior de `AUTOMACAO_WEBHOOK_EVENTOS_URL`,
   ajustar para o destino interno acima e conferir `EVOLUTION_REPASSE_AUTOMACAO_HABILITADO=true` no CRM.
   Usar um unico destino. O piloto nao encaminha ao n8n eventos ignorados, inclusive cliques e midias.

## Como verificar

Enviar um texto simples do numero autorizado para um atendimento aberto em `EM_IA`.
No painel, filtrar **Conversa IA**. A resposta HTTP 202 significa que o lote foi aceito;
nao confirma envio nem entrega. Eventos fora da lista, ecos, cliques e midias nao criam rodada.
Para texto elegivel, a automacao enfileira, consulta atendimento e configuracoes, chama o modelo,
reconfere o atendimento, reserva a saida no CRM e usa o provedor do filho. A memoria e por atendimento.

Conferir separadamente a execucao `ENVIADO_E_REGISTRADO`, o registro `RESPOSTA_IA` no CRM e o
recebimento no aparelho. Uma reentrega da mesma mensagem nao deve criar outro envio.
Se houver `ENVIO_SEM_COMPROVANTE` ou `ENVIADO_REGISTRO_CRM_PENDENTE`, consultar CRM e provedor;
nao reenviar automaticamente. `401` indica token incorreto; `503` indica consumidor ou fila indisponivel.

O piloto responde texto: nao executa transferencias, comandos como `#reset`, midias, cliques nem
o chatbot deterministico. Para encerrar o teste, restaurar o destino anterior no CRM e desabilitar
`AUTOMACAO_CONVERSA_WEBHOOK_HABILITADO`. Nao muda follow-up nem sistematicas.
