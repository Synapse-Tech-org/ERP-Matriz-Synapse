# E258 — Catálogo de Produtos da Automação (desenho)

Fonte única para as frentes F (fundação), A (banco/API), B (fotos), C (importação/exportação) e D (frontend).
Quando uma frente descobrir que algo aqui é inviável no código real, **ela acrescenta um item em
"Desvios registrados" no fim deste arquivo** e segue com a alternativa.

Pedido: ClickUp "Nova Aba da automação: Produtos". Base: `codex/frontend-automacao-hml`.
Migration: **V150** (última da base: V149; nenhum PR aberto com migration em 19/12/2026).

---

## 1. Decisões de arquitetura

| Decisão | Escolha | Por quê |
|---|---|---|
| Onde mora | **Módulo novo `crm-catalogo`** (`com.synapse.crm.catalogo`) | Produto é domínio próprio (o ERP vai escrever nele), não parâmetro da automação. Dentro de `crm-automacao-config` herdaria a dependência de `crm-atendimento`. Custo: pom raiz, pom do `crm-app`, `Dockerfile` (cópia dos poms). O ArchUnit não lista módulos. |
| Dependências | `crm-shared-kernel` + Spring/JDBC + MinIO SDK + OkHttp + poi-ooxml + commons-csv | Não depende de `crm-core`, `crm-atendimento` nem `crm-equipe`. Flag pela interface `ConsultaDeFuncionalidades` (shared-kernel); permissão pelo bean SpEL `@capacidades`. |
| Acesso a dados | **JDBC (`NamedParameterJdbcTemplate`) no pool geral** | Keyset, JSONB, upsert em lote e `SKIP LOCKED` explícitos e medíveis. Nada no pool do chat (Bulkhead: o catálogo nunca rouba conexão do Atendimento). |
| Busca | **Coluna `busca` normalizada pela aplicação** + GIN `gin_trgm_ops`. Sem `unaccent`. | `unaccent` não é usada no projeto (AGENTS.md: só `pg_trgm`), é `STABLE` (não entra em índice nem coluna gerada sem wrapper) e pode não estar liberada em Postgres gerenciado. A normalização fica em **uma** função de domínio (`TextoDeBusca`), usada na gravação e na consulta. Trigger descartada: precisaria de `unaccent` e de ler `produto_coluna` a cada linha. |
| Reindexação | Mudou `pesquisavel` (ou coluna desativada/reativada) → `catalogo_estado.versao_busca + 1`; job recalcula `busca` em lotes de 1.000 onde `produto.versao_busca < atual`. | Idempotente, retomável; nunca um UPDATE de 100 mil linhas numa transação. |
| Jobs | **Molde da finalização em massa (V94)**: `status` + `lease_ate`, reivindicação `UPDATE … WHERE id = (SELECT … FOR UPDATE SKIP LOCKED)`, `@Scheduled` em bean separado chamando outro bean transacional, `ContextoDeServico` (papel SERVICO), índice único parcial para "um ativo por instância". Cada job checa a flag antes de rodar. | É o mecanismo que já roda com segurança entre réplicas. Não há RabbitMQ nem ShedLock no backend. |
| CPU | Executor `catalogoImagensExecutor` (2 threads, fila 16) para miniaturas; importação/exportação no thread do scheduler, um lote por vez. | Bulkhead: imagem pesada não ocupa o scheduler compartilhado. |
| Fotos | **Upload direto por POST pré-assinado (PostPolicy)** ao MinIO; bucket privado `${MIDIA_S3_BUCKET}-catalogo`. | PUT pré-assinado não limita tamanho; a PostPolicy limita `content-length-range` e `Content-Type`. Precedente de bucket derivado: `BucketDeAvatares`. Clientes MinIO com `region("us-east-1")` explícita (assinar sem ida à rede). |
| Miniaturas | 96 px (`p`), 480 px (`m`), 1080 px (`g`), **WebP** com gravador nativo (`com.github.usefulness:webp-imageio`; runtime `eclipse-temurin:21-jre`, glibc). | O TwelveMonkeys só lê WebP. **Alternativa se o nativo falhar no CI/runtime: JPEG q=0,85 pelo ImageIO** (registrar em Desvios). |
| Planilhas | `.xlsx`: **SAX do `poi-ooxml`** (`XSSFReader` + `XSSFSheetXMLHandler` + `ReadOnlySharedStringsTable`); escrita `SXSSFWorkbook`. CSV: **`commons-csv`**. | POI é o leitor/escritor OOXML mais maduro em Java e já está no repo (`poi` 6.0.0 em crm-atendimento — usar a mesma versão). Uma lib cobre leitura e escrita em streaming. `commons-csv` trata aspas multilinha (o parser manual dos leads não trata). |
| Google Sheets | OkHttp com `Dns` que recusa endereço não público (regra extraída do `ZApiDnsPublico` para `crm-shared-kernel`, Java puro), `followRedirects(false)`, redirecionamento seguido **à mão** (máx. 3) só para a allowlist fixa. Circuit breaker `catalogo-google-sheets`. | O export oficial responde 307 para `*.googleusercontent.com` (§5.4). |
| Permissão | Ler: `automacao.ver`. Escrever (produtos, colunas, fotos, importar, exportar): **capacidade nova `automacao.produtos`** (módulo Automação, teto GESTOR/SUBGESTOR/ADMINISTRADOR, depende de `automacao.ver`). | Sem permissão = só leitura. |
| Flag | `automacao_produtos`, `FALSE`. `FlagDoCatalogo.exigir()` → `FalhaDoCatalogo(CATALOGO_DESLIGADO)` → **404** nas rotas públicas **e internas**. Jobs não rodam com a flag desligada. | Padrão `FlagDaTelefonia`. |
| Erros | `FalhaDoCatalogo(Motivo)` + `ProblemasDoCatalogo` (`@RestControllerAdvice(basePackages = "com.synapse.crm.catalogo")`), `type = https://synapse.crm/problemas/catalogo/<motivo-kebab>`, `codigo = "CATALOGO_<MOTIVO>"`. | Padrão `FalhasBancoArquivosAdvice` / `ProblemasDeGestao`. |

Pacotes:

```
com.synapse.crm.catalogo
  domain/          TipoDeColuna, ColunaDoProduto, ValoresDoProduto, TextoDeBusca, OrigemDoProduto,
                   StatusDaImportacao, ModoDeImportacao, FonteDeProdutos (porta do ERP)
  application/     produto/, coluna/, busca/, foto/, importacao/, exportacao/, massa/,
                   FlagDoCatalogo, FalhaDoCatalogo, ArmazenamentoDoCatalogo (porta)
  infrastructure/  persistencia/, storage/, planilha/, googlesheets/, imagem/
  interfaces/      controllers públicos + ProblemasDoCatalogo;  interfaces/internal/ ProdutosInternalController
```

Agendadores `@Scheduled` em `crm-app` (`com.synapse.crm.app.catalogo`), como os demais.

---

## 2. Modelo de dados (V150)

