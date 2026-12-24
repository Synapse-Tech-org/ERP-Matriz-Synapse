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
   Sem `AUTOMACAO_NUMEROS_TESTE`, o agente de conversa aceita contatos validos
   do canal sem alterar a flag compartilhada. Follow-up e sistematicas continuam
   usando a politica de publico propria; nao desative a flag compartilhada para liberar a conversa.
   A autenticacao, a checagem de instancia e as guardas de atendimento continuam ativas.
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
O aviso e opcional. No CRM, em **Automacao > Geral > Parametros avancados**, edite
`automacao.mensagens_sistema`. Acrescente ou atualize este objeto no array existente
(nao duplique a chave nem apague as outras mensagens):

```json
[
  {
    "chave": "TRANSFERENCIA_PARA_ATENDENTE",
    "texto": "Voce foi transferido para {atendente}.",
    "ativo": true
  }
]
```

Salvar o texto no CRM nao exige deploy. `{atendente}` e `{{atendente}}` usam o nome
da pessoa atribuida pelo CRM; `[atendente]` depende da versao com suporte a colchetes.
`{nome}` usa o nome de perfil do contato quando o provedor o informa.
`TRANSFERIDO_AVISO_NAO_CONFIRMADO` nao cancela a atribuicao.

Para repetir o teste, confira o cabecalho da conversa no CRM. A etapa do lead
na lista nao e a confirmacao do status do atendimento. Se a conversa esta com
um humano, use **Transferir > Devolver para IA** (se tiver permissao) e envie
uma nova mensagem comum. O piloto so processa conversas ativas em `EM_IA`;
`ATENDIMENTO_FORA_DA_IA` indica que essa condicao nao foi atendida.

O seletor **Perguntar por preferencia de atendente** grava
`ia.distribuicao.perguntar_preferencia`, que o piloto ainda nao le. Para testar a
lista interativa neste piloto, o parametro que o executor consulta e
`transferencia.por_lista`. Com ele ligado, um pedido sem destino especifico
oferece a lista se houver atendentes elegiveis e o atendimento estiver no horario.

### Lista com atendentes indisponiveis (E250)

So valem com `transferencia.por_lista=true`; sem elas nada muda.

| Chave (`automation-config`) | Valores | Ausente / desconhecido |
| --- | --- | --- |
| `ia.distribuicao.lista.so_disponiveis` | `true` / `false` | `true`: a lista tem so disponiveis |
| `ia.distribuicao.lista.atendente_indisponivel` | `OBRIGATORIO` / `NAO_OBRIGATORIO` / `ESCOLHA` | `ESCOLHA` |

Com `so_disponiveis=false` a automacao chama `GET /internal/v1/atendentes/disponiveis?incluirIndisponiveis=true`
(disponiveis primeiro; cada item traz `disponivel`, ausente = `true`) e envia ate 10 linhas, disponiveis antes.
Rodizio, `atendentes_disponiveis` do contexto da IA, lista fora do expediente, `#sair` e a decisao "ninguem
disponivel" continuam usando so os disponiveis; a unica excecao e que a lista sai mesmo quando so ha indisponiveis.

Ao clicar em um indisponivel, a equipe e a configuracao sao relidas e:

- `OBRIGATORIO`: transfere para a pessoa (o CRM aceita destino offline explicito).
- `NAO_OBRIGATORIO`: `transferir-proximo-humano`, com fila de espera e aviso "sem atendente" como hoje.
- `ESCOLHA`: envia dois botoes, "Atendente disponivel" (como `NAO_OBRIGATORIO`) e "Quero esse atendente"
  (como `OBRIGATORIO`). Texto do CRM: mensagem `ATENDENTE_ESCOLHIDO_INDISPONIVEL` (variaveis `{nome}`, `{atendente}`);
  sem mensagem ativa usa o texto padrao. Sem outro disponivel agora, nao pergunta (seguiria `NAO_OBRIGATORIO`).
  Sem `enviarBotoes`, usa uma lista com as duas opcoes; sem canal interativo, `NAO_OBRIGATORIO`.

