# E258 — medições do catálogo de produtos (`MassaDeProdutosIT`)

Gerado pelo teste em 2026-12-20. Massa: 100000 produtos (90% ativos), 50 colunas ativas (5 padrão + 45), `generate_series` só no teste; carga + `VACUUM ANALYZE` em 62 s. Postgres 15 em Testcontainers (pool de 2 conexões), máquina de desenvolvimento.

Tempos de ponta a ponta pela API (HTTP + JSON + banco), 7 repetições após 2 de aquecimento. A asserção é `mediana < meta × 1.5` (folga para CI compartilhado).

| Cenário | Mediana (ms) | Máximo (ms) | Meta (ms) |
|---|---:|---:|---:|
| 1a pagina por nome (50) | 13 | 16 | 300 |
| pagina no meio (cursor em 50 mil) | 12 | 13 | 300 |
| busca da tela, 1 termo (furadeira) | 78 | 86 | 300 |
| busca da tela, 2 termos (furadeira impacto) | 18 | 22 | 300 |
| busca da IA, pergunta natural | 44 | 53 | 150 |
| contagem (consulta fria, sem o cache de 15 s) | 9 | 11 | 300 |
| sincronizacao, retrato de 500 | 33 | 40 | 1000 |

## Planos (`EXPLAIN (ANALYZE, BUFFERS)`)

Consultas equivalentes às dos adaptadores JDBC, com os valores literais.

### 1a pagina por nome

```
Limit  (cost=0.42..62.85 rows=51 width=181) (actual time=0.042..0.423 rows=51 loops=1)
  Buffers: shared hit=53 read=2
  ->  Nested Loop Left Join  (cost=0.42..122409.41 rows=100000 width=181) (actual time=0.041..0.418 rows=51 loops=1)
        Join Filter: (i.id = p.imagem_principal_id)
        Buffers: shared hit=53 read=2
        ->  Index Scan using ix_produto_lista_nome on produto p  (cost=0.42..120158.40 rows=100000 width=1527) (actual time=0.015..0.066 rows=51 loops=1)
              Buffers: shared hit=52 read=2
        ->  Materialize  (cost=0.00..1.00 rows=1 width=48) (actual time=0.000..0.000 rows=0 loops=51)
              Buffers: shared hit=1
              ->  Seq Scan on produto_imagem i  (cost=0.00..1.00 rows=1 width=48) (actual time=0.005..0.005 rows=0 loops=1)
                    Filter: ((status)::text = 'PRONTA'::text)
                    Buffers: shared hit=1
Planning:
  Buffers: shared hit=3
Planning Time: 0.199 ms
Execution Time: 0.480 ms
```

### pagina no meio

```
Limit  (cost=0.42..114.74 rows=51 width=181) (actual time=0.045..0.392 rows=51 loops=1)
  Buffers: shared hit=54 read=1
  ->  Nested Loop Left Join  (cost=0.42..109835.23 rows=49000 width=181) (actual time=0.045..0.388 rows=51 loops=1)
        Join Filter: (i.id = p.imagem_principal_id)
        Buffers: shared hit=54 read=1
        ->  Index Scan using ix_produto_lista_nome on produto p  (cost=0.42..108731.72 rows=49000 width=1527) (actual time=0.026..0.054 rows=51 loops=1)
              Index Cond: (ROW((nome_ordem)::text, id) > ROW('martelo compacta black decker 11223'::text, '961dffdb-0229-41c6-bc09-331db2bd578f'::uuid))
              Buffers: shared hit=53 read=1
        ->  Materialize  (cost=0.00..1.00 rows=1 width=48) (actual time=0.000..0.000 rows=0 loops=51)
              Buffers: shared hit=1
              ->  Seq Scan on produto_imagem i  (cost=0.00..1.00 rows=1 width=48) (actual time=0.003..0.003 rows=0 loops=1)
                    Filter: ((status)::text = 'PRONTA'::text)
                    Buffers: shared hit=1
Planning:
  Buffers: shared hit=3
Planning Time: 0.143 ms
Execution Time: 0.434 ms
```

### busca da tela, 1 termo

