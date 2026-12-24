# Avaliacao e respostas de follow-up em homologacao

O TypeScript recebe a finalizacao individual pelo webhook interno do CRM.
No Dokploy da homologacao, configure no mesmo servico da stack:

| Variavel | Valor |
| --- | --- |
| `AUTOMACAO_AVALIACAO_URL` | `http://synapse-automacao-internal:3100/internal/v1/conversa/avaliacao/finalizacao` |
| `AUTOMACAO_AVALIACAO_AUTH_HEADER` | `X-Synapse-Avaliacao-Token` (ou o header ja usado no CRM) |
| `AUTOMACAO_AVALIACAO_TOKEN` | Segredo de homologacao, somente no Environment. A stack entrega o mesmo valor ao CRM e a automacao. |

O caminho acima fica na rede interna (o CRM aceita HTTP para este webhook
especifico). Nao e a mesma URL do repasse de mensagens da Evolution. Trocar
a URL da avaliacao muda o unico destino desse evento: nao mantenha outro
executor enviando a mesma pesquisa. Nao altere as variaveis em producao.

O executor depende da Conversa IA habilitada e de `AUTOMACAO_NUMEROS_TESTE`
com os numeros de homologacao. No CRM, ligue `avaliacao_atendimento.habilitada`
e ative `PEDIDO_DE_AVALIACAO` nas mensagens de sistema. Para o primeiro teste
use um texto simples, sem marcadores, por exemplo: "Como foi seu atendimento?".
Ative `AGRADECIMENTO_PELA_AVALIACAO` para enviar o agradecimento; ele aceita
`{nome}` e `{nota}`. O convite reproduz os tres botoes (Ruim=2, Bom=7,
Otimo=10) sem pedir nota por texto. Atraso configuravel, link e nota digitada
nao fazem parte do contrato atual do EV-08. O convite nao e enviado se o
pedido de reserva proativa do CRM nao for autorizado.

1. Finalize individualmente um atendimento de teste com responsavel humano.
   Veja `AVALIACAO_CONVITE_ENVIADO` e confirme a chegada dos botoes no aparelho.
2. Toque em Bom. Confira a nota 7 no atendimento encerrado, o agradecimento
   (quando ligado) e as etapas `AVALIACAO_NOTA_REGISTRADA` e
   `AVALIACAO_PENDENCIA_ENCERRADA`. Um segundo clique nao grava nem agradece de novo.
3. Em outro convite, mande um texto livre dentro de 180 minutos: encerra sem
   nota e sem passar pela IA. Apos 180 minutos, texto volta ao caminho normal;
   o botao expirado nao grava nota.
4. Teste `#sair`, finalizacao em massa e finalizacao sem responsavel humano.
   Nenhum desses caminhos deve mandar pesquisa.
5. Em um follow-up enviado pelo TypeScript, clique em Nao. A resposta deve
   referenciar a mensagem enviada pelo provedor. Confira
   `FOLLOWUP_RECUSA_REGISTRADA` e o bloqueio nas rodadas seguintes. Se a conversa
   original ainda estiver aberta, ela e finalizada sem pesquisa. Uma conversa
   nova continua aberta. Em outro lead, Sim retoma a conversa e o ciclo segue
   a entrada registrada no CRM; nao apaga recusas anteriores.

A V15 guarda a pendencia no PostgreSQL da automacao. Nao ha reenvio automatico
quando o retorno do provedor e incerto. `ENVIO_ACEITO_PELO_PROVEDOR` e
`REGISTRO_CONCLUIDO_NO_CRM` nao comprovam entrega no aparelho.