```sql
CREATE TABLE produto_fonte (                 -- vazia nesta entrega; o conector de ERP cria a linha dele
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tipo VARCHAR(30) NOT NULL, nome VARCHAR(120) NOT NULL,
  ativa BOOLEAN NOT NULL DEFAULT TRUE, ultima_sincronizacao_em TIMESTAMPTZ,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE produto_coluna (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  chave VARCHAR(60) NOT NULL UNIQUE CHECK (chave ~ '^[a-z][a-z0-9_]{2,59}$'),
  rotulo VARCHAR(80) NOT NULL,
  tipo VARCHAR(20) NOT NULL CHECK (tipo IN ('TEXTO','TEXTO_LONGO','NUMERO','MOEDA','SIM_NAO','LISTA','URL')),
  opcoes JSONB,                              -- só LISTA: até 100 opções de até 60 chars
  ordem INT NOT NULL,
  obrigatoria BOOLEAN NOT NULL DEFAULT FALSE,
  pesquisavel BOOLEAN NOT NULL DEFAULT FALSE,
  visivel_para_ia BOOLEAN NOT NULL DEFAULT TRUE,
  largura INT CHECK (largura BETWEEN 60 AND 800),
  ativa BOOLEAN NOT NULL DEFAULT TRUE,
  fixa BOOLEAN NOT NULL DEFAULT FALSE,
  origem VARCHAR(10) NOT NULL DEFAULT 'MANUAL' CHECK (origem IN ('MANUAL','ERP')),
  versao INT NOT NULL DEFAULT 0,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now(), atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- padrão (ordem 10..50): nome (TEXTO, obrigatoria, fixa, pesquisavel), codigo (TEXTO, fixa, pesquisavel),
-- preco (MOEDA), descricao (TEXTO_LONGO, pesquisavel), estoque (NUMERO). Todas visivel_para_ia.
-- nome e codigo existem aqui para rótulo/ordem/largura; o valor vive nas colunas reais de produto.

CREATE TABLE catalogo_estado (id BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (id), versao_busca INT NOT NULL DEFAULT 1);
INSERT INTO catalogo_estado DEFAULT VALUES;

CREATE TABLE produto (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nome VARCHAR(200) NOT NULL,
  nome_ordem VARCHAR(200) NOT NULL,          -- TextoDeBusca.normalizar(nome)
  codigo VARCHAR(60),
  valores JSONB NOT NULL DEFAULT '{}'::jsonb,
  busca TEXT NOT NULL,
  versao_busca INT NOT NULL DEFAULT 1,
  ativo BOOLEAN NOT NULL DEFAULT TRUE,
  origem VARCHAR(12) NOT NULL DEFAULT 'MANUAL' CHECK (origem IN ('MANUAL','IMPORTACAO','ERP')),
  fonte_id UUID REFERENCES produto_fonte(id),
  codigo_externo VARCHAR(120),
  importacao_id UUID, importacao_linha INT,  -- idempotência da importação
  imagem_principal_id UUID,                  -- desnormalizado: filtro "com foto" e lista sem JOIN
  versao INT NOT NULL DEFAULT 0,
  excluido_em TIMESTAMPTZ,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now(), criado_por UUID,
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now(), atualizado_por UUID,
  CHECK (codigo_externo IS NULL OR fonte_id IS NOT NULL)
);
CREATE UNIQUE INDEX uq_produto_codigo ON produto (upper(codigo)) WHERE codigo IS NOT NULL AND excluido_em IS NULL;
CREATE UNIQUE INDEX uq_produto_fonte_externo ON produto (fonte_id, codigo_externo) WHERE codigo_externo IS NOT NULL;
CREATE UNIQUE INDEX uq_produto_importacao_linha ON produto (importacao_id, importacao_linha) WHERE importacao_id IS NOT NULL;
CREATE INDEX ix_produto_lista_nome ON produto (nome_ordem, id) WHERE excluido_em IS NULL;
CREATE INDEX ix_produto_lista_ativo_nome ON produto (ativo, nome_ordem, id) WHERE excluido_em IS NULL;
CREATE INDEX ix_produto_lista_atualizado ON produto (atualizado_em DESC, id DESC) WHERE excluido_em IS NULL;
CREATE INDEX ix_produto_sync ON produto (atualizado_em, id);              -- inclui excluídos (lápides)
CREATE INDEX ix_produto_busca ON produto USING gin (busca gin_trgm_ops) WHERE excluido_em IS NULL;
CREATE INDEX ix_produto_valores ON produto USING gin (valores jsonb_path_ops) WHERE excluido_em IS NULL;
CREATE INDEX ix_produto_reindexar ON produto (versao_busca, id);

CREATE TABLE produto_imagem (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  produto_id UUID NOT NULL REFERENCES produto(id),
  objeto VARCHAR(300) NOT NULL,              -- chave do original, gerada pelo servidor
  miniaturas JSONB NOT NULL DEFAULT '{}'::jsonb, -- {"p":"…","m":"…","g":"…"}
  status VARCHAR(12) NOT NULL CHECK (status IN ('AGUARDANDO','PROCESSANDO','PRONTA','RECUSADA','REMOVENDO')),
  principal BOOLEAN NOT NULL DEFAULT FALSE, ordem INT NOT NULL DEFAULT 0,
  largura INT, altura INT, bytes BIGINT, tipo VARCHAR(40), motivo VARCHAR(200),
  tentativas INT NOT NULL DEFAULT 0, lease_ate TIMESTAMPTZ,
  origem VARCHAR(12) NOT NULL DEFAULT 'MANUAL',
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now(), atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX uq_produto_imagem_principal ON produto_imagem (produto_id) WHERE principal AND status = 'PRONTA';
CREATE INDEX ix_produto_imagem_produto ON produto_imagem (produto_id, ordem);
CREATE INDEX ix_produto_imagem_pendente ON produto_imagem (status, atualizado_em)
  WHERE status IN ('AGUARDANDO','PROCESSANDO','REMOVENDO');

CREATE TABLE produto_importacao (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  status VARCHAR(12) NOT NULL CHECK (status IN ('ENVIADA','ANALISADA','PROCESSANDO','CONCLUIDA','FALHOU','CANCELADA')),
  fonte VARCHAR(14) NOT NULL CHECK (fonte IN ('XLSX','CSV','GOOGLE_SHEETS')),
  nome_arquivo VARCHAR(200), objeto VARCHAR(300) NOT NULL, aba VARCHAR(120),
  cabecalho JSONB, mapeamento JSONB,         -- [{"indice":0,"coluna":"nome"},{"indice":3,"coluna":null}]
  modo VARCHAR(22) CHECK (modo IN ('ADICIONAR','ATUALIZAR_POR_CODIGO')),
  total INT, processadas INT NOT NULL DEFAULT 0, criadas INT NOT NULL DEFAULT 0,
  atualizadas INT NOT NULL DEFAULT 0, recusadas INT NOT NULL DEFAULT 0,
  linha_checkpoint INT NOT NULL DEFAULT 0,
  cancelamento_solicitado BOOLEAN NOT NULL DEFAULT FALSE,
  erro VARCHAR(300), lease_ate TIMESTAMPTZ,
  criado_por UUID NOT NULL, criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  iniciada_em TIMESTAMPTZ, concluida_em TIMESTAMPTZ, atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX uq_produto_importacao_ativa ON produto_importacao ((TRUE)) WHERE status = 'PROCESSANDO';

CREATE TABLE produto_importacao_recusa (
  importacao_id UUID NOT NULL REFERENCES produto_importacao(id) ON DELETE CASCADE,
  linha INT NOT NULL, motivo VARCHAR(300) NOT NULL, celulas JSONB NOT NULL,
  PRIMARY KEY (importacao_id, linha)
);

CREATE TABLE produto_exportacao (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  formato VARCHAR(4) NOT NULL CHECK (formato IN ('XLSX','CSV')),
  status VARCHAR(12) NOT NULL CHECK (status IN ('PENDENTE','PROCESSANDO','CONCLUIDA','FALHOU')),
  filtro JSONB NOT NULL DEFAULT '{}'::jsonb, objeto VARCHAR(300), total INT,
  processadas INT NOT NULL DEFAULT 0, lease_ate TIMESTAMPTZ, erro VARCHAR(300),
  criado_por UUID NOT NULL, criado_em TIMESTAMPTZ NOT NULL DEFAULT now(), concluida_em TIMESTAMPTZ
);

CREATE TABLE produto_acao_em_massa (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  acao VARCHAR(10) NOT NULL CHECK (acao IN ('ATIVAR','DESATIVAR','EXCLUIR')),
  filtro JSONB NOT NULL,
  status VARCHAR(12) NOT NULL CHECK (status IN ('PENDENTE','PROCESSANDO','CONCLUIDA','FALHOU')),
  cursor_id UUID, total INT, processadas INT NOT NULL DEFAULT 0, lease_ate TIMESTAMPTZ,
  criado_por UUID NOT NULL, criado_em TIMESTAMPTZ NOT NULL DEFAULT now(), concluida_em TIMESTAMPTZ
);

CREATE TABLE produto_evento (
  id BIGSERIAL PRIMARY KEY,
  produto_id UUID NOT NULL,
  tipo VARCHAR(12) NOT NULL,                 -- CRIADO ALTERADO ATIVADO DESATIVADO EXCLUIDO RESTAURADO FOTO
  origem VARCHAR(12) NOT NULL,               -- MANUAL IMPORTACAO ERP
  ator_id UUID, importacao_id UUID,
  alteracoes JSONB,                          -- {"preco":[10.5,12.0]}; nunca o produto inteiro
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ix_produto_evento_produto ON produto_evento (produto_id, criado_em DESC);

INSERT INTO feature_flag (chave, habilitado, descricao)
VALUES ('automacao_produtos', FALSE, 'Automação: aba Produtos (catálogo consultado pela IA)')
ON CONFLICT (chave) DO NOTHING;
```

Regras:

- **Sem RLS** (dado da instância). Autorização nos casos de uso (`@PreAuthorize`).
- Desativar coluna **preserva** os valores (somem da tela, da IA e da busca; voltam ao reativar).
- Limites por tipo: TEXTO ≤ 500 chars; TEXTO_LONGO ≤ 5.000; NUMERO e MOEDA `BigDecimal` gravados como número JSON (MOEDA escala 2, 0 a 999.999.999,99); SIM_NAO booleano JSON; LISTA uma das `opcoes`; URL `https?://` ≤ 2.000. `valores` ≤ 64 KB. Máx. 50 colunas ativas (contando as fixas).
- `codigo`: trim, ≤ 60, único sem diferenciar maiúsculas entre não excluídos. Restaurar com código já reusado → 409 `CODIGO_EM_USO`.
- Produto `origem = ERP`: `nome`, `codigo` e colunas `origem = ERP` somente leitura na API pública (422 `CAMPO_DO_ERP`); a tela mostra o selo "vem do ERP".
- Exclusão lógica: `excluido_em = now()`, `atualizado_em = now()` (vira lápide no sync). Imagens de excluídos há > 30 dias são removidas pelo job de limpeza.
- Todo UPDATE de produto: `versao = versao + 1, atualizado_em = now()`.

