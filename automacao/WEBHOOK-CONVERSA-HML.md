# Repasse de conversa: piloto no crm-teste

O CRM continua recebendo o webhook do provedor. O novo destino **interno** do repasse do CRM,
na rede da mesma stack, e `POST https://synapse-automacao-repasse-tls:8443/internal/v1/conversa/eventos`. Veja [a instalacao do proxy TLS e da CA](REPASSE-TLS-HML.md).
Nao cadastrar esta URL na Evolution nem criar um dominio publico. O CRM envia o JSON original,
`X-Synapse-Webhook-Token` e `X-Synapse-Evento-Id` (UUID) a cada tentativa.

## Antes de mudar o destino

1. Publicar e implantar a imagem que contem a rota **somente na homologacao**, mediante autorizacao.
2. Nas envs de `crm-teste`, manter o provedor e a instancia de Evolution de teste.
   Configurar `AUTOMACAO_HABILITADA=true`, `AUTOMACAO_CONVERSA_WEBHOOK_HABILITADO=true`,
   `AUTOMACAO_CONVERSA_MODO=AGENTE_IA`. Os modelos seguem o EV-01:
   `AUTOMACAO_CONVERSA_MODELO_ROUTER=gpt-5.6-terra` e `AUTOMACAO_CONVERSA_MODELO_ATENDIMENTO=gpt-6-luna`
   sao os defaults. Confira acesso aos dois modelos na conta; a antiga env de modelo unico nao e mais usada.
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
   ajustar juntos a URL e a CA conforme o roteiro TLS e conferir `EVOLUTION_REPASSE_AUTOMACAO_HABILITADO=true` no CRM.
   Usar um unico destino. O piloto nao encaminha ao n8n eventos ignorados, como midias e cliques de outros fluxos.

## Como verificar

Enviar um texto simples do numero autorizado para um atendimento aberto em `EM_IA`.
No painel, filtrar **Conversa IA**. A resposta HTTP 202 significa que o lote foi aceito;
nao confirma envio nem entrega. Eventos fora da lista, ecos, cliques de outros fluxos e midias nao criam rodada.
Para texto elegivel, a automacao enfileira, consulta atendimento e configuracoes, chama o modelo,
reconfere o atendimento, reserva a saida no CRM e usa o provedor do filho. A memoria e por atendimento.

Conferir separadamente a execucao `ENVIADO_E_REGISTRADO`, o registro `RESPOSTA_IA` no CRM e o
recebimento no aparelho. Uma reentrega da mesma mensagem nao deve criar outro envio.
Se houver `ENVIO_SEM_COMPROVANTE` ou `ENVIADO_REGISTRO_CRM_PENDENTE`, consultar CRM e provedor;
nao reenviar automaticamente. `401` indica token incorreto; `503` indica consumidor ou fila indisponivel.

Para testar transferencia, deixe um atendimento novo em `EM_IA`, um atendente elegivel/disponivel
no CRM e peca um humano em texto. Em rodizio, o CRM escolhe; com triagem por lista, teste pedindo
um humano genericamente, aguarde `LISTA_ATENDENTES_ENVIADA` e clique em uma opcao. Tambem
e possivel pedir explicitamente um atendente disponivel pelo nome. Confira a atribuicao no CRM e
`TRANSFERIDO_NO_CRM` ou `TRANSFERIDO_COM_AVISO_REGISTRADO` no painel.
O aviso e opcional e vem da chave ativa `TRANSFERENCIA_PARA_ATENDENTE`. Para este piloto,
use `{atendente}` quando o nome vier da lista de disponibilidade e `{nome}` quando o provedor
enviar o nome de perfil do contato. `TRANSFERIDO_AVISO_NAO_CONFIRMADO` nao cancela a atribuicao.

Para indisponibilidade, use `SEM_ATENDENTES_DISPONIVEIS` e `FORA_DO_EXPEDIENTE` no CRM.
O lembrete interno usa a FAQ ativa de horario (ex.: "Segunda a sexta das 8h as 18h, sabado das 8h as 12h"),
o fuso `TZ` e registra no CRM cinco minutos depois da proxima abertura, quando existe responsavel.
O texto do lembrete interno vem de `AUTOMACAO_CONVERSA_LEMBRETE_RETORNO_TEXTO`, pois nao e
uma mensagem enviada ao cliente. Sem FAQ interpretavel nao se inventa um horario.

Validar no aparelho o envio e o clique pela Evolution. O envio de lista e diferente de botoes
rapidos. Nao reproduz a excecao "Outros" de uma pessoa da Estrutural, nem busca atendente
offline fora da lista de disponibilidade. Comandos como `#reset`, midias e chatbot
deterministico nao fazem parte deste piloto.
Para encerrar o teste, restaurar o destino anterior no CRM, limpar a CA privada e desabilitar
`AUTOMACAO_CONVERSA_WEBHOOK_HABILITADO`. Nao muda follow-up nem sistematicas.
