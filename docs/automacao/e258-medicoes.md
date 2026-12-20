# E258 — medições do catálogo de produtos (`MassaDeProdutosIT`)

Gerado pelo teste em 2026-12-20. Massa: 100000 produtos (90% ativos), 50 colunas ativas (5 padrão + 45), `generate_series` só no teste; carga + `VACUUM ANALYZE` em 77 s. Postgres 15 em Testcontainers (pool de 2 conexões), máquina de desenvolvimento.

Tempos de ponta a ponta pela API (HTTP + JSON + banco), 7 repetições após 2 de aquecimento. A asserção é `mediana < meta × 1.5` (folga para CI compartilhado).

| Cenário | Mediana (ms) | Máximo (ms) | Meta (ms) |
|---|---:|---:|---:|
| 1a pagina por nome (50) | 16 | 19 | 300 |
| pagina no meio (cursor em 50 mil) | 14 | 19 | 300 |
| busca da tela, 1 termo (furadeira) | 81 | 87 | 300 |
| busca da tela, 2 termos (furadeira impacto) | 19 | 24 | 300 |
| busca da IA, pergunta natural | 57 | 113 | 150 |
| contagem (consulta fria, sem o cache de 15 s) | 27 | 64 | 300 |
| sincronizacao, retrato de 500 | 65 | 95 | 1000 |

## Planos (`EXPLAIN (ANALYZE, BUFFERS)`)

Consultas equivalentes às dos adaptadores JDBC, com os valores literais.

### 1a pagina por nome

```
Limit  (cost=0.42..55.85 rows=51 width=181) (actual time=0.041..0.408 rows=51 loops=1)
  Buffers: shared hit=54
  ->  Nested Loop Left Join  (cost=0.42..108684.32 rows=100000 width=181) (actual time=0.040..0.404 rows=51 loops=1)
        Join Filter: (i.id = p.imagem_principal_id)
        Buffers: shared hit=54
        ->  Index Scan using ix_produto_lista_nome on produto p  (cost=0.42..106423.57 rows=100000 width=1527) (actual time=0.017..0.057 rows=51 loops=1)
              Buffers: shared hit=54
        ->  Materialize  (cost=0.00..10.76 rows=1 width=48) (actual time=0.000..0.000 rows=0 loops=51)
              ->  Seq Scan on produto_imagem i  (cost=0.00..10.75 rows=1 width=48) (actual time=0.002..0.002 rows=0 loops=1)
                    Filter: ((status)::text = 'PRONTA'::text)
Planning:
  Buffers: shared hit=8
Planning Time: 0.213 ms
Execution Time: 0.464 ms
```

### pagina no meio

```
Limit  (cost=0.42..108.01 rows=51 width=181) (actual time=0.059..0.472 rows=51 loops=1)
  Buffers: shared hit=53 read=1
  ->  Nested Loop Left Join  (cost=0.42..103374.19 rows=49000 width=181) (actual time=0.059..0.467 rows=51 loops=1)
        Join Filter: (i.id = p.imagem_principal_id)
        Buffers: shared hit=53 read=1
        ->  Index Scan using ix_produto_lista_nome on produto p  (cost=0.42..102260.94 rows=49000 width=1527) (actual time=0.037..0.081 rows=51 loops=1)
              Index Cond: (ROW((nome_ordem)::text, id) > ROW('martelo compacta black decker 11223'::text, '901b25ea-eddc-4442-828c-5b3d10dcb70b'::uuid))
              Buffers: shared hit=53 read=1
        ->  Materialize  (cost=0.00..10.76 rows=1 width=48) (actual time=0.000..0.000 rows=0 loops=51)
              ->  Seq Scan on produto_imagem i  (cost=0.00..10.75 rows=1 width=48) (actual time=0.002..0.002 rows=0 loops=1)
                    Filter: ((status)::text = 'PRONTA'::text)
Planning:
  Buffers: shared hit=8
Planning Time: 0.284 ms
Execution Time: 0.526 ms
```

### busca da tela, 1 termo

```
Limit  (cost=0.42..1078.75 rows=51 width=181) (actual time=101.541..101.988 rows=51 loops=1)
  Buffers: shared hit=19385 read=16051 written=2
  ->  Nested Loop Left Join  (cost=0.42..106797.97 rows=5051 width=181) (actual time=101.540..101.984 rows=51 loops=1)
        Join Filter: (i.id = p.imagem_principal_id)
        Buffers: shared hit=19385 read=16051 written=2
        ->  Index Scan using ix_produto_lista_nome on produto p  (cost=0.42..106673.57 rows=5051 width=1527) (actual time=101.506..101.652 rows=51 loops=1)
              Filter: (busca ~~ '%furadeira%'::text)
              Rows Removed by Filter: 35000
              Buffers: shared hit=19385 read=16051 written=2
        ->  Materialize  (cost=0.00..10.76 rows=1 width=48) (actual time=0.000..0.000 rows=0 loops=51)
              ->  Seq Scan on produto_imagem i  (cost=0.00..10.75 rows=1 width=48) (actual time=0.005..0.005 rows=0 loops=1)
                    Filter: ((status)::text = 'PRONTA'::text)
Planning:
  Buffers: shared hit=8
Planning Time: 0.308 ms
Execution Time: 102.064 ms
```