`TextoDeBusca` (domínio puro):
- `normalizar(s)`: NFD → remove `\p{M}` → `toLowerCase(Locale.ROOT)` → colapsa espaços → trim.
- `montar(nome, codigo, valores, colunasPesquisaveis)`: textos normalizados unidos por `" | "`; números e listas como texto; ≤ 8.000 chars.
- `termos(q)`: normaliza, separa por espaço/pontuação, descarta termos < 2 chars e palavras vazias pt-BR (`de da do das dos e o a os as um uma para com tem voce voces quero preciso qual quais`), máx. 8.

---

## 3. API pública — `/api/v1/automacao/produtos`

Flag desligada → 404. Leitura: `automacao.ver`. Escrita: `automacao.produtos`.

### 3.1 Produtos

`GET ?cursor=&limite=50&q=&ativo=true|false&foto=com|sem&f.<chave>=<valor>&ordem=nome|-nome|atualizado|-atualizado`

```json
{
  "itens": [{
    "id": "uuid", "nome": "Vidro temperado 8mm", "codigo": "VT-8",
    "valores": {"preco": 189.9, "descricao": "…", "estoque": 12, "cor": "Incolor"},
    "ativo": true, "origem": "MANUAL", "versao": 3,
    "foto": {"miniaturaUrl": "https://… (variante p, 5 min)", "status": "PRONTA"},
    "atualizadoEm": "2026-12-19T12:00:00Z"
  }],
  "proximoCursor": "opaco-base64url ou null"
}
```

- Keyset: cursor = `(valor da ordenação, id)`; `WHERE (nome_ordem, id) > (:v, :id) ORDER BY nome_ordem, id LIMIT :limite + 1`. `limite` 1–100. Nunca `OFFSET` nem `COUNT(*)` na lista.
- `q`: todos os `termos(q)` presentes → `busca LIKE '%t1%' AND busca LIKE '%t2%'` (GIN trigram).
- `f.<chave>` só para colunas LISTA/SIM_NAO ativas → `valores @> '{"cor":"Incolor"}'`. Coluna desconhecida → 400.
- Ordenação por coluna dinâmica fica fora (custo de índice por coluna).
- `foto=com` → `imagem_principal_id IS NOT NULL`.
- A lista nunca devolve `busca`, eventos ou chaves do storage.

`GET /contagem` → `{"total": 1240, "ativos": 1180}`, cache em memória de 15 s por réplica, invalidado por escrita na própria réplica.
`GET /{id}` → item. `POST` `{"nome","codigo","valores","ativo"}` → 201.
`PUT /{id}` `{"versao":3,"nome","codigo","valores","ativo"}` → 200; versão diferente → **409 `CONFLITO_DE_VERSAO`** com `"atual": <item atual>`.
`PATCH /{id}/ativo` `{"ativo":false,"versao":3}` → 200. `DELETE /{id}` → 204 (lógico). `POST /{id}/restaurar` → 200.
`GET /{id}/eventos?limite=20` → histórico.
Validação: 422 `VALORES_INVALIDOS` com `"erros":[{"campo":"preco","motivo":"NUMERO_INVALIDO"}]`.

### 3.2 Ações em massa

`POST /acoes` `{"acao":"ATIVAR|DESATIVAR|EXCLUIR","ids":[…]}` (≤ 500) → 200 `{"afetados":n}`.
`POST /acoes` `{"acao":"…","filtro":{"q","ativo","foto","f":{"cor":"Azul"}}}`: ≤ 500 casando → 200 síncrono; acima → 202 `{"id","status":"PENDENTE","total"}`, job em lotes de 1.000 por keyset em `id`; `GET /acoes/{id}` → progresso.

### 3.3 Colunas — `/colunas`

- `GET` → todas (ativas primeiro, por `ordem`).
- `POST` `{"rotulo","tipo","opcoes?","obrigatoria","pesquisavel","visivelParaIa","largura?"}` → 201. `chave` gerada do rótulo (normalizar → `[^a-z0-9]+` vira `_` → prefixo `c_` se começar com dígito ou tiver < 3 chars → corta em 60 → sufixo `_2`, `_3` se existir). Imutável. 51ª ativa → 422 `LIMITE_DE_COLUNAS`.
- `PUT /{id}` com `versao`:
  - fixa: só `rotulo`, `largura`, `visivelParaIa` (e `pesquisavel` de `codigo`) → senão 422 `COLUNA_FIXA`;
  - troca de tipo: conta produtos não excluídos com valor incompatível; > 0 → 422 `TIPO_INCOMPATIVEL` com `"produtosQueImpedem": n`. Para TEXTO/TEXTO_LONGO/URL, números e booleanos são convertidos para texto na mesma transação;
  - LISTA removendo opção em uso → 422 `OPCAO_EM_USO` (com contagem); virar obrigatória com vazios → 422 `OBRIGATORIA_COM_VAZIOS` (com contagem);
  - `pesquisavel` mudou → `versao_busca + 1`.
- `PUT /ordem` `{"ids":[…]}`; `POST /{id}/desativar`, `POST /{id}/reativar` (fixa não desativa; reativar respeita o limite).
- Largura ajustada na tela fica no navegador (localStorage por usuário); `largura` da coluna é o padrão da instância.

### 3.4 Fotos — `/{id}/foto`

1. `POST /envio` `{"tipo":"image/png","bytes":123456}` → 200 `{"imagemId","url","campos":{…policy, assinatura, key, Content-Type…},"tamanhoMaximo":5242880,"tipos":[…],"expiraEm"}`. Tipo fora da lista ou > 5 MB → 422 antes de assinar. Cria `produto_imagem AGUARDANDO` com `objeto = produtos/<produtoId>/<imagemId>/original`. PostPolicy fixa `key`, `Content-Type` igual ao declarado, `content-length-range 1..5242880`, validade 10 min.
2. O navegador envia `multipart/form-data` (campos + `file`) **direto** ao MinIO.
3. `POST /{imagemId}/confirmar` → 202. `statObject` (existe? ≤ 5 MB?) → `PROCESSANDO`.
4. `GET` → `{"imagemId","status","motivo?","miniaturaUrl"(p),"ampliadaUrl"(g),"largura","altura"}` (URLs de 5 min). A tela consulta até `PRONTA`/`RECUSADA`.
5. `DELETE` → 204; principal vai para `REMOVENDO`, `imagem_principal_id = NULL`.

Job de imagens (a cada 2 s): reivindica até 4 `PROCESSANDO` (lease 2 min, `SKIP LOCKED`) para o `catalogoImagensExecutor`; lê ≤ 5 MB + 1; **Tika** pelo conteúdo (JPEG/PNG/WebP; declarado ≠ detectado também recusa); `ImageReader` só cabeçalho; recusa > 40 Mpx ou lado > 10.000 px; subsampling na decodificação; gera `p`/`m`/`g` sem ampliar e sem EXIF em `produtos/<produtoId>/<imagemId>/{p,m,g}.webp`. Sucesso → `PRONTA`, `principal`, anterior → `REMOVENDO`, atualiza `produto.imagem_principal_id`/`atualizado_em`, evento `FOTO`. Conteúdo inválido → `RECUSADA` com motivo legível e objetos removidos. Erro transitório → `tentativas + 1` (5 → `RECUSADA`). `REMOVENDO` → remove objetos (ignora inexistente) e apaga a linha. `AGUARDANDO` > 1 h → remove objeto e linha.

### 3.5 Exportação — `/exportacoes`

`POST` `{"formato":"XLSX|CSV","filtro":{…}}` → 202 (sempre assíncrona). `GET /{id}` → progresso; `CONCLUIDA` traz `"url"` assinada de 5 min com `Content-Disposition: attachment`. CSV: UTF-8 com BOM, `;`, CRLF, células entre aspas, **proteção contra fórmula** (`= + - @ \t \r` no início ganham `'`). XLSX: `SXSSFWorkbook` (janela 200), só células de texto/número. Colunas: Nome, Código, ativas na ordem da tela, Ativo. Arquivo expira em 24 h.

### 3.6 Problem Details

