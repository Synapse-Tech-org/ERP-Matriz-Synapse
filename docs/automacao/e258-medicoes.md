# E258 — medições do catálogo de produtos (`MassaDeProdutosIT`)

Gerado pelo teste em 2026-12-20. Massa: 100000 produtos (90% ativos), 50 colunas ativas (5 padrão + 45), `generate_series` só no teste; carga + `VACUUM ANALYZE` em 266 s. Postgres 15 em Testcontainers (pool de 2 conexões), máquina de desenvolvimento.

Tempos de ponta a ponta pela API (HTTP + JSON + banco), 7 repetições após 2 de aquecimento. A asserção é `mediana < meta × 1.5` (folga para CI compartilhado).

| Cenário | Mediana (ms) | Máximo (ms) | Meta (ms) |
|---|---:|---:|---:|
| 1a pagina por nome (50) | 12 | 16 | 300 |
| pagina no meio (cursor em 50 mil) | 9 | 10 | 300 |
| busca da tela, 1 termo (furadeira) | 87 | 90 | 300 |
| busca da tela, 2 termos (furadeira impacto) | 15 | 16 | 300 |
| busca da IA, pergunta natural | 41 | 42 | 150 |
| contagem (consulta fria, sem o cache de 15 s) | 9 | 25 | 300 |
| sincronizacao, retrato de 500 | 36 | 42 | 1000 |

## Planos (`EXPLAIN (ANALYZE, BUFFERS)`)

Consultas equivalentes às dos adaptadores JDBC, com os valores literais.

### 1a pagina por nome

```
Limit  (cost=0.42..56.85 rows=51 width=181) (actual time=0.074..1.234 rows=51 loops=1)
  Buffers: shared hit=39 read=16
  ->  Nested Loop Left Join  (cost=0.42..110647.23 rows=100000 width=181) (actual time=0.073..1.223 rows=51 loops=1)
        Join Filter: (i.id = p.imagem_principal_id)
        Buffers: shared hit=39 read=16
        ->  Index Scan using ix_produto_lista_nome on produto p  (cost=0.42..108396.23 rows=100000 width=1527) (actual time=0.035..0.187 rows=51 loops=1)
              Buffers: shared hit=38 read=16
        ->  Materialize  (cost=0.00..1.00 rows=1 width=48) (actual time=0.000..0.000 rows=0 loops=51)
              Buffers: shared hit=1
              ->  Seq Scan on produto_imagem i  (cost=0.00..1.00 rows=1 width=48) (actual time=0.006..0.007 rows=0 loops=1)
                    Filter: ((status)::text = 'PRONTA'::text)
                    Buffers: shared hit=1
Planning:
  Buffers: shared hit=3
Planning Time: 0.583 ms
Execution Time: 1.356 ms
```

### pagina no meio

```
Limit  (cost=0.42..109.01 rows=51 width=181) (actual time=0.096..1.005 rows=51 loops=1)
  Buffers: shared hit=15 read=40
  ->  Nested Loop Left Join  (cost=0.42..104333.20 rows=49000 width=181) (actual time=0.095..0.995 rows=51 loops=1)
        Join Filter: (i.id = p.imagem_principal_id)
        Buffers: shared hit=15 read=40
        ->  Index Scan using ix_produto_lista_nome on produto p  (cost=0.42..103229.69 rows=49000 width=1527) (actual time=0.049..0.326 rows=51 loops=1)
              Index Cond: (ROW((nome_ordem)::text, id) > ROW('martelo compacta black decker 11223'::text, '1eb93fd4-c15c-4c0c-90c4-be85990a3eea'::uuid))
              Buffers: shared hit=14 read=40
        ->  Materialize  (cost=0.00..1.00 rows=1 width=48) (actual time=0.000..0.000 rows=0 loops=51)
              Buffers: shared hit=1
              ->  Seq Scan on produto_imagem i  (cost=0.00..1.00 rows=1 width=48) (actual time=0.007..0.007 rows=0 loops=1)
                    Filter: ((status)::text = 'PRONTA'::text)
                    Buffers: shared hit=1
Planning:
  Buffers: shared hit=3
Planning Time: 0.276 ms
Execution Time: 1.098 ms
```

### busca da tela, 1 termo