```
Limit  (cost=0.42..1217.34 rows=51 width=181) (actual time=61.984..62.421 rows=51 loops=1)
  Buffers: shared hit=19705 read=15816 written=2
  ->  Nested Loop Left Join  (cost=0.42..120523.05 rows=5051 width=181) (actual time=61.984..62.416 rows=51 loops=1)
        Join Filter: (i.id = p.imagem_principal_id)
        Buffers: shared hit=19705 read=15816 written=2
        ->  Index Scan using ix_produto_lista_nome on produto p  (cost=0.42..120408.40 rows=5051 width=1527) (actual time=61.943..62.080 rows=51 loops=1)
              Filter: (busca ~~ '%furadeira%'::text)
              Rows Removed by Filter: 35000
              Buffers: shared hit=19704 read=15816 written=2
        ->  Materialize  (cost=0.00..1.00 rows=1 width=48) (actual time=0.000..0.001 rows=0 loops=51)
              Buffers: shared hit=1
              ->  Seq Scan on produto_imagem i  (cost=0.00..1.00 rows=1 width=48) (actual time=0.007..0.007 rows=0 loops=1)
                    Filter: ((status)::text = 'PRONTA'::text)
                    Buffers: shared hit=1
Planning:
  Buffers: shared hit=3
Planning Time: 0.208 ms
Execution Time: 62.487 ms
```

### busca da tela, 2 termos

```
Limit  (cost=2880.66..2880.78 rows=51 width=181) (actual time=5.944..5.950 rows=51 loops=1)
  Buffers: shared hit=611
  ->  Sort  (cost=2880.66..2882.57 rows=765 width=181) (actual time=5.943..5.946 rows=51 loops=1)
        Sort Key: p.nome_ordem, p.id
        Sort Method: top-N heapsort  Memory: 202kB
        Buffers: shared hit=611
        ->  Nested Loop Left Join  (cost=179.84..2855.13 rows=765 width=181) (actual time=1.981..5.550 rows=500 loops=1)
              Join Filter: (i.id = p.imagem_principal_id)
              Buffers: shared hit=611
              ->  Bitmap Heap Scan on produto p  (cost=179.84..2836.92 rows=765 width=1527) (actual time=1.963..2.446 rows=500 loops=1)
                    Recheck Cond: ((busca ~~ '%furadeira%'::text) AND (busca ~~ '%impacto%'::text) AND (excluido_em IS NULL))
                    Heap Blocks: exact=500
                    Buffers: shared hit=610
                    ->  Bitmap Index Scan on ix_produto_busca  (cost=0.00..179.65 rows=765 width=0) (actual time=1.921..1.922 rows=500 loops=1)
                          Index Cond: ((busca ~~ '%furadeira%'::text) AND (busca ~~ '%impacto%'::text))
                          Buffers: shared hit=110
              ->  Materialize  (cost=0.00..1.00 rows=1 width=48) (actual time=0.000..0.000 rows=0 loops=500)
                    Buffers: shared hit=1
                    ->  Seq Scan on produto_imagem i  (cost=0.00..1.00 rows=1 width=48) (actual time=0.004..0.004 rows=0 loops=1)
                          Filter: ((status)::text = 'PRONTA'::text)
                          Buffers: shared hit=1
Planning:
  Buffers: shared hit=3
Planning Time: 0.283 ms
Execution Time: 6.130 ms
```

### busca da IA, fase 1 (todos os termos)

