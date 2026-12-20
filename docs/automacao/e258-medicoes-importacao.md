# E258 — Medições da importação de planilha

Teste: `ImportacaoGrandeIT` (crm-app). Ele gera no próprio teste um `.xlsx` de **50.000 linhas × 5 colunas**
com `SXSSFWorkbook` (Nome, Código, Preço, Estoque, Descrição; 1,48 MB). O arquivo passa pelas rotas
(enviar → análise → prévia → processar). Depois o teste chama o método agendado
(`AgendadorDePlanilhasDoCatalogo.processarImportacao`) até a importação sair de `PROCESSANDO`, como o timer faria.
Lotes de 500 linhas por transação, `rodada-maxima` de 20 s e lease de 2 min, como no `application.yml`.

## Resultado (20/12/2026)

| Medida | Valor |
|---|---|
| Envio + análise + prévia (HTTP) | 0,27 s |
| Job (contagem do total + 100 lotes) | **59,8 s** (1ª execução); 102,6 s (2ª, com outras frentes usando o Docker) |
| Rodadas do agendador | 3 na 1ª (duas pausaram por tempo, com 18.000 e 12.000 linhas; a terceira concluiu); 5 na 2ª |
| Vazão | ~835 linhas/s na 1ª; ~487 linhas/s na 2ª |
| Produtos e eventos `CRIADO` gravados | 50.000 e 50.000 |

Ambiente: notebook de desenvolvimento com Windows 10, Postgres 15 do Testcontainers no Docker Desktop e
outras frentes rodando em paralelo. Isso dá uma ordem de grandeza, não um número de produção.

## Leitura

- O arquivo nunca fica inteiro na memória: o SAX entrega linha a linha e o buffer guarda no máximo um lote
  (500 linhas).
- A primeira rodada lê o arquivo duas vezes: uma para contar o `total` e outra para gravar. Cada rodada
  seguinte relê o arquivo desde o início e pula até o `linha_checkpoint`. Isso custa pouco perto da gravação.
- O custo dominante é a gravação de cada lote, numa transação só:
  - `SELECT` dos códigos existentes;
  - `INSERT` em lote dos produtos;
  - `INSERT` em lote dos eventos;
  - checkpoint condicional;
  - leitura do cancelamento e da flag.
- Próximo passo, se a vazão importar: `reWriteBatchedInserts=true` na URL JDBC do pool geral. O pgjdbc passa a
  mandar o lote como um `INSERT` multi-linha. Fica fora desta frente porque muda o pool de todos os módulos.
