# EV-13 e EV-16 em homologacao

O CRM segue como unica entrada. A automacao so trata midia de numeros autorizados
e atendimentos ativos em modo IA. Comandos, cliques e avaliacoes pendentes
continuam fora do buffer normal. `#reset` e `#sair` invalidam o lote anterior.

## Configuracao no Dokploy

O agente ja usa `OPENAI_API_KEY` e as credenciais do provedor. Opcoes no Environment:

| Variavel | Padrao ou formato |
| --- | --- |
| `AUTOMACAO_CONVERSA_BUFFER_SEGUNDOS` | 10 segundos apos a ultima mensagem, aceita de 1 a 30 |
| `AUTOMACAO_REDIS_URL` | Redis ja compartilhado com a stack; padrao `redis://redis:6379` |
| `AUTOMACAO_CONVERSA_MODELO_TRANSCRICAO` | `gpt-transcribe`. O n8n publicado usa o padrao `whisper-1`, hoje depreciado. |
| `AUTOMACAO_CONVERSA_MODELO_IMAGEM` | `gpt-4o-mini`, como no EV-13 publicado |
| `AUTOMACAO_CONVERSA_PROMPT_IMAGEM` | Opcional; substitui a instrucao objetiva do EV-13 |
| `AUTOMACAO_CONVERSA_MIDIA_HOSTS_ZAPI` | Apenas para Z-API: hosts exatos dos arquivos, separados por virgula, sem URL ou caminho |

Audio de ate 16 MiB e imagem JPEG/PNG/WebP de ate 5 MiB sao interpretados pela
OpenAI. PDF de ate 8 MiB e extraido localmente; PDF escaneado sem texto, outros
documentos e video nao sao interpretados. O EV-16 guarda a fila temporaria no
Redis. O painel mostra codigos, sem binarios, URLs ou textos extraidos.
Limites: 12 mensagens e 3 midias por lote. Uma entrada durante o processamento
fica no proximo lote. Lote interrompido depois de reservado nao e reenviado
automaticamente, porque o envio anterior pode ter sido aceito.

Se a HML estiver na versao do buffer PostgreSQL, antes de trocar a imagem pare
de enviar mensagens de teste e deixe os lotes antigos terminarem. A nova
versao nao le, copia ou apaga a fila da V16; a migracao fica intacta por
checksum. Avaliacoes e o historico operacional continuam no PostgreSQL.

## Teste

1. Em atendimento com IA, mande dois textos em menos de 10 segundos. Confira
   `CONVERSA_AGUARDANDO_BUFFER` em cada entrada e apenas um lote com
   `BUFFER_LOTE_AGREGADO`, um aceite do provedor e um registro no CRM.
2. No mesmo atendimento, teste audio, imagem legendada e PDF com texto. Veja
   `MIDIA_PROCESSADA` e confirme que a resposta leva em conta o conteudo.
3. Envie um PDF escaneado junto de uma pergunta em texto. Confira
   `PDF_SEM_TEXTO` e confirme que a pergunta em texto ainda pode ser respondida.
4. Repita o repasse do mesmo ID somente no fixture ou no piloto controlado.
   Confira `DUPLICADO`, sem novo envio. Mande mensagem em outra conversa e
   confira que ela nao entra no mesmo lote.