```
Limit  (cost=2915.95..2915.97 rows=10 width=177) (actual time=1.938..1.940 rows=0 loops=1)
  Buffers: shared hit=123
  ->  Sort  (cost=2915.95..2916.20 rows=100 width=177) (actual time=1.938..1.939 rows=0 loops=1)
        Sort Key: ((((((word_similarity('furadeira'::text, p_1.busca) + word_similarity('impacto'::text, p_1.busca)) + word_similarity('sem'::text, p_1.busca)) + word_similarity('fio'::text, p_1.busca)) + (CASE WHEN (((p_1.codigo IS NOT NULL) AND (upper((p_1.codigo)::text) = 'VOCE TEM FURADEIRA DE IMPACTO SEM FIO?'::text))) THEN 1.0 ELSE '0'::numeric END)::double precision) + (CASE WHEN ((p_1.busca ~~ '%furadeira%'::text) AND (p_1.busca ~~ '%impacto%'::text) AND (p_1.busca ~~ '%sem%'::text) AND (p_1.busca ~~ '%fio%'::text)) THEN 0.3 ELSE '0'::numeric END)::double precision)) DESC, p_1.nome_ordem, p.id
        Sort Method: quicksort  Memory: 25kB
        Buffers: shared hit=123
        ->  Nested Loop Left Join  (cost=2086.45..2913.79 rows=100 width=177) (actual time=1.935..1.936 rows=0 loops=1)
              Join Filter: (i.id = p_1.imagem_principal_id)
              Buffers: shared hit=123
              ->  Nested Loop  (cost=2086.45..2906.78 rows=100 width=1649) (actual time=1.935..1.936 rows=0 loops=1)
                    Buffers: shared hit=123
                    ->  Limit  (cost=2086.03..2086.28 rows=100 width=201) (actual time=1.935..1.935 rows=0 loops=1)
                          Buffers: shared hit=123
                          ->  Sort  (cost=2086.03..2087.19 rows=463 width=201) (actual time=1.934..1.935 rows=0 loops=1)
                                Sort Key: (((p_1.codigo IS NOT NULL) AND (upper((p_1.codigo)::text) = 'VOCE TEM FURADEIRA DE IMPACTO SEM FIO?'::text))) DESC, ((((((p_1.busca ~~ '%furadeira%'::text))::integer + ((p_1.busca ~~ '%impacto%'::text))::integer) + ((p_1.busca ~~ '%sem%'::text))::integer) + ((p_1.busca ~~ '%fio%'::text))::integer)) DESC, p_1.nome_ordem, p_1.id
                                Sort Method: quicksort  Memory: 25kB
                                Buffers: shared hit=123
                                ->  Bitmap Heap Scan on produto p_1  (cost=204.89..2068.34 rows=463 width=201) (actual time=1.932..1.932 rows=0 loops=1)
                                      Recheck Cond: (((busca ~~ '%furadeira%'::text) AND (busca ~~ '%impacto%'::text) AND (busca ~~ '%sem%'::text) AND (busca ~~ '%fio%'::text) AND (excluido_em IS NULL)) OR ((upper((codigo)::text) = 'VOCE TEM FURADEIRA DE IMPACTO SEM FIO?'::text) AND (excluido_em IS NULL)))
                                      Filter: ativo
                                      Buffers: shared hit=123
                                      ->  BitmapOr  (cost=204.89..204.89 rows=515 width=0) (actual time=1.931..1.932 rows=0 loops=1)
                                            Buffers: shared hit=123
                                            ->  Bitmap Index Scan on ix_produto_busca  (cost=0.00..200.23 rows=15 width=0) (actual time=1.918..1.918 rows=0 loops=1)
                                                  Index Cond: ((busca ~~ '%furadeira%'::text) AND (busca ~~ '%impacto%'::text) AND (busca ~~ '%sem%'::text) AND (busca ~~ '%fio%'::text))
                                                  Buffers: shared hit=120
                                            ->  Bitmap Index Scan on uq_produto_codigo  (cost=0.00..4.43 rows=500 width=0) (actual time=0.011..0.011 rows=0 loops=1)
                                                  Index Cond: (upper((codigo)::text) = 'VOCE TEM FURADEIRA DE IMPACTO SEM FIO?'::text)
                                                  Buffers: shared hit=3
                    ->  Index Scan using produto_pkey on produto p  (cost=0.42..8.20 rows=1 width=1452) (never executed)
                          Index Cond: (id = p_1.id)
              ->  Materialize  (cost=0.00..1.00 rows=1 width=48) (never executed)
                    ->  Seq Scan on produto_imagem i  (cost=0.00..1.00 rows=1 width=48) (never executed)
                          Filter: ((status)::text = 'PRONTA'::text)
Planning:
  Buffers: shared hit=13
Planning Time: 0.698 ms
Execution Time: 2.108 ms
```

### busca da IA, fase 2 (qualquer termo, teto 2000)