```
Limit  (cost=0.42..1098.57 rows=51 width=181) (actual time=98.879..99.363 rows=51 loops=1)
  Buffers: shared hit=15336 read=20085 written=2
  ->  Nested Loop Left Join  (cost=0.42..108760.88 rows=5051 width=181) (actual time=98.877..99.357 rows=51 loops=1)
        Join Filter: (i.id = p.imagem_principal_id)
        Buffers: shared hit=15336 read=20085 written=2
        ->  Index Scan using ix_produto_lista_nome on produto p  (cost=0.42..108646.23 rows=5051 width=1527) (actual time=98.830..99.005 rows=51 loops=1)
              Filter: (busca ~~ '%furadeira%'::text)
              Rows Removed by Filter: 35000
              Buffers: shared hit=15335 read=20085 written=2
        ->  Materialize  (cost=0.00..1.00 rows=1 width=48) (actual time=0.000..0.000 rows=0 loops=51)
              Buffers: shared hit=1
              ->  Seq Scan on produto_imagem i  (cost=0.00..1.00 rows=1 width=48) (actual time=0.009..0.009 rows=0 loops=1)
                    Filter: ((status)::text = 'PRONTA'::text)
                    Buffers: shared hit=1
Planning:
  Buffers: shared hit=3
Planning Time: 0.403 ms
Execution Time: 99.450 ms
```

### busca da tela, 2 termos

```
Limit  (cost=2516.72..2516.85 rows=51 width=181) (actual time=10.714..10.728 rows=51 loops=1)
  Buffers: shared hit=619
  ->  Sort  (cost=2516.72..2518.38 rows=663 width=181) (actual time=10.713..10.720 rows=51 loops=1)
        Sort Key: p.nome_ordem, p.id
        Sort Method: top-N heapsort  Memory: 198kB
        Buffers: shared hit=619
        ->  Nested Loop Left Join  (cost=166.80..2494.60 rows=663 width=181) (actual time=2.790..10.024 rows=500 loops=1)
              Join Filter: (i.id = p.imagem_principal_id)
              Buffers: shared hit=619
              ->  Bitmap Heap Scan on produto p  (cost=166.80..2478.68 rows=663 width=1527) (actual time=2.769..3.550 rows=500 loops=1)
                    Recheck Cond: ((busca ~~ '%furadeira%'::text) AND (busca ~~ '%impacto%'::text) AND (excluido_em IS NULL))
                    Heap Blocks: exact=500
                    Buffers: shared hit=618
                    ->  Bitmap Index Scan on ix_produto_busca  (cost=0.00..166.63 rows=663 width=0) (actual time=2.725..2.725 rows=500 loops=1)
                          Index Cond: ((busca ~~ '%furadeira%'::text) AND (busca ~~ '%impacto%'::text))
                          Buffers: shared hit=118
              ->  Materialize  (cost=0.00..1.00 rows=1 width=48) (actual time=0.000..0.000 rows=0 loops=500)
                    Buffers: shared hit=1
                    ->  Seq Scan on produto_imagem i  (cost=0.00..1.00 rows=1 width=48) (actual time=0.007..0.007 rows=0 loops=1)
                          Filter: ((status)::text = 'PRONTA'::text)
                          Buffers: shared hit=1
Planning:
  Buffers: shared hit=3
Planning Time: 0.333 ms
Execution Time: 11.011 ms
```

### busca da IA, fase 1 (todos os termos)