| Motivo | HTTP |
|---|---|
| `CATALOGO_DESLIGADO`, `NAO_ENCONTRADO` | 404 |
| `ENTRADA_INVALIDA`, `FILTRO_INVALIDO` | 400 |
| `CONFLITO_DE_VERSAO` (+`atual`), `CODIGO_EM_USO`, `IMPORTACAO_EM_ANDAMENTO` | 409 |
| `ARQUIVO_GRANDE_DEMAIS` | 413 |
| `TIPO_DE_ARQUIVO` | 415 |
| `VALORES_INVALIDOS` (+`erros`), `LIMITE_DE_COLUNAS`, `COLUNA_FIXA`, `TIPO_INCOMPATIVEL` (+`produtosQueImpedem`), `OPCAO_EM_USO`, `OBRIGATORIA_COM_VAZIOS`, `CAMPO_DO_ERP`, `PLANILHA_INVALIDA`, `PLANILHA_NAO_PUBLICA`, `LINK_INVALIDO` | 422 |
| `STORAGE_INDISPONIVEL`, `GOOGLE_INDISPONIVEL` | 503 + `Retry-After: 5` |

`detail` em português, sem nome de arquivo, conteúdo de célula, URL assinada ou stacktrace.

---

## 4. Contrato interno para a IA — `/internal/v1/produtos`

`X-Synapse-Token` (filtro existente, `ROLE_SERVICO`). Flag desligada → 404 ("loja sem catálogo"). Documentar em `docs/21-entrega-contratos-internos-automacao.md` (seção E258) e no snapshot `internal-v1-snapshot.json`.

### 4.1 `GET /busca?q=<pergunta>&limite=10` — caminho principal, meta < 150 ms

`limite` 1–20; `q` obrigatório, ≤ 300 chars. Candidatos: `ativo AND excluido_em IS NULL AND (busca LIKE '%t1%' OR busca LIKE '%t2%' …)` (BitmapOr no GIN). Relevância = `Σ word_similarity(tᵢ, busca)` + 1,0 se `upper(codigo) = upper(q)` + 0,3 se todos os termos aparecem; ordem por relevância, depois `nome_ordem`. Sem termos úteis → `itens: []`.

```json
{
  "colunas": [{"chave":"preco","rotulo":"Preço","tipo":"MOEDA"}],
  "itens": [{"id":"uuid","nome":"Vidro temperado 8mm","codigo":"VT-8",
             "valores":{"preco":189.9},"fotoUrl":"https://… (g, 1 h)","relevancia":1.42}],
  "versaoCatalogo": "W/\"9f2c…\""
}
```

Só ativos; só colunas `ativa AND visivel_para_ia` (nome e código sempre); `fotoUrl` só com imagem `PRONTA`, variante `g`, 1 h.

### 4.2 `GET /ativos?desde=<cursor>&limite=500` — sincronização

`limite` 1–1.000. Sem `desde`: retrato dos ativos, paginado por `(atualizado_em, id)`. Com `desde`: tudo que mudou depois do cursor, inclusive desativados e excluídos como `{"id","removido":true}`. Resposta `{"colunas","itens","proximo","fim","versaoCatalogo"}`. `ETag` = hash de `(max(produto.atualizado_em), count(*), max(produto_coluna.atualizado_em))`; `If-None-Match` igual → **304**. Cursor com 1 s de folga (relógios de réplicas): repetição na fronteira é esperada; a cópia faz upsert por `id`.

---

## 5. Importação — `/importacoes`

### 5.1 Etapas

1. **Enviar**: `POST` multipart `arquivo` (`.xlsx`/`.csv`, ≤ 20 MB) → 201 `{id,status:"ENVIADA",fonte,abas?}`; streaming para `importacoes/<id>/arquivo`; Tika confirma (`.xls`/`.xlsm`/macro → 415). `POST /google-sheets` `{"url"}` → baixa o CSV (§5.4).
2. **Analisar**: `POST /{id}/analise` `{"aba?"}` → `{cabecalho, amostra (20 linhas), sugestao:[{"indice","coluna"}], tiposSugeridos}`. Lê só cabeçalho + 20 linhas. Sugestão: rótulo/chave normalizados iguais; sinônimos (`produto/item/descricao do produto` → nome, `ref/referencia/sku/cod/codigo` → codigo, `valor/preco` → preco, `qtd/quantidade/saldo` → estoque); senão similaridade de trigramas ≥ 0,6 (em Java). Tipo pela amostra: dinheiro (`R$`, 2 casas) → MOEDA; números → NUMERO; sim/não → SIM_NAO; ≤ 8 distintos repetidos → LISTA; `http` → URL; > 500 chars → TEXTO_LONGO; senão TEXTO.
3. **Prévia**: `POST /{id}/previa` `{"mapeamento","modo"}` → 20 linhas com `erros` por célula; grava mapeamento/modo, status `ANALISADA`. Coluna nova: a tela chama `POST /colunas` antes e mapeia para ela. `nome` obrigatório; `ATUALIZAR_POR_CODIGO` exige `codigo`.
4. **Processar**: `POST /{id}/processar` → 202; já existe `PROCESSANDO` → **409 `IMPORTACAO_EM_ANDAMENTO`** ("Já existe uma importação em andamento. Aguarde terminar para enviar outra."), garantido pelo índice único parcial.
5. **Acompanhar**: `GET /{id}` → `{status,total,processadas,criadas,atualizadas,recusadas,erros (≤ 20),iniciadaEm,concluidaEm}`; `GET /ativa` → a `PROCESSANDO` ou 204 (aviso no topo da aba).
6. **Cancelar**: `POST /{id}/cancelar` → para no fim do lote → `CANCELADA` (o já gravado fica).
7. **Recusadas**: `GET /{id}/recusadas.csv` → gerado em streaming de `produto_importacao_recusa`, com proteção contra fórmula.

### 5.2 Leitura segura

- **xlsx**: arquivo temporário local; `ZipSecureFile.setMinInflateRatio(0.01)`, `setMaxEntrySize(100 MB)` e soma descompactada ≤ 200 MB (zip bomb → 422 `PLANILHA_INVALIDA`); `XSSFReader` + SAX `XSSFSheetXMLHandler` com `DataFormatter` → **valor em cache**; fórmula nunca avaliada; macro nunca lida. > 50.000 linhas ou > 200 colunas → recusa.
- **csv**: BOM → UTF-8; senão UTF-8 estrito nos primeiros 64 KB; falhou → **windows-1252** (superconjunto prático do Latin-1, é o que o Excel brasileiro grava). Separador: `;` vs `,` fora de aspas no cabeçalho; empate → `;`.
- Células: trim; vazia = sem valor; MOEDA/NUMERO aceitam `1.234,56`, `1234.56`, `R$ 12,90`; SIM_NAO aceita sim/não/s/n/true/false/1/0/x.

### 5.3 Processamento (job a cada 2 s)

Reivindica a `PROCESSANDO` com lease vencido (2 min, `SKIP LOCKED`); abre o arquivo em streaming, pula `linha_checkpoint`, **lotes de 500 linhas por transação**: valida com `ValoresDoProduto`; `ADICIONAR` → `INSERT … ON CONFLICT (importacao_id, importacao_linha) DO NOTHING` (código já cadastrado → recusa); `ATUALIZAR_POR_CODIGO` → atualiza por `upper(codigo)`, cria se não existe; código repetido no arquivo → recusa a segunda. Eventos, recusas, contadores e `linha_checkpoint` na **mesma transação** — reprocessar não duplica. Entre lotes: renova lease, relê cancelamento e flag. Fim: `CONCLUIDA`/`CANCELADA`; erro de leitura → `FALHOU` com `erro` legível; queda de réplica → lease vence e outra retoma do checkpoint. Colunas ERP de produto ERP não são sobrescritas. Logs: só `importacaoId`, contadores e motivo técnico — **nunca** célula, nome de arquivo ou URL.

### 5.4 Google Sheets (SSRF)

- Aceita só `https://docs.google.com/spreadsheets/d/<id>/…` (`id` `[A-Za-z0-9_-]{20,}`); `gid` de `#gid=`/`?gid=` (padrão 0). Outro esquema, host, porta, userinfo → 422 `LINK_INVALIDO`.
- Baixa `https://docs.google.com/spreadsheets/d/<id>/export?format=csv&gid=<gid>`.
- OkHttp: `Dns` público, `Proxy.NO_PROXY`, `followRedirects(false)`, sem `CookieJar`, sem autenticação, conexão 5 s, leitura 15 s, chamada 30 s, corpo cortado em 20 MB.
- Redirecionamento à mão, ≤ 3 saltos, só `https:443` para `docs.google.com` ou `*.googleusercontent.com`. Para `accounts.google.com`, 401/403 ou `text/html` → 422 `PLANILHA_NAO_PUBLICA`: "Esta planilha não está pública. No Google Sheets, clique em Compartilhar → Acesso geral → Qualquer pessoa com o link (Leitor) e tente de novo." Outro host → 422 `LINK_INVALIDO`.
- Testes: servidor falso (MockWebServer) com host/porta injetados **só no teste**; nada de internet.

### 5.5 URL de foto na planilha — fora desta entrega

Próximo passo: coluna mapeada como "Foto (URL)" cria `produto_imagem` aguardando download; job baixa com o mesmo cliente SSRF (sem allowlist de host, só DNS público, 5 MB, Tika) e segue o fluxo de miniaturas.