Quem ficou disponivel entre a lista e o clique e transferido normalmente; quem nao volta mais do CRM cai no aviso
"sem atendente". Os ids dos botoes sao assinados (HMAC), expiram em 30 minutos e valem so para aquela conversa;
com a lista desligada o clique e recusado (`MODO_LISTA_DESLIGADO`). O resumo do chatbot pendente e repassado
do clique na lista para os botoes, e chega ao CRM depois do segundo clique.
Decisoes novas: `LISTA_ATENDENTE_INDISPONIVEL_ESCOLHIDO`, `LISTA_INDISPONIVEL_PERGUNTA_ENVIADA`,
`LISTA_INDISPONIVEL_TRANSFERIDO_MESMO_ASSIM`, `LISTA_INDISPONIVEL_REDIRECIONADO_PARA_DISPONIVEL`.

### Perfil da assistente vindo do CRM

`ia.perfil.nome|instrucoes|tom|tamanho` tambem chegam em `automation-config`. Um valor nao vazio e valido
sobrescreve o salvo no painel da automacao; vazio, ausente ou invalido (limite/opcoes de `perfil.ts`) e ignorado.

Para indisponibilidade, use `SEM_ATENDENTES_DISPONIVEIS` e `FORA_DO_EXPEDIENTE` no CRM.
Se aparecer `SEM_ATENDENTE_SEM_AVISO_CONFIGURADO`, nao houve atribuicao nem envio.
Ative e salve **Sem atendente disponivel** em **Automacao > Mensagens do sistema** no CRM
para testar o aviso. Para testar a atribuicao, configure um atendente elegivel para a IA.
Nas novas execucoes, o painel exibe a intencao do router, o caminho escolhido, o acionamento
da ferramenta e o desfecho. `ENVIO_ACEITO_PELO_PROVEDOR` nao comprova entrega no aparelho.
`REGISTRO_CONCLUIDO_NO_CRM` confirma a gravacao no CRM separadamente.
Em **Situacao > Descartada**, consulte os motivos e quantidades por repasse autenticado:
`TIPO_IGNORADO`, `FORA_DO_PUBLICO` e `DUPLICADO`. Esses registros nao executam
o fluxo e nao guardam telefone nem conteudo. Execucoes antigas nao ganham etapas retroativas.
O lembrete interno usa o expediente configurado no CRM, ou a FAQ ativa de horario na ausencia
de expediente valido. Usa o fuso da instancia e registra no CRM cinco minutos depois da
proxima abertura, quando existe responsavel. Como no EV-01, a IA recebe nomes e IDs do CRM
e interpreta o pedido em texto livre. Ela deve pedir esclarecimento quando nao ha um
correspondente unico. O executor so aceita um ID presente no catalogo enviado a IA.
O texto do lembrete interno vem de `AUTOMACAO_CONVERSA_LEMBRETE_RETORNO_TEXTO`, pois nao e
uma mensagem enviada ao cliente. Sem expediente interpretavel nao se inventa um horario.

### Saudacao e distribuicao fora do expediente

Na primeira resposta de texto, o modelo recebe a saudacao selecionada no fuso da instancia,
como no EV-01 publicado: Bom dia (05:00), Boa tarde (12:00) ou Boa noite (18:00).
A unica chave e `ia.saudacao.habilitada` (BOOLEAN). Com `false`, a instrucao e
desativada; sem a chave, mantem a saudacao do EV-01. As faixas nao sao editaveis.

Para testar a escolha de setor no WhatsApp, cadastre pelo menos Vendas e Suporte no CRM,
marque os dois como ativos e aptos a receber triagem e atribua atendentes a eles.
Cadastre no CRM `ia.distribuicao.por_setor` (BOOLEAN, padrao `false`) e ligue somente
na instancia de teste. Para autenticar as consultas, preencha
`AUTOMACAO_CRM_EQUIPE_EMAIL` / `AUTOMACAO_CRM_EQUIPE_SENHA` com a conta
tecnica do CRM da instancia que tem `equipe.ver`. As credenciais ficam no Dokploy.
O catalogo vem de `GET /api/v1/setores`; os UUIDs nao precisam ser cadastrados na automacao.
No expediente, a transferencia por nome recebe a lista interna de disponiveis.
Fora do expediente, quando a conta tecnica estiver configurada, a mesma sessao
consulta `GET /api/v1/usuarios` para incluir destinos nominais ativos. Sem essa
conta, o agente so conhece os atendentes retornados pela lista de disponiveis.
A selecao ocorre por botoes quando ha duas ou tres opcoes com nomes curtos, ou por lista.
O executor revalida o setor ao receber o clique e manda somente `setorId` ao rodizio interno.