```
Limit  (cost=2629.81..2629.83 rows=10 width=177) (actual time=26.950..26.953 rows=10 loops=1)
  Buffers: shared hit=1940 read=3850
  ->  Sort  (cost=2629.81..2630.06 rows=100 width=177) (actual time=26.949..26.952 rows=10 loops=1)
        Sort Key: ((((((word_similarity('furadeira'::text, c.busca) + word_similarity('impacto'::text, c.busca)) + word_similarity('sem'::text, c.busca)) + word_similarity('fio'::text, c.busca)) + (CASE WHEN (((c.codigo IS NOT NULL) AND (upper((c.codigo)::text) = 'VOCE TEM FURADEIRA DE IMPACTO SEM FIO?'::text))) THEN 1.0 ELSE '0'::numeric END)::double precision) + (CASE WHEN ((c.busca ~~ '%furadeira%'::text) AND (c.busca ~~ '%impacto%'::text) AND (c.busca ~~ '%sem%'::text) AND (c.busca ~~ '%fio%'::text)) THEN 0.3 ELSE '0'::numeric END)::double precision)) DESC, c.nome_ordem, p.id
        Sort Method: top-N heapsort  Memory: 45kB
        Buffers: shared hit=1940 read=3850
        ->  Nested Loop Left Join  (cost=1800.31..2627.65 rows=100 width=177) (actual time=20.745..26.823 rows=100 loops=1)
              Join Filter: (i.id = c.imagem_principal_id)
              Buffers: shared hit=1940 read=3850
              ->  Nested Loop  (cost=1800.31..2620.64 rows=100 width=1649) (actual time=20.646..20.944 rows=100 loops=1)
                    Buffers: shared hit=1939 read=3850
                    ->  Limit  (cost=1799.89..1800.14 rows=100 width=201) (actual time=20.607..20.622 rows=100 loops=1)
                          Buffers: shared hit=1539 read=3850
                          ->  Sort  (cost=1799.89..1804.89 rows=2000 width=201) (actual time=20.606..20.613 rows=100 loops=1)
                                Sort Key: (((c.codigo IS NOT NULL) AND (upper((c.codigo)::text) = 'VOCE TEM FURADEIRA DE IMPACTO SEM FIO?'::text))) DESC, ((((((c.busca ~~ '%furadeira%'::text))::integer + ((c.busca ~~ '%impacto%'::text))::integer) + ((c.busca ~~ '%sem%'::text))::integer) + ((c.busca ~~ '%fio%'::text))::integer)) DESC, c.nome_ordem, c.id
                                Sort Method: top-N heapsort  Memory: 69kB
                                Buffers: shared hit=1539 read=3850
                                ->  Subquery Scan on c  (cost=0.00..1723.45 rows=2000 width=201) (actual time=0.025..19.572 rows=2000 loops=1)
                                      Buffers: shared hit=1539 read=3850
                                      ->  Limit  (cost=0.00..1638.45 rows=2000 width=207) (actual time=0.022..17.989 rows=2000 loops=1)
                                            Buffers: shared hit=1539 read=3850
                                            ->  Seq Scan on produto p_1  (cost=0.00..30132.00 rows=36781 width=207) (actual time=0.022..17.878 rows=2000 loops=1)
                                                  Filter: (ativo AND (excluido_em IS NULL) AND ((busca ~~ '%furadeira%'::text) OR (busca ~~ '%impacto%'::text) OR (busca ~~ '%sem%'::text) OR (busca ~~ '%fio%'::text) OR ((codigo IS NOT NULL) AND (upper((codigo)::text) = 'VOCE TEM FURADEIRA DE IMPACTO SEM FIO?'::text))))
                                                  Rows Removed by Filter: 9028
                                                  Buffers: shared hit=1539 read=3850
                    ->  Index Scan using produto_pkey on produto p  (cost=0.42..8.20 rows=1 width=1452) (actual time=0.003..0.003 rows=1 loops=100)
                          Index Cond: (id = c.id)
                          Buffers: shared hit=400
              ->  Materialize  (cost=0.00..1.00 rows=1 width=48) (actual time=0.000..0.000 rows=0 loops=100)
                    Buffers: shared hit=1
                    ->  Seq Scan on produto_imagem i  (cost=0.00..1.00 rows=1 width=48) (actual time=0.005..0.005 rows=0 loops=1)
                          Filter: ((status)::text = 'PRONTA'::text)
                          Buffers: shared hit=1
Planning:
  Buffers: shared hit=16
Planning Time: 0.634 ms
Execution Time: 27.086 ms
```

### contagem

```
Aggregate  (cost=9240.42..9240.43 rows=1 width=16) (actual time=12.770..12.771 rows=1 loops=1)
  Buffers: shared hit=1111
  ->  Index Only Scan using ix_produto_lista_ativo_nome on produto  (cost=0.42..8740.42 rows=100000 width=1) (actual time=0.019..8.520 rows=100000 loops=1)
        Heap Fetches: 0
        Buffers: shared hit=1111
Planning:
  Buffers: shared hit=3
Planning Time: 0.075 ms
Execution Time: 12.791 ms
```

### sincronizacao, retrato de 500

```
Limit  (cost=0.42..398.89 rows=501 width=132) (actual time=0.038..3.755 rows=501 loops=1)
  Buffers: shared hit=554
  ->  Nested Loop Left Join  (cost=0.42..71511.08 rows=89910 width=132) (actual time=0.038..3.728 rows=501 loops=1)
        Join Filter: (i.id = p.imagem_principal_id)
        Buffers: shared hit=554
        ->  Index Scan using ix_produto_sync on produto p  (cost=0.42..69487.10 rows=89910 width=1485) (actual time=0.017..0.547 rows=501 loops=1)
              Index Cond: (ROW(atualizado_em, id) > ROW('1969-12-31 21:00:00-03'::timestamp with time zone, '00000000-0000-0000-0000-000000000000'::uuid))
              Filter: (ativo AND (excluido_em IS NULL))
              Rows Removed by Filter: 46
              Buffers: shared hit=553
        ->  Materialize  (cost=0.00..1.00 rows=1 width=48) (actual time=0.000..0.000 rows=0 loops=501)
              Buffers: shared hit=1
              ->  Seq Scan on produto_imagem i  (cost=0.00..1.00 rows=1 width=48) (actual time=0.004..0.004 rows=0 loops=1)
                    Filter: ((status)::text = 'PRONTA'::text)
                    Buffers: shared hit=1
Planning:
  Buffers: shared hit=3
Planning Time: 0.151 ms
Execution Time: 3.816 ms
```