---

## 6. Pronto para o ERP (desenhado, não implementado)

```java
public interface FonteDeProdutos {                       // domain
  String tipo();                                         // "MANUAL", "ERP_<NOME>"
  PaginaDaFonte listarAlterados(Instant desde, String cursor, int limite);
  Optional<ProdutoDaFonte> buscar(String codigoExterno);
}
record ProdutoDaFonte(String codigoExterno, String nome, String codigo, Map<String,Object> valores,
                      boolean ativo, List<URI> fotos, Instant alteradoEm) {}
```

- Implementação desta entrega: `FonteManual` (lê o próprio catálogo; referência e teste do contrato da porta).
- Conector futuro: adaptador ACL em `infrastructure/erp/<nome>` com circuit breaker; `produto_fonte` guarda `token_ref`, nunca o token.
- Sincronização: `SincronizarFonteDeProdutosJob` por fonte, com lease; `listarAlterados(ultima_sincronizacao_em − 5 min)` paginado; conciliação por `(fonte_id, codigo_externo)` (índice único já existe): existe → atualiza nome/código e colunas `origem = ERP`; não existe → cria `origem = ERP`; sumiu da fonte → `ativo = false` (nunca exclui). `estoque` vira coluna `origem = ERP`. Fotos do ERP → `produto_imagem origem = ERP` pelo fluxo §5.5. Cada mudança → `produto_evento origem = ERP`. `ultima_sincronizacao_em` só avança no fim da rodada.
- Já valendo: `produto.origem`, `fonte_id` + `codigo_externo` únicos, `produto_coluna.origem`, "campo do ERP é somente leitura" na API, selo na tela, histórico com origem.
- Falta: credenciais/agenda por fonte, conectores, tela da fonte, política de conflito edição manual × ERP (proposta: ERP vence nas colunas dele; a tela já impede a edição).

---

## 7. Frontend (aba Produtos)

- Registro: `GRUPOS[0]` depois de `conhecimento`, ícone próprio no `IconeFrontendV2`, `ABAS_SO_V2`, `switch` do `PainelDaAba`, prop `produtos` vinda de `RotaAutomacao` (`flags.includes("automacao_produtos")`). Desligada → a aba não existe e `?aba=produtos` cai no padrão.
- Contador do menu: `GET /produtos/contagem` (só com a flag).
- Dados: `useInfiniteQuery` + `proximoCursor`; `@tanstack/react-virtual` (já instalado); cabeçalho fixo; foto + nome `sticky left`.
- Gravação **por linha**: PUT com `versao` ao sair da célula (debounce 600 ms); indicador `salvando/salvo/erro`; 409 → "Alguém alterou este produto." com **Recarregar** (usa `atual`) e **Manter o meu** (reenvia com a versão de `atual`).
- Generalização sem quebrar a FAQ: extrair para `lib/planilha/` a navegação pura e o hook `useNavegacaoDaPlanilha` (Tab/Shift+Tab/Esc como hoje; setas e Enter opcionais; `rolarAte(indice)` para a virtualização). A FAQ usa os mesmos e mantém os testes.
- Editores por tipo: TEXTO, TEXTO_LONGO (painel expandido), NUMERO, MOEDA (máscara R$ via `Intl.NumberFormat('pt-BR')`, sem lib nova), SIM_NAO (switch), LISTA (`Select` do projeto), URL.
- Painéis (Colunas, Foto, Importar): `Dialog` do Base UI como painel lateral; tela cheia em 390 px. Reordenar colunas: arrastar (HTML5) **e** botões subir/descer. Sem lib nova de dnd.
- Foto: `POST /envio` → `fetch(url, {method:"POST", body: FormData(campos + file)})` → `confirmar` → `GET /foto` até `PRONTA`.
- Importar: assistente com passos (Enviar → Mapear → Prévia → Processar), arrastar e soltar, link do Google Sheets validado na hora, mapeamento em duas colunas com sugestão, prévia com erros, progresso com barra, contadores (`aria-live`) e cancelar; aviso no topo enquanto `GET /importacoes/ativa` responder.
- Estados: esqueleto, vazio ilustrado ("Cadastre os produtos que a IA pode oferecer" + Adicionar produto + Importar planilha), sem resultados, erro com tentar de novo, só leitura.
- Textos: `textos.json` (backend) **e** `textos-automacao-v2.padrao.ts` (o teste exige igualdade): `menu.produtos`, `paginas.produtos`, `produtos.*`.
- Capturas: `docs/automacao/capturas/e258/` (1440×900 claro, escuro, 1920×1080, 390×844), contraste ≥ 4,5:1 pelo `contrasteInsuficiente` existente, ao lado das da Base de conhecimento.

---

## 8. Limites (`synapse.catalogo.*` no `application.yml`)

| Limite | Padrão |
|---|---|
| colunas ativas | 50 |
| página da lista | 50 (máx. 100) |
| busca da IA | 10 (máx. 20) |
| sync interno | 500 (máx. 1.000) |
| ação em massa síncrona | 500 |
| importação | 20 MB, 50.000 linhas, 200 colunas, 200 MB descompactado, lote 500 |
| foto | 5 MB, JPG/PNG/WebP, 40 Mpx, lado ≤ 10.000 px |
| URL de leitura (tela / IA / download) | 5 min / 1 h / 5 min |
| política de envio | 10 min |

Variáveis de ambiente novas: **nenhuma obrigatória** (bucket deriva de `MIDIA_S3_BUCKET`; envio usa `MIDIA_S3_URL_PUBLICA`). O MinIO aceita CORS de qualquer origem por padrão; confirmar no ambiente.

---

## 9. Metas e medição

Massa de 100 mil produtos com 50 colunas **só em teste** (`MassaDeProdutosIT`, `generate_series` + `jsonb_build_object`). O IT registra `EXPLAIN (ANALYZE, BUFFERS)` e tempo de: primeira página por nome; página no meio (cursor); busca na tela (1 e 2 termos); busca da IA com pergunta natural; contagem; sync de 500. Importação de 50 mil linhas medida em IT com `.xlsx` gerado por `SXSSFWorkbook`.

---

## 10. Frentes e posse de arquivos

| Frente | Branch | Dona de |
|---|---|---|
| F (sequencial) | `feat/automacao-produtos` | módulo `crm-catalogo` (poms, Dockerfile), V150, domínio (§1), `FlagDoCatalogo`, `FalhaDoCatalogo`, `ProblemasDoCatalogo`, capacidade `automacao.produtos`, porta `ArmazenamentoDoCatalogo` + fake em memória para testes, regra de IP público no shared-kernel, `SchemaMigracoesIT` |
| A | `feat/automacao-produtos-a` | produtos, colunas, busca, contagem, ações em massa, reindexação, internos, `docs/21`, snapshot interno, `MassaDeProdutosIT` |
| B | `feat/automacao-produtos-b` | adaptador MinIO do catálogo (PostPolicy, leitura assinada, remoção), rotas e job de fotos, miniaturas |
| C | `feat/automacao-produtos-c` | importação (xlsx/csv/Google Sheets), job, recusadas, exportação |
| D | `feat/automacao-produtos-d` | `frontend/` inteiro + bloco de textos no `textos.json` |

Arquivos compartilhados (`application.yml`, `FalhaDoCatalogo.Motivo`, `ProblemasDoCatalogo`): cada frente **acrescenta** no fim do seu bloco, sem reordenar; a integração resolve.

---

## Desvios registrados

(cada frente acrescenta: o que o desenho pedia, o que foi feito, por quê)

### Frente F (fundação)

- **Adaptador MinIO não entrou na F.** Nenhum caso de uso da fundação injeta `ArmazenamentoDoCatalogo`, então o contexto sobe sem bean. A frente B cria o adaptador inteiro (incluindo a PostPolicy) e as propriedades `synapse.catalogo.storage.*`. Os ITs usam `ArmazenamentoDoCatalogoEmMemoria` (`crm-app/src/test`, `@Import(ArmazenamentoDoCatalogoEmMemoria.Config.class)`).
- **`codigo` uniforme.** Todo problema leva `codigo = "CATALOGO_" + motivo`, então a flag desligada responde `CATALOGO_CATALOGO_DESLIGADO`. É feio, mas não exige exceção no mapeamento e o frontend casa pelo `type`.
- **Flag desligada vira 404 num interceptor** (`CatalogoDesligadoNasRotas`), antes do `@PreAuthorize`, só para handlers do pacote `com.synapse.crm.catalogo`. Assim o ATENDENTE também recebe 404, e não 403, o que não revela a aba. Os casos de uso não repetem `exigir()`; os jobs e o fluxo interno, que não passam pelo MVC, chamam `FlagDoCatalogo.exigir()`.
- **`automacao.produtos` não tem seed por papel.** Nenhuma capacidade da automação tem; o padrão vem do teto (GESTOR/SUBGESTOR/ADMINISTRADOR, nível EDITAR). Hoje ela é aplicada de forma programática (`GET /api/v1/automacao/produtos/permissoes`). As escritas da frente A a declaram no próprio `@PreAuthorize`.
- **Decisões da F sobre valores:**
  - MOEDA arredonda HALF_UP para 2 casas.
  - Na leitura de planilha, `1.234` vale mil duzentos e trinta e quatro (agrupamento pt-BR), enquanto `12.5` e `0.125` continuam decimais.
  - O `codigo` só entra na busca se a coluna `codigo` for pesquisável.
  - SIM_NAO fica fora da busca.