### busca da tela, 2 termos

```
Limit  (cost=2354.50..2354.63 rows=51 width=181) (actual time=6.475..6.482 rows=51 loops=1)
  Buffers: shared hit=609
  ->  Sort  (cost=2354.50..2356.03 rows=612 width=181) (actual time=6.474..6.478 rows=51 loops=1)
        Sort Key: p.nome_ordem, p.id
        Sort Method: top-N heapsort  Memory: 202kB
        Buffers: shared hit=609
        ->  Nested Loop Left Join  (cost=162.27..2334.08 rows=612 width=181) (actual time=2.437..6.087 rows=500 loops=1)
              Join Filter: (i.id = p.imagem_principal_id)
              Buffers: shared hit=609
              ->  Bitmap Heap Scan on produto p  (cost=162.27..2309.56 rows=612 width=1527) (actual time=2.411..2.887 rows=500 loops=1)
                    Recheck Cond: ((busca ~~ '%furadeira%'::text) AND (busca ~~ '%impacto%'::text) AND (excluido_em IS NULL))
                    Heap Blocks: exact=500
                    Buffers: shared hit=609
                    ->  Bitmap Index Scan on ix_produto_busca  (cost=0.00..162.12 rows=612 width=0) (actual time=2.349..2.350 rows=500 loops=1)
                          Index Cond: ((busca ~~ '%furadeira%'::text) AND (busca ~~ '%impacto%'::text))
                          Buffers: shared hit=109
              ->  Materialize  (cost=0.00..10.76 rows=1 width=48) (actual time=0.000..0.000 rows=0 loops=500)
                    ->  Seq Scan on produto_imagem i  (cost=0.00..10.75 rows=1 width=48) (actual time=0.005..0.005 rows=0 loops=1)
                          Filter: ((status)::text = 'PRONTA'::text)
Planning:
  Buffers: shared hit=8
Planning Time: 0.397 ms
Execution Time: 6.698 ms
```

### busca da IA, fase 1 (todos os termos)

