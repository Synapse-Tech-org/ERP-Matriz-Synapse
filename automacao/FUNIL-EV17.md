# EV-17 | Classificação automática do funil

## Pedido ao Marcondes: pendência no CRM

> Na configuração do funil, adicione um campo opcional **Quando usar esta etapa** em cada etapa existente e devolva esse texto como `descricao` no `GET /internal/v1/etapas`.
> Na tela de Automação, crie o toggle de classificação (desligado por padrão) e o tempo de inatividade (padrão: 5 min), persistidos por instância e expostos no `GET /internal/v1/automation-config`.

Contrato para implementar no CRM:

| Campo | Onde o TypeScript lê | Tipo e valor inicial |
| --- | --- | --- |
| `funil.classificacao.habilitada` | `parametros[].valor` no `automation-config`, identificado pela `chave` | `BOOLEAN`, `"false"` |
| `funil.classificacao.inatividade_minutos` | `parametros[].valor` no mesmo endpoint | `INT`, `"5"`; faixa de 1 a 1440 minutos |
| `descricao` | Em cada objeto de `GET /internal/v1/etapas`, junto de `id`, `nome`, `ordem` e `resultado` | Texto opcional, até 1.000 caracteres; vazio ou `null` é aceito |

Exemplo de descrição no editor de **Aguardando Medidas**: "Já foram pedidas
as medidas e o cliente ainda não as enviou." O texto pertence à etapa, não
ao nome dela; renomear a etapa mantém a descrição. O contrato de gravação
da etapa do lead não muda.

## Ativação depois que o CRM entregar os campos

1. Na instância escolhida, mantenha a automação geral ligada e configure
   `JEV_API_KEY` no Dokploy. É só a credencial; não há toggle do funil no Dokploy.
2. Depois que o CRM publicar os campos, edite as descrições nas etapas e o tempo
   de inatividade na tela. Não há cadastro manual no banco. A V17 roda apenas
   no banco técnico da automação pelo preparo normal da stack.
3. Desative a escrita de etapas no EV-17 e no EV-05 do n8n antes de ligar o
   toggle no CRM. O resumo do EV-05 pode continuar. Sem a chave de ativação
   no CRM, o TypeScript fica inativo. Quando ligado, considera todos os leads
   elegíveis, sem lista de números.

## O que roda e como testar

- Lê o contexto do lead no CRM em uma transação somente leitura. Busca
  atendimentos em `EM_IA` em que a última mensagem relevante veio da IA e não
  existe atendimento humano ativo para o mesmo lead.
- Envia o trecho recente da conversa e os critérios à JEV, com o mesmo formato
  `Choice` e modelo `jev-latest` do EV-17. A chamada não leva IDs internos de lead,
  atendimento ou mensagem como campos; o texto pode conter dados escritos na conversa.
- A escolha precisa ser válida e diferente da etapa atual. Antes de gravar, o
  executor confere novamente o atendimento, a etapa e o histórico. A escrita
  continua pelo POST idempotente já existente. Sem evidência, mantém a etapa,
  inclusive se o lead está sem etapa.
- No painel, filtre por **Classificação do funil**. Deixe a IA responder a uma
  mensagem com evidência clara, espere a janela e verifique
  `ETAPA_ATUALIZADA_NO_CRM`. Deixe passar outra rodada sem mandar mensagem:
  `CICLO_JA_PROCESSADO` não gasta tokens. Envie nova informação e espere a nova
  pausa: a classificação volta a ser elegível. Se salvar critérios novos, a próxima
  rodada os usa para ciclos novos, sem reclassificar o histórico automaticamente.
- Se o CRM falhar após a decisão, o executor pode tentar novamente só a escrita,
  com a mesma chave e nova conferência. Uma reserva interrompida durante a JEV
  não é repetida automaticamente.

**Limite do escopo:** `Sem Retorno` não é etapa nem decisão da JEV. O provisionamento
da Disbrel já aponta para o filtro de CRM `semRetornoDias`, que mede última interação
em geral. Ele não comprova a regra de sete dias sem resposta do cliente, e este
executor não altera esse filtro.

Para rollback, desative a chave do CRM, espere a rodada em andamento acabar e só
então volte a habilitar a escrita de etapa no n8n.