- **GRANT explícito** para `synapse_app` nas 10 tabelas e na sequência `produto_evento_id_seq`, no fim da V150, como na V138/V139.

### Frente D (frontend)

Nenhuma mudança de contrato. Duas escolhas da tela que diferem do texto do desenho, sem efeito na API:

- **Envio da foto por `XMLHttpRequest`, não `fetch`** (§7): só o XHR informa o progresso do upload; continua sendo `POST multipart` direto à URL da política, com os `campos` e `file` por último, sem o token do CRM.
- **Interruptor "Ativo" grava por `PUT /{id}`, não `PATCH /{id}/ativo`** (§3.1): a linha pode ter rascunho pendente na mesma versão; mandar os dois juntos num `PUT` evita que o `PATCH` suba a versão e o rascunho caia em 409 contra a própria pessoa. O `PATCH` continua disponível para outros clientes.

Formatos que o desenho não fixa e que a tela assume (as frentes A, B e C confirmam ou avisam):

- `GET /colunas`: itens com `id, chave, rotulo, tipo, opcoes, ordem, obrigatoria, pesquisavel, visivelParaIa, largura, ativa, fixa, origem, versao`.
- `GET /{id}/foto` sem foto: **404** (`NAO_ENCONTRADO`) ou corpo `null`; os dois viram "Sem foto". `CATALOGO_DESLIGADO` continua erro.
- `GET /acoes/{id}` e `GET /exportacoes/{id}`: `{id, status: PENDENTE|PROCESSANDO|CONCLUIDA|FALHOU, total, processadas}` (+ `url` e `erro` na exportação).
- `POST /importacoes/{id}/analise`: `tiposSugeridos` como lista alinhada ao `cabecalho` ou objeto `{"<indice>": tipo}`; a tela aceita os dois.
- `POST /importacoes/{id}/previa`: `{"linhas":[{"linha": n, "celulas": [...], "erros": [{"indice"? | "coluna"?, "motivo"}]}]}`; `indice` é a coluna da planilha, `coluna` a chave do catálogo; erro sem nenhum dos dois vale para a linha.
- `GET /importacoes/{id}`: `erros` como `[{"linha", "motivo"}]`; `erro` legível quando `FALHOU`.
- `motivo` dos `erros` de `VALORES_INVALIDOS`: a tela traduz `OBRIGATORIO`, `NUMERO_INVALIDO`, `URL_INVALIDA`, `OPCAO_INVALIDA`; outro código mostra o texto genérico.

### Frente B (fotos)

- **Miniaturas em WebP (q=0,85; p=96, m=480, g=1080 no maior lado; nunca amplia).** Gravador nativo `com.github.usefulness:webp-imageio` 0.11.0 (libwebp embutida; testado no Windows/JDK 21 e no `eclipse-temurin:21-jre`). O leitor nativo dessa lib é desregistrado do `IIORegistry`: a entrada é sempre decodificada pelo leitor Java puro do TwelveMonkeys (`imageio-webp` 3.12.0, agora gerenciado no `backend/pom.xml`), para o conteúdo do usuário não passar pelo código nativo. Se a libwebp não carregar, o gravador cai sozinho para JPEG q=0,85 (fundo branco no lugar do alfa) e registra um aviso; `miniaturas` guarda a chave real, então leitores não supõem extensão. A lib traz `kotlin-stdlib`, que o BOM do Spring Boot alinha à 1.9.25.
- **Parâmetros do job em `synapse.catalogo.imagens.*`** (`ParametrosDasImagens`), fora do `LimitesDoCatalogo`, para não mudar o construtor que as outras frentes usam. Storage em `synapse.catalogo.storage.*`, ligado às variáveis `MIDIA_S3_*` existentes; bucket `${MIDIA_S3_BUCKET}-catalogo`. Nenhuma variável nova.
- **Envio inválido usa os status da tabela 3.6** (415 `TIPO_DE_ARQUIVO`, 413 `ARQUIVO_GRANDE_DEMAIS`), não o 422 citado em 3.4. Confirmar sem o objeto no storage → 400 `ENTRADA_INVALIDA` ("a foto ainda não chegou"); objeto maior que o limite → 413 e a tentativa vira `RECUSADA`.
- **Foto pronta atualiza `produto.imagem_principal_id` e `atualizado_em` sem `versao + 1`.** A seção 2 diz que todo UPDATE incrementa `versao`; aqui isso geraria 409 falso na grade logo depois do upload (o job muda o produto enquanto a tela segura a versão). A troca fica registrada no evento `FOTO` (`{"foto":[anterior, nova]}`; ator nulo no job, o usuário no DELETE).
- **`GET /foto`**: 404 `CATALOGO_NAO_ENCONTRADO` quando não há tentativa (a tela mostra "Sem foto"); `AGUARDANDO` não aparece. `status`/`motivo` vêm da última tentativa e as URLs/dimensões da principal, então uma troca em processamento ou recusada continua mostrando a foto anterior.
- **`DELETE /foto`** marca todas as imagens do produto (inclusive em processamento) como `REMOVENDO`, zera a principal e responde 204 mesmo sem foto. Os objetos saem na limpeza (a cada 60 s).
- **Limpeza**: `RECUSADA` some depois de 1 h (`recusada-mantida`), `AGUARDANDO` depois de 1 h, fotos de produtos excluídos há 30 dias vão para `REMOVENDO`; tentativas esgotadas (5) viram `RECUSADA`. Storage indisponível não gasta tentativa (adia 10 s); erro inesperado adia com espera crescente.
- **`urlDeLeitura` fica fora do circuit breaker**: é assinatura local, sem chamada de rede. Todas as outras operações passam por `catalogo-storage`.
- **Checagens de imagem copiadas, não compartilhadas**: canvas do WebP (VP8X) e limites de cabeçalho vieram de `FormatoDeArquivoBanco` para `crm-catalogo/infrastructure/imagem`, sem dependência de `crm-core`. A orientação EXIF é aplicada antes de descartar os metadados (a saída nunca leva EXIF).
- **CORS do MinIO**: o MinIO responde ao preflight com `Access-Control-Allow-Origin` aberto por padrão (provado no IT), e a política assinada limita chave, tipo, tamanho e validade; nada mudou no dokploy.
- **Fora do escopo, encontrado no caminho**: `MinioArmazenamentoDeMidia.garantirBucket` e `BucketDeAvatares.garantirBucket` marcam o bucket como pronto antes de criar; se a primeira tentativa falhar, só voltam a tentar depois de reiniciar. O adaptador do catálogo marca só depois do sucesso.

### Frente C (importação e exportação)

- **Formatos combinados com a frente D (substituem o §5.1 item 3 e completam os itens 2 e 5, e o §3.5):**
  - `POST /importacoes/{id}/analise` → `{aba, cabecalho, amostra, sugestao:[{indice,coluna}], tiposSugeridos}`. `tiposSugeridos` é uma lista alinhada ao `cabecalho`. Cabeçalho em branco vira `"Coluna N"`.
  - `POST /importacoes/{id}/previa` → `{"linhas":[{"linha", "celulas":[valores originais, na largura do cabeçalho], "erros":[{"indice"?, "coluna"?, "motivo"}]}]}`.
    - O erro de uma célula mapeada traz os dois campos: `indice` (coluna da planilha) e `coluna` (chave do catálogo).
    - Erro sem nenhum dos dois vale para a linha inteira.
    - `motivo` vem em português, sem rótulo (ex.: `"número inválido"`, `"repetido no arquivo"`).
  - `GET /importacoes/{id}` → `{id, status, fonte, total, processadas, criadas, atualizadas, recusadas, erros:[{linha,motivo}] (≤ 20), erro, cancelamentoSolicitado, iniciadaEm, concluidaEm}`.
    - `motivo` = `"Rótulo: motivo; …"`.
    - `erro` vem legível quando `FALHOU`.
    - `total` fica `null` até a primeira rodada do job contar as linhas.
  - `POST /importacoes/{id}/processar` → 202 `{id, status:"PROCESSANDO"}`.
  - `POST /importacoes/{id}/cancelar` → 202 com o mesmo corpo do `GET`. Se ainda não processava, já volta `CANCELADA`; se processava, volta `cancelamentoSolicitado: true` e para no fim do lote.
  - `GET /exportacoes/{id}` → `{id, status: PENDENTE|PROCESSANDO|CONCLUIDA|FALHOU, total, processadas, url?, erro?}`. Campos nulos são omitidos.
  - `POST /exportacoes` → 202 `{id, status:"PENDENTE", processadas:0}` + `Location`.