```
Limit  (cost=2874.17..2874.19 rows=10 width=177) (actual time=2.126..2.129 rows=0 loops=1)
  Buffers: shared hit=122
  ->  Sort  (cost=2874.17..2874.42 rows=100 width=177) (actual time=2.124..2.127 rows=0 loops=1)
        Sort Key: ((((((word_similarity('furadeira'::text, p_1.busca) + word_similarity('impacto'::text, p_1.busca)) + word_similarity('sem'::text, p_1.busca)) + word_similarity('fio'::text, p_1.busca)) + (CASE WHEN (((p_1.codigo IS NOT NULL) AND (upper((p_1.codigo)::text) = 'VOCE TEM FURADEIRA DE IMPACTO SEM FIO?'::text))) THEN 1.0 ELSE '0'::numeric END)::double precision) + (CASE WHEN ((p_1.busca ~~ '%furadeira%'::text) AND (p_1.busca ~~ '%impacto%'::text) AND (p_1.busca ~~ '%sem%'::text) AND (p_1.busca ~~ '%fio%'::text)) THEN 0.3 ELSE '0'::numeric END)::double precision)) DESC, p_1.nome_ordem, p.id
        Sort Method: quicksort  Memory: 25kB
        Buffers: shared hit=122
        ->  Nested Loop Left Join  (cost=2042.92..2872.00 rows=100 width=177) (actual time=2.119..2.121 rows=0 loops=1)
              Join Filter: (i.id = p_1.imagem_principal_id)
              Buffers: shared hit=122
              ->  Nested Loop  (cost=2042.92..2855.25 rows=100 width=1649) (actual time=2.118..2.120 rows=0 loops=1)
                    Buffers: shared hit=122
                    ->  Limit  (cost=2042.50..2042.75 rows=100 width=201) (actual time=2.117..2.119 rows=0 loops=1)
                          Buffers: shared hit=122
                          ->  Sort  (cost=2042.50..2043.65 rows=460 width=201) (actual time=2.117..2.118 rows=0 loops=1)
                                Sort Key: (((p_1.codigo IS NOT NULL) AND (upper((p_1.codigo)::text) = 'VOCE TEM FURADEIRA DE IMPACTO SEM FIO?'::text))) DESC, ((((((p_1.busca ~~ '%furadeira%'::text))::integer + ((p_1.busca ~~ '%impacto%'::text))::integer) + ((p_1.busca ~~ '%sem%'::text))::integer) + ((p_1.busca ~~ '%fio%'::text))::integer)) DESC, p_1.nome_ordem, p_1.id
                                Sort Method: quicksort  Memory: 25kB
                                Buffers: shared hit=122
                                ->  Bitmap Heap Scan on produto p_1  (cost=188.81..2024.92 rows=460 width=201) (actual time=2.113..2.114 rows=0 loops=1)
                                      Recheck Cond: (((busca ~~ '%furadeira%'::text) AND (busca ~~ '%impacto%'::text) AND (busca ~~ '%sem%'::text) AND (busca ~~ '%fio%'::text) AND (excluido_em IS NULL)) OR ((upper((codigo)::text) = 'VOCE TEM FURADEIRA DE IMPACTO SEM FIO?'::text) AND (excluido_em IS NULL)))
                                      Filter: ativo
                                      Buffers: shared hit=122
                                      ->  BitmapOr  (cost=188.81..188.81 rows=511 width=0) (actual time=2.110..2.111 rows=0 loops=1)
                                            Buffers: shared hit=122
                                            ->  Bitmap Index Scan on ix_produto_busca  (cost=0.00..184.16 rows=11 width=0) (actual time=2.090..2.090 rows=0 loops=1)
                                                  Index Cond: ((busca ~~ '%furadeira%'::text) AND (busca ~~ '%impacto%'::text) AND (busca ~~ '%sem%'::text) AND (busca ~~ '%fio%'::text))
                                                  Buffers: shared hit=119
                                            ->  Bitmap Index Scan on uq_produto_codigo  (cost=0.00..4.43 rows=500 width=0) (actual time=0.018..0.018 rows=0 loops=1)
                                                  Index Cond: (upper((codigo)::text) = 'VOCE TEM FURADEIRA DE IMPACTO SEM FIO?'::text)
                                                  Buffers: shared hit=3
                    ->  Index Scan using produto_pkey on produto p  (cost=0.42..8.12 rows=1 width=1452) (never executed)
                          Index Cond: (id = p_1.id)
              ->  Materialize  (cost=0.00..10.76 rows=1 width=48) (never executed)
                    ->  Seq Scan on produto_imagem i  (cost=0.00..10.75 rows=1 width=48) (never executed)
                          Filter: ((status)::text = 'PRONTA'::text)
Planning:
  Buffers: shared hit=19
Planning Time: 0.814 ms
Execution Time: 2.370 ms
```

### busca da IA, fase 2 (qualquer termo, teto 2000)

