-- =========================================================
-- V150: catalogo de produtos da automacao (E258).
-- Desenho: docs/automacao/e258-catalogo-de-produtos.md, secao 2.
--
-- Dado da instancia, sem RLS: a autorizacao fica nos casos de uso (@PreAuthorize; ler = automacao.ver,
-- escrever = automacao.produtos). Nasce atras da flag automacao_produtos, DESLIGADA: sem ela as rotas
-- respondem 404 e os jobs nao rodam — o sistema fica identico ao de antes.
--
-- Busca: produto.busca e texto ja normalizado pela aplicacao (TextoDeBusca: sem acento, minusculo), indexado
-- por GIN trigram. Sem unaccent de proposito (so pg_trgm e exigida).
-- =========================================================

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
  opcoes JSONB,                              -- so LISTA: ate 100 opcoes de ate 60 chars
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
  importacao_id UUID, importacao_linha INT,  -- idempotencia da importacao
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
CREATE INDEX ix_produto_sync ON produto (atualizado_em, id);              -- inclui excluidos (lapides)
CREATE INDEX ix_produto_busca ON produto USING gin (busca gin_trgm_ops) WHERE excluido_em IS NULL;
CREATE INDEX ix_produto_valores ON produto USING gin (valores jsonb_path_ops) WHERE excluido_em IS NULL;
CREATE INDEX ix_produto_reindexar ON produto (versao_busca, id);

CREATE TABLE produto_imagem (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  produto_id UUID NOT NULL REFERENCES produto(id),
  objeto VARCHAR(300) NOT NULL,              -- chave do original, gerada pelo servidor
  miniaturas JSONB NOT NULL DEFAULT '{}'::jsonb, -- {"p":"...","m":"...","g":"..."}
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

-- ---------------------------------------------------------------------------
-- Colunas padrao (ordem 10..50), todas visiveis para a IA. nome e codigo existem aqui so para rotulo,
-- ordem e largura (e pesquisavel do codigo): o valor vive nas colunas reais de produto. largura NULL = a
-- tela decide.
-- ---------------------------------------------------------------------------
INSERT INTO produto_coluna (chave, rotulo, tipo, ordem, obrigatoria, pesquisavel, fixa) VALUES
  ('nome',      'Nome',      'TEXTO',       10, TRUE,  TRUE,  TRUE),
  ('codigo',    'Código',    'TEXTO',       20, FALSE, TRUE,  TRUE),
  ('preco',     'Preço',     'MOEDA',       30, FALSE, FALSE, FALSE),
  ('descricao', 'Descrição', 'TEXTO_LONGO', 40, FALSE, TRUE,  FALSE),
  ('estoque',   'Estoque',   'NUMERO',      50, FALSE, FALSE, FALSE)
ON CONFLICT (chave) DO NOTHING;

-- Explicito, como na V138/V139: nao depender de quem rodou a V13 para os default privileges valerem.
GRANT SELECT, INSERT, UPDATE, DELETE ON
  produto_fonte, produto_coluna, catalogo_estado, produto, produto_imagem, produto_importacao,
  produto_importacao_recusa, produto_exportacao, produto_acao_em_massa, produto_evento
  TO synapse_app;
GRANT USAGE, SELECT ON SEQUENCE produto_evento_id_seq TO synapse_app;