- **Erro de mapeamento na prévia** → 400 `ENTRADA_INVALIDA` com `erros:[{campo, motivo}]`, sendo `motivo` um destes: `NOME_NAO_MAPEADO`, `CODIGO_NAO_MAPEADO`, `INDICE_FORA_DA_PLANILHA`, `INDICE_REPETIDO`, `COLUNA_INEXISTENTE`, `COLUNA_REPETIDA`.
- **Leitura:**
  - **Número da linha:** `linha` é o número da linha física na planilha (o cabeçalho é a 1 quando está no topo).
  - **Cabeçalho:** é a primeira linha não vazia.
  - **Linhas vazias:** são ignoradas e não contam no total.
  - **Formatação de número no `.xlsx`:** usa o `DataFormatter` em pt-BR, para `1234,5` não virar `1,234.5`.
- **Coluna nova no IT.** O IT grava a coluna nova direto em `produto_coluna`, simulando o `POST /colunas` da frente A, que não existe neste ramo.
- **Atualização por código:**
  - Célula vazia não apaga o valor gravado.
  - Linha sem mudança não conta como atualizada e não gera evento.
  - Produto do ERP mantém o nome e as colunas de origem ERP.
  - A recusa `CODIGO_EM_USO` vale só para `ADICIONAR`.
- **Idempotência em três camadas, na mesma transação:**
  - Checkpoint condicional (`WHERE linha_checkpoint = esperado`).
  - `ON CONFLICT (importacao_id, importacao_linha) DO NOTHING`.
  - Linha já criada pela mesma importação vira "sem efeito".
  - Os códigos das linhas puladas até o checkpoint são relidos, para detectar código repetido entre rodadas.
- **Contagem ao reprocessar.** Reprocessar do zero não regrava a recusa (`ON CONFLICT` na PK), então o contador `recusadas` dessa segunda passada fica 0.
- **Rodada com tempo máximo** (`synapse.catalogo.planilhas.rodada-maxima`, 20 s):
  - Depois do lote que passa do tempo, a rodada solta o lease (`lease_ate = now()`) e a seguinte retoma do checkpoint. Assim o thread do agendador não fica preso por minutos.
  - Falha inesperada adia o lease por `espera-apos-falha` (30 s).
  - Planilha ilegível ou coluna mapeada desativada depois da prévia → `FALHOU` com texto legível.
- **Arquivo enviado e arquivo exportado:**
  - O arquivo enviado é removido do storage quando a importação termina (`CONCLUIDA`, `CANCELADA` ou `FALHOU`). Depois disso, o `recusadas.csv` sai só do banco.
  - Na exportação, depois de 24 h o job remove o objeto e zera `objeto`. O status continua `CONCLUIDA` e o `GET` deixa de trazer `url`.
- **`recusadas.csv`:**
  - Sai em streaming direto na resposta, no thread da requisição, paginado de 1.000 em 1.000.
  - Formato: BOM, `;`, proteção contra fórmula.
  - Colunas: `Linha`, `Motivo` e depois as colunas originais da planilha.
- **Zip bomb:**
  - Antes do POI abrir o pacote, uma inspeção própria descompacta cada entrada contando bytes. Ela recusa: soma > `descompactado`, entrada > 100 MB, taxa < 1:100 (depois de 100 KB), mais de 1.000 entradas, `vbaProject` (→ 415) e pacote sem `spreadsheetml.sheet.main` (→ 415).
  - Os `ZipSecureFile.set*` do POI são estáticos (globais da JVM). São definidos com os mesmos valores do desenho.
- **CSV no Excel brasileiro:**
  - Número com vírgula decimal e sem agrupamento.
  - MOEDA com 2 casas.
  - SIM_NAO e Ativo como `Sim`/`Não`.
  - A proteção contra fórmula se aplica só a texto.
- **Filtro da exportação:**
  - Implementado isolado (`ExportacoesRepositorioJdbc`): `q`, `ativo`, `foto` (`com`/`sem`) e `f` (só colunas ativas LISTA/SIM_NAO, senão 400 `FILTRO_INVALIDO`).
  - Na integração, unificar com o `FiltroDeProdutos` da frente A.
  - As colunas do catálogo também são lidas por um leitor JDBC próprio (`ColunasDoCatalogoJdbc`). Na integração, trocar pelo repositório de colunas da frente A.
- **Google Sheets:**
  - **Status HTTP:** 401/403, página HTML ou redirecionamento para `accounts.google.com` → `PLANILHA_NAO_PUBLICA`; 400/404 → `LINK_INVALIDO`.
  - **Circuit breaker:** só rede, 5xx e 429 contam (recusa do usuário volta como valor, fora do circuito).
  - **Construtor de teste:** o cliente tem um construtor package-private que recebe `Dns` e uma troca de destino, só para o MockWebServer. A política de host é sempre conferida na URL lógica.
- **Logs:** o agendador loga só o tipo do erro, sem pilha, porque a mensagem de um erro do Postgres pode trazer o valor de uma célula.
- **`commons-io` 2.22.0 fixado no pom raiz (`dependencyManagement`).** O `tika-core` 2.9.2, declarado antes, trazia o 2.15.1. Com ele, o poi 6 e o commons-csv 1.14 quebravam em tempo de execução (`NoSuchMethodError` em `BoundedInputStream.builder`/`CSVParser.Builder.getReader`). Isso afeta também o `poi` do crm-atendimento, que passa a resolver a versão certa.
- **Dependência nova só de teste:** `com.squareup.okhttp3:mockwebserver` 4.12.0 (mesma versão do okhttp), no crm-catalogo, para testar a proteção SSRF sem internet.
- **Próximos passos:**
  - URL de foto na planilha (fora do escopo; o desenho deixa para depois).
  - `reWriteBatchedInserts=true` no pool geral, se a vazão da importação importar (ver `e258-medicoes-importacao.md`: 50 mil linhas em 60–103 s).

### Frente A (produtos, colunas, busca, massa, internos)

- **`ArmazenamentoDoCatalogo` por `ObjectProvider`** (`UrlsDeFoto`): até a frente B entrar não há bean, e os demais contextos de IT precisam subir. Sem bean, ou com o storage fora, a lista e a IA saem sem `fotoUrl`/`miniaturaUrl` (log `warn`), em vez de falhar a consulta inteira.
- **Busca da IA em duas fases.** O desenho pedia um só `OR` dos termos. Com 100 mil produtos, perguntas naturais ("tem furadeira de impacto sem fio?") casam dezenas de milhares de linhas no `OR` e ranquear todas estoura os 150 ms. Fase 1: produtos com **todos** os termos (o que o cliente quis dizer), ranqueados. Se vierem menos que `limite` e houver mais de um termo, fase 2: **qualquer** termo, com teto de `synapse.catalogo.processamento.candidatos-da-ia` (2.000) candidatos, sem repetir os da fase 1. A fórmula de relevância é a do desenho, mas só para os **100 primeiros** de uma pré-ordenação barata (código exato, quantos termos casam, nome): `word_similarity` custou 170 ms para 2.000 candidatos × 4 termos na `MassaDeProdutosIT` (ver `e258-medicoes.md`). Custo: na fase 2 os 2.000 candidatos são os primeiros que o índice entrega, não os 2.000 melhores; e numa pergunta de um termo só que casa milhares de produtos, os 100 ranqueados são os primeiros em ordem alfabética.
- **ETag da sincronização inclui o pedido** (`desde` e `limite`) além do estado do catálogo; sem isso, a página 2 do retrato devolveria 304 com o ETag da página 1. O `versaoCatalogo` do corpo continua sendo só o estado (`max(atualizado_em)`, `count(*)`, `max(produto_coluna.atualizado_em)`).
- **Folga de 1 s só no fim de uma rodada.** Dentro do retrato ou de um incremental paginado o cursor é exato `(atualizado_em, id)`; o `proximo` da última página (`fim = true`) volta 1 s. Página vazia num incremental devolve o mesmo cursor.
- **Reindexação não mexe em `versao` nem `atualizado_em`.** Recalcular `busca` não é alteração do produto: não pode gerar 409 em quem está editando nem reenviar o catálogo inteiro na sincronização.
- **Converter para TEXTO** (troca de tipo de NUMERO/MOEDA/SIM_NAO para TEXTO/TEXTO_LONGO) reescreve os valores como texto em todas as linhas (inclusive excluídas, para a restauração não trazer valor de outro tipo) e conta como alteração (`versao + 1`, `atualizado_em`), para a IA receber o novo formato. Os demais tipos são conservadores: NUMERO/MOEDA aceitam só número JSON; SIM_NAO só booleano; LISTA só texto entre as opções; URL só texto `http(s)://`.
- **`produtosQueImpedem`** é a propriedade do 422 em `TIPO_INCOMPATIVEL`, `OPCAO_EM_USO` e `OBRIGATORIA_COM_VAZIOS` (contagem de não excluídos); `LIMITE_DE_COLUNAS` leva `limite`.
- **`PUT /colunas/{id}` é parcial**: campo ausente ou `null` mantém o valor atual (`versao` obrigatória). Coluna fixa aceita só `rotulo`, `largura`, `visivelParaIa` (e `pesquisavel` no `codigo`).
- **Ação em massa por job**: um lote (`synapse.catalogo.processamento.lote`, 1.000) por rodada do agendador, lease liberado ao fim de cada lote; `processadas` conta linhas lidas (as que já estavam no estado pedido também contam). O filtro é reavaliado a cada lote: se uma coluna do filtro deixar de ser filtrável, a ação termina em `FALHOU`.
- **Contagem em cache por réplica** (15 s, `contagem-em-cache`), invalidada na hora pelas escritas da própria réplica; em outra réplica o número pode ficar até 15 s defasado.
- **Auditoria**: `@Auditable` em criar/atualizar/reordenar/desativar/reativar coluna (`COLUNA_DE_PRODUTO`, allowlist no `SerializadorAuditavel`), excluir produto e ação em massa (`capturarDados = false`). Criar/editar produto não vai para o `audit_log`: o histórico próprio é `produto_evento` (antes/depois por campo).
- **Sem `@Schema`/`@Operation` no módulo**: `crm-catalogo` não depende de `swagger-annotations`; o snapshot do `/internal/v1` sai dos records tipados. O springdoc nomeia o schema pelo nome simples da classe, então os records de resposta têm nomes únicos no projeto (`ResultadoDaBuscaDeProdutos`, `ProdutoParaIa`, `PaginaDeProdutosSincronizados`, `ProdutoSincronizado`, `ColunaParaIa`, `ResultadoDaAcaoEmMassa`…): um `Item`/`Resultado` aninhado colidia com schemas já existentes e corrompia o contrato.