```
Limit  (cost=2633.40..2633.43 rows=10 width=177) (actual time=34.733..34.737 rows=10 loops=1)
  Buffers: shared hit=2056 read=1189
  ->  Sort  (cost=2633.40..2633.65 rows=100 width=177) (actual time=34.732..34.734 rows=10 loops=1)
        Sort Key: ((((((word_similarity('furadeira'::text, c.busca) + word_similarity('impacto'::text, c.busca)) + word_similarity('sem'::text, c.busca)) + word_similarity('fio'::text, c.busca)) + (CASE WHEN (((c.codigo IS NOT NULL) AND (upper((c.codigo)::text) = 'VOCE TEM FURADEIRA DE IMPACTO SEM FIO?'::text))) THEN 1.0 ELSE '0'::numeric END)::double precision) + (CASE WHEN ((c.busca ~~ '%furadeira%'::text) AND (c.busca ~~ '%impacto%'::text) AND (c.busca ~~ '%sem%'::text) AND (c.busca ~~ '%fio%'::text)) THEN 0.3 ELSE '0'::numeric END)::double precision)) DESC, c.nome_ordem, p.id
        Sort Method: top-N heapsort  Memory: 45kB
        Buffers: shared hit=2056 read=1189
        ->  Nested Loop Left Join  (cost=1802.16..2631.24 rows=100 width=177) (actual time=26.701..34.543 rows=100 loops=1)
              Join Filter: (i.id = c.imagem_principal_id)
              Buffers: shared hit=2056 read=1189
              ->  Nested Loop  (cost=1802.16..2614.49 rows=100 width=1649) (actual time=26.522..27.125 rows=100 loops=1)
                    Buffers: shared hit=2056 read=1189
                    ->  Limit  (cost=1801.74..1801.99 rows=100 width=201) (actual time=26.460..26.496 rows=100 loops=1)
                          Buffers: shared hit=1656 read=1189
                          ->  Sort  (cost=1801.74..1806.74 rows=2000 width=201) (actual time=26.460..26.482 rows=100 loops=1)
                                Sort Key: (((c.codigo IS NOT NULL) AND (upper((c.codigo)::text) = 'VOCE TEM FURADEIRA DE IMPACTO SEM FIO?'::text))) DESC, ((((((c.busca ~~ '%furadeira%'::text))::integer + ((c.busca ~~ '%impacto%'::text))::integer) + ((c.busca ~~ '%sem%'::text))::integer) + ((c.busca ~~ '%fio%'::text))::integer)) DESC, c.nome_ordem, c.id
                                Sort Method: top-N heapsort  Memory: 69kB
                                Buffers: shared hit=1656 read=1189
                                ->  Subquery Scan on c  (cost=0.00..1725.30 rows=2000 width=201) (actual time=0.081..24.623 rows=2000 loops=1)
                                      Buffers: shared hit=1656 read=1189
                                      ->  Limit  (cost=0.00..1640.30 rows=2000 width=207) (actual time=0.079..21.892 rows=2000 loops=1)
                                            Buffers: shared hit=1656 read=1189
                                            ->  Seq Scan on produto p_1  (cost=0.00..27580.00 rows=33628 width=207) (actual time=0.078..21.700 rows=2000 loops=1)
                                                  Filter: (ativo AND (excluido_em IS NULL) AND ((busca ~~ '%furadeira%'::text) OR (busca ~~ '%impacto%'::text) OR (busca ~~ '%sem%'::text) OR (busca ~~ '%fio%'::text) OR ((codigo IS NOT NULL) AND (upper((codigo)::text) = 'VOCE TEM FURADEIRA DE IMPACTO SEM FIO?'::text))))
                                                  Rows Removed by Filter: 9060
                                                  Buffers: shared hit=1656 read=1189
                    ->  Index Scan using produto_pkey on produto p  (cost=0.42..8.12 rows=1 width=1452) (actual time=0.005..0.005 rows=1 loops=100)
                          Index Cond: (id = c.id)
                          Buffers: shared hit=400
              ->  Materialize  (cost=0.00..10.76 rows=1 width=48) (actual time=0.000..0.000 rows=0 loops=100)
                    ->  Seq Scan on produto_imagem i  (cost=0.00..10.75 rows=1 width=48) (actual time=0.004..0.004 rows=0 loops=1)
                          Filter: ((status)::text = 'PRONTA'::text)
Planning:
  Buffers: shared hit=22
Planning Time: 0.734 ms
Execution Time: 34.913 ms
```

### contagem

```
Aggregate  (cost=7070.24..7070.25 rows=1 width=16) (actual time=18.279..18.280 rows=1 loops=1)
  Buffers: shared hit=1202
  ->  Index Only Scan using ix_produto_lista_ativo_nome on produto  (cost=0.42..6570.24 rows=100000 width=1) (actual time=0.040..12.100 rows=100000 loops=1)
        Heap Fetches: 2
        Buffers: shared hit=1202
Planning:
  Buffers: shared hit=4
Planning Time: 0.179 ms
Execution Time: 18.328 ms
```

### sincronizacao, retrato de 500

```
Limit  (cost=0.42..359.69 rows=501 width=132) (actual time=0.112..4.493 rows=501 loops=1)
  Buffers: shared hit=598
  ->  Nested Loop Left Join  (cost=0.42..64566.19 rows=90037 width=132) (actual time=0.112..4.452 rows=501 loops=1)
        Join Filter: (i.id = p.imagem_principal_id)
        Buffers: shared hit=598
        ->  Index Scan Backward using ix_produto_lista_atualizado on produto p  (cost=0.42..62529.61 rows=90037 width=1485) (actual time=0.076..0.700 rows=501 loops=1)
              Index Cond: (ROW(atualizado_em, id) > ROW('1969-12-31 21:00:00-03'::timestamp with time zone, '00000000-0000-0000-0000-000000000000'::uuid))
              Filter: ativo
              Rows Removed by Filter: 47
              Buffers: shared hit=598
        ->  Materialize  (cost=0.00..10.76 rows=1 width=48) (actual time=0.000..0.000 rows=0 loops=501)
              ->  Seq Scan on produto_imagem i  (cost=0.00..10.75 rows=1 width=48) (actual time=0.004..0.005 rows=0 loops=1)
                    Filter: ((status)::text = 'PRONTA'::text)
Planning:
  Buffers: shared hit=8
Planning Time: 0.390 ms
Execution Time: 4.601 ms
```
