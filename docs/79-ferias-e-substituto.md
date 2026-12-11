# Férias com substituto na distribuição (E242)

Quem está de férias deixa de receber da automação, e quem foi cadastrado como substituto assume no lugar.
**Nasce desligado:** com a chave desligada a distribuição ignora férias e substitutos e executa as mesmas
consultas de antes.

O contrato para a automação está em `docs/21-entrega-contratos-internos-automacao.md`, seção 12.

## Antes de ligar

1. O n8n trata os campos novos e o `409 SEM_ATENDENTE_ONLINE` também no `/transferir` (docs/21 §12).
2. O expediente em Gestão, Configurações gerais, está correto: é ele que define `dentroDoExpediente`.

## Como ligar

Em **Automação**, aba geral, "Regras de comportamento", marque **Respeitar férias e substitutos**
(chave `ia.distribuicao.ferias_substituicao`).

## Como configurar (exemplo da Fêmina)

Em **Gestão, Equipe**, abra a ficha de cada pessoa. O bloco **Férias** aparece com a chave ligada, para gestor e
administrador. Subgestor não agenda, mesmo com a capacidade de editar a equipe.

| Pessoa | "Em férias, quem assume" |
|---|---|
| Atendente de cirurgia (fora do rodízio) | Rodízio |
| Cada atendente do rodízio | o usuário da atendente de cirurgia |

Não mude a liberação para receber da IA: a atendente de cirurgia continua fora do rodízio e só entra nele
enquanto alguém que a tem como substituta estiver de férias.

Em **Agendar férias**, informe a data de início e a de fim. As duas são dias inteiros e inclusivos, no fuso da
instância. Períodos da mesma pessoa não podem se sobrepor. **Cancelar** encerra um período atual ou futuro sem
apagar o registro.

## O que acontece

| Situação | Resultado |
|---|---|
| Cirurgia trabalhando, online ou offline | transferência direta para ela |
| Cirurgia de férias | a transferência direta vai para o rodízio |
| Uma do rodízio de férias | a de cirurgia entra no rodízio no lugar dela |
| As duas do rodízio de férias | o rodízio fica só com a de cirurgia |
| Cirurgia e uma do rodízio de férias | tudo vai para quem sobrou |
| Rodízio sem ninguém online | `409 SEM_ATENDENTE_ONLINE`, e a automação chama `aguardar-atendente` |

O substituto precisa estar ativo, ser atendente ou subgestor, estar **online** no CRM, sem bloqueio da gestão e
não estar de férias. Na transferência direta o substituto não precisa estar online, como em toda transferência
direta.

## O que saber

- **Setor:** quando a transferência pede um setor, o substituto entra se a pessoa de férias for daquele setor,
  mesmo que ele próprio não seja.
- **Atendente vinculado:** quem está de férias é ignorado e a conversa segue o rodízio. Como o vínculo é gravado
  a partir das transferências, o cliente pode ficar vinculado a quem atendeu durante as férias.
- **Transferência manual na tela:** não é bloqueada. O seletor e a lista da equipe mostram "Férias até dd/mm".
- **Feriados:** o CRM não tem cadastro de feriados; `dentroDoExpediente` considera só o horário por dia da semana.

## Como desligar

Desmarque **Respeitar férias e substitutos**. A distribuição volta a ser a de antes na hora, e os períodos e
substitutos continuam guardados para quando for ligada de novo. As respostas mantêm `dentroDoExpediente`, com
`redirecionadoPorFerias` e `destinoEmFerias` sempre `false`.

## Atenção no deploy

As migrations são a `V139` (fila, #388) e a `V140` (férias), depois da `V138` (telefonia), que está na branch de
teste desde o merge de `main` em 10/12/2026. O Flyway do projeto não aceita versão fora de ordem: implante só imagem de uma
branch que já contenha a `V138`. As branches do #388 e do #390, sozinhas, não a contêm.

Antes da renumeração, a fila era a `V137`. Um banco que a tenha recebido, por uma imagem montada à mão, recusa a
subida, porque a versão aplicada não existe mais no código. Pelo histórico do CI, nenhuma imagem com a `V137` foi
publicada.