### Integração (unificações e revisão de segurança)

Unificações pendentes das frentes, sem mudar contrato HTTP:

- **Exportação usa o filtro e a consulta da lista.** `FiltroDaExportacao`, `ProdutoExportado` e `ColunasDoCatalogoJdbc` saíram.
  - O `POST /exportacoes` monta um `FiltroDeProdutos` e confere com `resolver(colunas)` (400 antes de enfileirar).
  - O filtro é gravado com `comoMapa()`.
  - O job lê com `deMapa`, resolve de novo contra as colunas da hora e pagina por `ProdutoRepositorio.listar(…, NOME, …)`. O total sai de `contarQueCasam`.
  - Se uma coluna do filtro deixar de ser filtrável entre o pedido e o job, a exportação termina em `FALHOU`, como a ação em massa.
  - Filtros gravados no formato antigo (booleano tipado em `f`, chaves nulas) continuam legíveis.
- **`produto_evento` tem um único `INSERT`** (`EventosDoProdutoJdbc`), usado pela tela, pela ação em massa, pela importação e pela foto.
  - Importação: `EventoDoProduto.daImportacao`, gravado por `ProdutoRepositorio.registrar` na mesma transação do lote.
  - Foto: `EventoDoProduto.daFoto`, com `{"foto":[anterior, nova]}`.
  - `ProdutosDaImportacao` perdeu `colunas()`, `versaoDaBusca()` e `registrarEventos()`. As colunas vêm do `ColunaRepositorio`; a versão da busca, do `EstadoDaBusca`. Agora `catalogo_estado` tem uma leitura só.
- **`ContagemEmCache.invalidar()`** limpa na hora e de novo no fim da transação (`TransactionSynchronization`). Sem a segunda limpeza, uma leitura entre a invalidação e o commit guardava o número antigo por 15 s.
  - A importação invalida a cada lote.
  - A ação em massa já invalidava a cada lote, pela `AplicacaoDaAcao`, tanto na via síncrona quanto no job.
- **`FiltroDeProdutos` com valor nulo em `f`** (`{"f":{"cor":null}}`) responde 400 `FILTRO_INVALIDO`. Antes era NPE (500) no `Map.copyOf`, tanto na ação em massa quanto na exportação.
- **`@PreAuthorize`**: os textos repetidos das frentes B e C viraram as constantes de `AcessoAoCatalogo`. A expressão é a mesma.

Revisão de segurança:

- **Tetos (409)**, em `synapse.catalogo.protecoes` (`ProtecoesDoCatalogo`):
  - **Exportação:** 1 `PENDENTE`/`PROCESSANDO` por pessoa → `EXPORTACAO_EM_ANDAMENTO`.
  - **Foto:** 5 `AGUARDANDO` por produto → `ENVIOS_DE_FOTO_PENDENTES`.
  - **Importação:** 5 `ENVIADA`/`ANALISADA` por pessoa → `IMPORTACOES_ABERTAS`. É conferido antes de ler o upload ou baixar do Google.
  - Os tetos são contagens sem trava: duas requisições simultâneas podem passar do teto por uma. É aceitável para conter abuso, e o teto não é regra de negócio.
- **Retenção:**
  - **Cancelamento:** cancelar antes de processar remove `importacoes/<id>/arquivo` na hora. Com o storage fora, responde 503, e repetir o cancelamento remove de novo.
  - **Limpeza:** o job `limparImportacoes` roda a cada 10 min, com a primeira rodada só depois de um intervalo.
    - Expira as `ENVIADA`/`ANALISADA` criadas há mais de 24 h: marca `CANCELADA` com `erro = "Importação expirada"` e depois remove o objeto.
    - Marca antes de remover para não apagar o arquivo de uma importação que começou a processar no mesmo instante. Se a remoção falhar depois de marcar, o objeto fica órfão (só log).
  - **Recusas:** as de importações `CONCLUIDA`/`CANCELADA`/`FALHOU` encerradas há mais de 30 dias são apagadas. `FALHOU` entrou junto com as duas pedidas por também ser estado final.
- **Memória do `.xlsx`:** análise e prévia de `.xlsx` na thread HTTP passam por um semáforo (`leituras-de-planilha-simultaneas: 2`, sem espera).
  - Ocupado → 503 `LEITURA_DE_PLANILHA_OCUPADA` com `Retry-After: 5`.
  - CSV e o job não passam pelo semáforo. O job já processa uma importação por vez.
  - O teto de descompactado (200 MB) não mudou.
- **Política de envio da foto:** validade de 5 min (§3.4 e §8 diziam 10 min).
- **Google Sheets:** o redirecionamento só segue para `docs.google.com` e `doc-<…>.googleusercontent.com` (um rótulo só). Outro host em `*.googleusercontent.com` → 422 `LINK_INVALIDO`.
- **`GET /exportacoes/{id}`:** só para quem pediu. O id de outra pessoa responde 404 (`NAO_ENCONTRADO`), sem revelar que existe.
- **JSON malformado** em qualquer corpo do catálogo → 400 `ENTRADA_INVALIDA` pelo `ProblemasDoCatalogo`, sem repetir trecho do corpo.
  - Antes caía no `DefaultHandlerExceptionResolver`, que loga em WARN a mensagem do Jackson.
  - Essa mensagem traz valores do corpo (ex.: `from String "..."`).
- **Não mudou:** o padrão `minioadmin` de `MIDIA_S3_ACCESS_KEY`/`SECRET_KEY` (mesmo padrão do storage de mídia). Produção define as variáveis.

Contrato OpenAPI (achados do `verify` completo, sem mudar o JSON das rotas):

- `MapeamentoDaImportacao.Destino` virou `DestinoDaColuna`. O springdoc dá aos schemas o nome simples da classe. Assim, o `Destino` do catálogo (`indice`, `coluna`) substituía o `Destino` do atendimento (`id`, `nome`) em `GET /internal/v1/atendimentos/atendentes`, e o `ContratoInternalV1IT` acusava a mudança do contrato interno.
- As 35 operações do catálogo (33 públicas e 2 internas) ganharam `@Operation` com resumo e descrição, exigidos pelo `OpenApiIT`. Por isso o `crm-catalogo` passa a depender de `swagger-annotations-jakarta`, como `crm-atendimento` e `crm-campanhas`.

CI (PR #417):

- Os ITs com MinIO real usavam `quay.io/minio/minio:RELEASE.2025-09-07T16-13-09Z`. O CI recebeu 401 no pull: a MinIO tirou as imagens públicas do quay.io e do Docker Hub, e o pull anônimo é recusado nos dois. Os testes passam a usar `cgr.dev/chainguard/minio:latest`, que é pública e roda o mesmo binário. **Risco fora da E258:** o `dokploy-stack.yml` usa a mesma imagem do quay.io; um nó sem a imagem em cache não consegue subir o MinIO.