Com `ia.distribuicao.atendente_vinculado=true`, o CRM tenta primeiro o vinculado
elegivel, mesmo que esteja em outro setor. Na falta dele, o setor escolhido
restringe o rodizio. O executor nao bloqueia a combinacao nem substitui o destino
confirmado pelo CRM. Um 409 por falta de atendente nao vira rodizio global.

A distribuicao fora do expediente nasce desligada. Para ativar, salve
`{"ativa":true}` em `ia.distribuicao.fora_expediente` no CRM. Nao se cadastram
IDs, nomes duplicados ou palavras-chave nessa configuracao. A automacao consulta
os setores ativos e aptos a receber triagem a cada pedido de transferencia fora
do expediente. A IA usa o assunto da conversa para escolher um setor desse
catalogo. O executor valida o ID escolhido, e o CRM seleciona o atendente.
Pedidos por atendente nominal continuam usando a ferramenta existente.

Pode-se informar `avisoFallback` para personalizar o aviso que acompanha a lista.
Sem setor claro, catalogo indisponivel ou setor sem atendente elegivel, oferecemos
a lista de atendentes disponiveis; se estiver vazia, enviamos apenas o aviso.
Nao se usa rodizio global como fallback. Vale a mesma precedencia do vinculado
elegivel sobre o rodizio por setor.
Um JSON invalido desliga apenas esse roteamento e gera uma etapa de diagnostico.
O backend atual ainda exige presenca online nessa operacao automatica. Atribuir
ao vinculado ou ao setor sem exigir presenca depende de contrato novo no CRM.

Validar no aparelho o envio e o clique pela Evolution. O envio de lista e diferente de botoes
rapidos. Nao reproduz a excecao "Outros" de uma pessoa da Estrutural, nem busca atendente
offline fora da lista de disponibilidade. `#resetgeral`, midias e chatbot
deterministico nao fazem parte deste piloto.

Para testar o reset, envie o texto exato configurado no CRM em
`automacao.comando_reset` (normalmente `#reset`). O CRM devolve o atendimento
para a IA; a automacao apaga apenas a memoria da conversa ativa, sem tocar no
historico do CRM. A confirmacao usa `automacao.comando_reset_texto_confirmacao`
quando a chave estiver disponivel no CRM; caso contrario usa o texto legado.
Confira `RESET_MEMORIA_LIMPA`, `REGISTRO_CONCLUIDO_NO_CRM` e `RESET_CONFIRMADO`.

Para testar `#sair`, use um atendimento humano aberto e deixe alguem disponivel.
Envie `#sair` pelo WhatsApp de teste. O painel deve mostrar
`SAIR_AGUARDANDO_ESCOLHA_ATENDENTE`. O CRM finaliza o atendimento anterior e
mantem o historico; a espera fica no PostgreSQL da automacao, sem TTL.
Ao escolher um nome da lista, confira a atribuicao no novo atendimento,
o anterior finalizado e `SAIR_PENDENCIA_CONCLUIDA` nas etapas da execucao do clique.
Se a lista falhar, o atendimento nao e finalizado; confira o codigo do provedor.
Se a escolha chegar sem novo atendimento elegivel, ela nao altera o antigo.
Para diagnosticar um envio, a aba Etapas diferencia `PROVEDOR_LISTA_HTTP_400`
(rejeicao da chamada de lista pelo provedor) e
`PROVEDOR_LISTA_EVOLUTION_SEM_COMPROVANTE` (resposta sem confirmacao do envio).
Nao reenviar automaticamente se o aceite for incerto. O codigo antigo
`ENVIO_SEM_COMPROVANTE` nao guarda a causa original; cruzar com os logs do provedor.