```
Limit  (cost=2868.16..2868.18 rows=10 width=177) (actual time=1.915..1.917 rows=0 loops=1)
  Buffers: shared hit=131
  ->  Sort  (cost=2868.16..2868.41 rows=100 width=177) (actual time=1.914..1.916 rows=0 loops=1)
        Sort Key: ((((((word_similarity('furadeira'::text, p_1.busca) + word_similarity('impacto'::text, p_1.busca)) + word_similarity('sem'::text, p_1.busca)) + word_similarity('fio'::text, p_1.busca)) + (CASE WHEN (((p_1.codigo IS NOT NULL) AND (upper((p_1.codigo)::text) = 'VOCE TEM FURADEIRA DE IMPACTO SEM FIO?'::text))) THEN 1.0 ELSE '0'::numeric END)::double precision) + (CASE WHEN ((p_1.busca ~~ '%furadeira%'::text) AND (p_1.busca ~~ '%impacto%'::text) AND (p_1.busca ~~ '%sem%'::text) AND (p_1.busca ~~ '%fio%'::text)) THEN 0.3 ELSE '0'::numeric END)::double precision)) DESC, p_1.nome_ordem, p.id
        Sort Method: quicksort  Memory: 25kB
        Buffers: shared hit=131
        ->  Nested Loop Left Join  (cost=2046.66..2865.99 rows=100 width=177) (actual time=1.904..1.906 rows=0 loops=1)
              Join Filter: (i.id = p_1.imagem_principal_id)
              Buffers: shared hit=131
              ->  Nested Loop  (cost=2046.66..2858.99 rows=100 width=1649) (actual time=1.903..1.905 rows=0 loops=1)
                    Buffers: shared hit=131
                    ->  Limit  (cost=2046.24..2046.49 rows=100 width=201) (actual time=1.903..1.904 rows=0 loops=1)
                          Buffers: shared hit=131
                          ->  Sort  (cost=2046.24..2047.39 rows=461 width=201) (actual time=1.903..1.904 rows=0 loops=1)
                                Sort Key: (((p_1.codigo IS NOT NULL) AND (upper((p_1.codigo)::text) = 'VOCE TEM FURADEIRA DE IMPACTO SEM FIO?'::text))) DESC, ((((((p_1.busca ~~ '%furadeira%'::text))::integer + ((p_1.busca ~~ '%impacto%'::text))::integer) + ((p_1.busca ~~ '%sem%'::text))::integer) + ((p_1.busca ~~ '%fio%'::text))::integer)) DESC, p_1.nome_ordem, p_1.id
                                Sort Method: quicksort  Memory: 25kB
                                Buffers: shared hit=131
                                ->  Bitmap Heap Scan on produto p_1  (cost=192.83..2028.62 rows=461 width=201) (actual time=1.894..1.895 rows=0 loops=1)
                                      Recheck Cond: (((busca ~~ '%furadeira%'::text) AND (busca ~~ '%impacto%'::text) AND (busca ~~ '%sem%'::text) AND (busca ~~ '%fio%'::text) AND (excluido_em IS NULL)) OR ((upper((codigo)::text) = 'VOCE TEM FURADEIRA DE IMPACTO SEM FIO?'::text) AND (excluido_em IS NULL)))
                                      Filter: ativo
                                      Buffers: shared hit=131
                                      ->  BitmapOr  (cost=192.83..192.83 rows=511 width=0) (actual time=1.892..1.893 rows=0 loops=1)
                                            Buffers: shared hit=131
                                            ->  Bitmap Index Scan on ix_produto_busca  (cost=0.00..188.17 rows=11 width=0) (actual time=1.879..1.879 rows=0 loops=1)
                                                  Index Cond: ((busca ~~ '%furadeira%'::text) AND (busca ~~ '%impacto%'::text) AND (busca ~~ '%sem%'::text) AND (busca ~~ '%fio%'::text))
                                                  Buffers: shared hit=128
                                            ->  Bitmap Index Scan on uq_produto_codigo  (cost=0.00..4.43 rows=500 width=0) (actual time=0.013..0.013 rows=0 loops=1)
                                                  Index Cond: (upper((codigo)::text) = 'VOCE TEM FURADEIRA DE IMPACTO SEM FIO?'::text)
                                                  Buffers: shared hit=3
                    ->  Index Scan using produto_pkey on produto p  (cost=0.42..8.12 rows=1 width=1452) (never executed)
                          Index Cond: (id = p_1.id)
              ->  Materialize  (cost=0.00..1.00 rows=1 width=48) (never executed)
                    ->  Seq Scan on produto_imagem i  (cost=0.00..1.00 rows=1 width=48) (never executed)
                          Filter: ((status)::text = 'PRONTA'::text)
Planning:
  Buffers: shared hit=13
Planning Time: 0.651 ms
Execution Time: 2.148 ms
```

### busca da IA, fase 2 (qualquer termo, teto 2000)

