# E250 — Automação conforme a mockup e opções da lista

Base: `codex/frontend-automacao-hml`. Muda a tela V2, o backend e o motor da automação. As três imagens sobem juntas.

## Abas

| Grupo | Aba | `?aba=` | Mudança |
| --- | --- | --- | --- |
| Assistente de IA | Personalidade (aba inicial) | `personalidade` | Passa a funcionar: perfil, regras de comportamento e parâmetros avançados |
| Assistente de IA | Base de conhecimento | `conhecimento` | Planilha, sem exportar, importar e categorias |
| Assistente de IA | Distribuição | `distribuicao` | Os cartões mudam com a forma de triagem |
| Assistente de IA | Funil e comandos | `geral` | O que sobrou da antiga Comportamento |
| Mensagens automáticas | Mensagens do sistema | `sistema` | Lista compacta, um ícone por mensagem |
| Mensagens automáticas | Regras de envio | `envio` | Horário, modelo da Meta, avaliação e envio proativo |
| Mensagens automáticas | Follow-up e Fidelização | `followUp`, `fidelizacao` | Só o visual |
| — | Avançado (só administrador) | `avancado` | Igual |

A aba Finalização saiu. Tudo dela fica em Gestão › Configurações gerais, inclusive `atendimento.finalizacao_em_massa.*`.

## Chaves novas (migration V145)

| Chave | Padrão | Efeito |
| --- | --- | --- |
| `ia.distribuicao.lista.so_disponiveis` | `true` | A lista tem só quem está disponível (como antes) |
| `ia.distribuicao.lista.atendente_indisponivel` | `ESCOLHA` | `OBRIGATORIO`, `NAO_OBRIGATORIO` ou `ESCOLHA`; só vale com a chave acima desligada |
| `ia.perfil.nome`, `.instrucoes`, `.tom`, `.tamanho` | vazio | Vazio: a automação usa o valor do painel dela |

Com os padrões, nada muda para o cliente até alguém alterar a tela.

## Distribuição

- **Forma de triagem:** a tela grava `transferencia.por_lista`, que é a chave lida pelo motor, e `ia.distribuicao.por_botoes` junto. Antes gravava só a segunda, e a escolha não tinha efeito.
- **Lista:** aparecem só as opções da lista. A pergunta sobre o atendente indisponível aparece com "só disponíveis" desligada.
- **Rodízio:** aparecem só "Como escolher quem recebe" e "Quando ninguém está disponível". Trocar de forma esconde os cartões e não apaga valores.
- **Escolha do cliente:** o segundo botão é "Quero esse atendente", porque o WhatsApp limita o título a 20 caracteres.
- **Escolha sem mais ninguém disponível:** segue o caminho de "ninguém disponível".
- **Quem está indisponível** aparece na lista só pelo nome, sem marcação.

## Férias

Valem sempre; `ia.distribuicao.ferias_substituicao` não é mais lida. Quem está de férias nunca aparece na lista. Um pedido nominal para essa pessoa vai para o rodízio.

A tela não tem mais substituto. O mecanismo continua só no backend, e **substitutos já cadastrados seguem valendo**, sem aparecer na tela.

## Contrato interno

`GET /internal/v1/atendentes/disponiveis?incluirIndisponiveis=true` devolve também os indisponíveis elegíveis, com `disponivel` em cada item: primeiro os disponíveis, na ordem do rodízio; depois os demais, por nome. Sem o parâmetro, a seleção é a mesma de antes.

## Voltar a versão

Se a mensagem "Atendente escolhido indisponível" tiver sido salva, o backend anterior não conhece o tipo `ATENDENTE_ESCOLHIDO_INDISPONIVEL` e recusa o JSON de `automacao.mensagens_sistema`. Remova essa mensagem antes de voltar.

## Pendências conhecidas

- `resumo.limite_diario = 0`: a tela e o CRM dizem "sem limite", mas o motor (`automacao/src/ev05/processar.ts`) trata 0 como limite atingido e não gera resumo.
- No menu de setores, o clique que recebe 409 "sem atendente online" não entra na fila de espera. O mesmo defeito na lista de atendentes foi corrigido aqui.
- "Testar assistente", da mockup, ficou de fora: não há endpoint para isso.