Para consultas internas sem prints, o servico oferece
`GET /internal/v1/operacao/execucoes?fluxoId=conversa-agente` e
`GET /internal/v1/operacao/execucoes/{id}` autenticados com `AUTOMACAO_TOKEN`
no cabecalho `X-Automacao-Token`. Essas rotas nao fazem parte do dominio publico
do painel: execute de dentro da rede da stack. Nao compartilhe o token.

Para consultar de fora da stack, use a API de diagnostico no dominio HTTPS do
painel: `GET /painel/diagnostico/v1/execucoes` e
`GET /painel/diagnostico/v1/execucoes/{id}`. Ela retorna so IDs das execucoes,
status, horarios e codigos de etapa de fluxos TypeScript. Nao inclui conversas,
prompts, destinatarios ou comprovantes; nao permite alterar nem executar fluxos.
O filtro padrao e `conversa-agente`; `fluxoId` tambem aceita
`followup-typescript` e `mensagens-sistematicas`.

Depois de implantar a imagem que inclui a rota, emita a credencial de uma hora
no terminal do container **automacao**, nao no CRM:

```sh
node --input-type=module -e 'const {emitirTokenConsulta}=await import("/app/dist/src/operacao/token-consulta.js"); console.log(emitirTokenConsulta(process.env.AUTOMACAO_TOKEN || ""))'
```

Use somente essa credencial no cabecalho `Authorization: Bearer <token-temporario>`.
O `AUTOMACAO_TOKEN` permanece no container e nao autentica nessa rota externa.
Nao envie a credencial por chat, URL ou Git: forneca por um gerenciador de
segredos ou em arquivo local fora do repositorio. Use um segredo interno forte
e diferente em cada filho. Quem obtiver o token de leitura pode consulta-lo
ate expirar: nao ha revogacao individual neste piloto. Rotacionar
`AUTOMACAO_TOKEN` invalida todos os tokens de leitura emitidos com ele e exige
coordenacao com os consumidores internos. Emita credenciais so quando precisar.

### Diagnostico de configuracao da Disbrel

As rotas abaixo, somente leitura, so existem com `SYNAPSE_TENANT_CODIGO=disbrel`.
As rotas anteriores de execucoes mantem o token e o contrato atuais.

- `GET /painel/diagnostico/v1/prompts`: seis prompts salvos e campos de perfil
  exibidos no painel. Retorna o texto configurado, sem renderizar contexto de
  clientes nem incluir dados de conversas. Nao gravar segredos ou dados de
  clientes nos proprios prompts.
- `GET /painel/diagnostico/v1/etapas`: catalogo de etapas do funil do CRM (nome,
  ordem, resultado e descricao). Nao retorna etapas atribuidas a clientes.
  Para os codigos das etapas de uma execucao, continua valendo `/execucoes/{id}`.

Depois de implantar a imagem mediante autorizacao, emitir um token de
configuracao no container `automacao` da Disbrel (uma hora por padrao):

```sh
node --input-type=module -e 'const {emitirTokenConsultaConfiguracaoDisbrel}=await import("/app/dist/src/operacao/token-consulta.js"); console.log(emitirTokenConsultaConfiguracaoDisbrel(process.env.AUTOMACAO_TOKEN || ""))'
```

Usar com `Authorization: Bearer <token-temporario>` no HTTPS do painel da
Disbrel. Guardar fora do Git, separado de `token-diagnostico.txt`, e nao
enviar pelo chat. O token de execucoes nao abre `/prompts` ou `/etapas`; o
token de configuracao nao abre `/execucoes`. A consulta nao edita nada.

O painel usa o Redis configurado em `AUTOMACAO_REDIS_URL` para manter a sessao
entre reinicios. O cookie guarda apenas o identificador opaco; o painel renova
o token no CRM antes do vencimento, quando ha uma requisicao do painel, e
revalida as permissoes. A sessao dura ate 12 horas, sujeita a revogacao no CRM.
Depois da primeira publicacao desta mudanca, entre novamente para criar
uma sessao no Redis.

Para encerrar o teste, restaurar o destino anterior no CRM, limpar a CA privada e desabilitar
`AUTOMACAO_CONVERSA_WEBHOOK_HABILITADO`. Nao muda follow-up nem sistematicas.