```
Limit  (cost=2587.41..2587.44 rows=10 width=177) (actual time=35.123..35.128 rows=10 loops=1)
  Buffers: shared hit=2098 read=1061
  ->  Sort  (cost=2587.41..2587.66 rows=100 width=177) (actual time=35.122..35.126 rows=10 loops=1)
        Sort Key: ((((((word_similarity('furadeira'::text, c.busca) + word_similarity('impacto'::text, c.busca)) + word_similarity('sem'::text, c.busca)) + word_similarity('fio'::text, c.busca)) + (CASE WHEN (((c.codigo IS NOT NULL) AND (upper((c.codigo)::text) = 'VOCE TEM FURADEIRA DE IMPACTO SEM FIO?'::text))) THEN 1.0 ELSE '0'::numeric END)::double precision) + (CASE WHEN ((c.busca ~~ '%furadeira%'::text) AND (c.busca ~~ '%impacto%'::text) AND (c.busca ~~ '%sem%'::text) AND (c.busca ~~ '%fio%'::text)) THEN 0.3 ELSE '0'::numeric END)::double precision)) DESC, c.nome_ordem, p.id
        Sort Method: top-N heapsort  Memory: 45kB
        Buffers: shared hit=2098 read=1061
        ->  Nested Loop Left Join  (cost=1765.92..2585.25 rows=100 width=177) (actual time=23.945..34.932 rows=100 loops=1)
              Join Filter: (i.id = c.imagem_principal_id)
              Buffers: shared hit=2098 read=1061
              ->  Nested Loop  (cost=1765.92..2578.25 rows=100 width=1649) (actual time=23.745..24.343 rows=100 loops=1)
                    Buffers: shared hit=2097 read=1061
                    ->  Limit  (cost=1765.50..1765.75 rows=100 width=201) (actual time=23.702..23.738 rows=100 loops=1)
                          Buffers: shared hit=1697 read=1061
                          ->  Sort  (cost=1765.50..1770.50 rows=2000 width=201) (actual time=23.702..23.723 rows=100 loops=1)
                                Sort Key: (((c.codigo IS NOT NULL) AND (upper((c.codigo)::text) = 'VOCE TEM FURADEIRA DE IMPACTO SEM FIO?'::text))) DESC, ((((((c.busca ~~ '%furadeira%'::text))::integer + ((c.busca ~~ '%impacto%'::text))::integer) + ((c.busca ~~ '%sem%'::text))::integer) + ((c.busca ~~ '%fio%'::text))::integer)) DESC, c.nome_ordem, c.id
                                Sort Method: top-N heapsort  Memory: 69kB
                                Buffers: shared hit=1697 read=1061
                                ->  Subquery Scan on c  (cost=0.00..1689.06 rows=2000 width=201) (actual time=0.077..22.048 rows=2000 loops=1)
                                      Buffers: shared hit=1697 read=1061
                                      ->  Limit  (cost=0.00..1604.06 rows=2000 width=207) (actual time=0.074..19.499 rows=2000 loops=1)
                                            Buffers: shared hit=1697 read=1061
                                            ->  Seq Scan on produto p_1  (cost=0.00..27500.00 rows=34288 width=207) (actual time=0.074..19.317 rows=2000 loops=1)
                                                  Filter: (ativo AND (excluido_em IS NULL) AND ((busca ~~ '%furadeira%'::text) OR (busca ~~ '%impacto%'::text) OR (busca ~~ '%sem%'::text) OR (busca ~~ '%fio%'::text) OR ((codigo IS NOT NULL) AND (upper((codigo)::text) = 'VOCE TEM FURADEIRA DE IMPACTO SEM FIO?'::text))))
                                                  Rows Removed by Filter: 9032
                                                  Buffers: shared hit=1697 read=1061
                    ->  Index Scan using produto_pkey on produto p  (cost=0.42..8.12 rows=1 width=1452) (actual time=0.005..0.005 rows=1 loops=100)
                          Index Cond: (id = c.id)
                          Buffers: shared hit=400
              ->  Materialize  (cost=0.00..1.00 rows=1 width=48) (actual time=0.000..0.000 rows=0 loops=100)
                    Buffers: shared hit=1
                    ->  Seq Scan on produto_imagem i  (cost=0.00..1.00 rows=1 width=48) (actual time=0.009..0.009 rows=0 loops=1)
                          Filter: ((status)::text = 'PRONTA'::text)
                          Buffers: shared hit=1
Planning:
  Buffers: shared hit=16
Planning Time: 0.644 ms
Execution Time: 35.315 ms
```

### contagem

```
Aggregate  (cost=8908.42..8908.43 rows=1 width=16) (actual time=22.457..22.458 rows=1 loops=1)
  Buffers: shared hit=1033
  ->  Index Only Scan using ix_produto_lista_ativo_nome on produto  (cost=0.42..8408.42 rows=100000 width=1) (actual time=0.020..14.175 rows=100000 loops=1)
        Heap Fetches: 0
        Buffers: shared hit=1033
Planning:
  Buffers: shared hit=3
Planning Time: 0.094 ms
Execution Time: 22.490 ms
```

### sincronizacao, retrato de 500

```
Limit  (cost=0.42..365.10 rows=501 width=132) (actual time=0.079..5.333 rows=501 loops=1)
  Buffers: shared hit=554
  ->  Nested Loop Left Join  (cost=0.42..65560.12 rows=90067 width=132) (actual time=0.078..5.276 rows=501 loops=1)
        Join Filter: (i.id = p.imagem_principal_id)
        Buffers: shared hit=554
        ->  Index Scan using ix_produto_sync on produto p  (cost=0.42..63532.61 rows=90067 width=1485) (actual time=0.036..0.789 rows=501 loops=1)
              Index Cond: (ROW(atualizado_em, id) > ROW('1969-12-31 21:00:00-03'::timestamp with time zone, '00000000-0000-0000-0000-000000000000'::uuid))
              Filter: (ativo AND (excluido_em IS NULL))
              Rows Removed by Filter: 46
              Buffers: shared hit=553
        ->  Materialize  (cost=0.00..1.00 rows=1 width=48) (actual time=0.000..0.000 rows=0 loops=501)
              Buffers: shared hit=1
              ->  Seq Scan on produto_imagem i  (cost=0.00..1.00 rows=1 width=48) (actual time=0.007..0.007 rows=0 loops=1)
                    Filter: ((status)::text = 'PRONTA'::text)
                    Buffers: shared hit=1
Planning:
  Buffers: shared hit=3
Planning Time: 0.334 ms
Execution Time: 5.461 ms
```
