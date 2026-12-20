package com.synapse.crm.catalogo.domain.planilha;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

import com.synapse.crm.catalogo.domain.ColunaDoProduto;
import com.synapse.crm.catalogo.domain.ErroDeCampo;
import com.synapse.crm.catalogo.domain.ModoDeImportacao;
import com.synapse.crm.catalogo.domain.ValoresDoProduto;
import com.synapse.crm.catalogo.domain.planilha.DecisaoDaLinha.Atualizar;
import com.synapse.crm.catalogo.domain.planilha.DecisaoDaLinha.Criar;
import com.synapse.crm.catalogo.domain.planilha.DecisaoDaLinha.Recusar;
import com.synapse.crm.catalogo.domain.planilha.DecisaoDaLinha.SemEfeito;

/**
 * Decide o destino de cada linha (desenho, secao 5.3). Puro: quem chama busca os produtos existentes pelo
 * codigo e grava as decisoes. A mesma regra serve a previa e ao processamento.
 *
 * <p>Regras:
 * <ul>
 *   <li>codigo que ja apareceu numa linha anterior do arquivo → recusa {@code CODIGO_REPETIDO} (vale a primeira);
 *   <li>produto criado por esta mesma linha desta importacao → {@link SemEfeito} (reprocessar nao duplica);
 *   <li>ADICIONAR: codigo ja cadastrado → recusa {@code CODIGO_EM_USO};
 *   <li>ATUALIZAR_POR_CODIGO: sem codigo → recusa; codigo existente → atualiza, senao cria;
 *   <li>na atualizacao, celula vazia nao apaga valor; produto do ERP mantem nome e as colunas de origem ERP;
 *       coluna desativada mantem o valor gravado.
 * </ul>
 */
public final class PlanejadorDaImportacao {

    public static final int MAXIMO_NOME = 200;
    public static final int MAXIMO_CODIGO = 60;

    private final UUID importacaoId;
    private final ModoDeImportacao modo;
    private final MapeamentoDaImportacao mapeamento;
    private final List<ColunaDoProduto> colunas;
    private final Set<String> colunasDoErp;

    public PlanejadorDaImportacao(UUID importacaoId, ModoDeImportacao modo, MapeamentoDaImportacao mapeamento,
            List<ColunaDoProduto> colunas) {
        this.importacaoId = Objects.requireNonNull(importacaoId, "importacaoId");
        this.modo = Objects.requireNonNull(modo, "modo");
        this.mapeamento = Objects.requireNonNull(mapeamento, "mapeamento");
        this.colunas = List.copyOf(colunas);
        this.colunasDoErp = colunas.stream().filter(c -> c.origem() == ColunaDoProduto.Origem.ERP)
                .map(ColunaDoProduto::chave).collect(Collectors.toUnmodifiableSet());
    }

    /**
     * @param existentes produtos nao excluidos cujo {@code upper(codigo)} aparece nas linhas, pela chave comparavel
     * @param codigosVistos codigos comparaveis das linhas anteriores do arquivo; recebe os destas linhas
     */
    public List<DecisaoDaLinha> planejar(List<ProdutoDaLinha> linhas, Map<String, ProdutoExistente> existentes,
            Set<String> codigosVistos) {
        List<DecisaoDaLinha> decisoes = new ArrayList<>(linhas.size());
        for (ProdutoDaLinha linha : linhas) {
            decisoes.add(decidir(linha, existentes, codigosVistos));
        }
        return decisoes;
    }

    private DecisaoDaLinha decidir(ProdutoDaLinha linha, Map<String, ProdutoExistente> existentes,
            Set<String> codigosVistos) {
        String codigo = linha.codigoComparavel().orElse(null);
        if (codigo != null && !codigosVistos.add(codigo)) {
            return recusa(linha, ColunaDoProduto.CHAVE_CODIGO, MotivoDaLinha.CODIGO_REPETIDO.name());
        }
        ProdutoExistente existente = codigo == null ? null : existentes.get(codigo);
        if (existente != null && existente.criadoPor(importacaoId, linha.linha())) {
            return new SemEfeito(linha.linha());
        }
        if (existente != null && existente.criadoPor(importacaoId)) {
            return recusa(linha, ColunaDoProduto.CHAVE_CODIGO, MotivoDaLinha.CODIGO_REPETIDO.name());
        }
        if (modo.exigeCodigo() && codigo == null) {
            return recusa(linha, ColunaDoProduto.CHAVE_CODIGO, ErroDeCampo.Motivo.OBRIGATORIO.name());
        }
        if (existente == null) {
            return criar(linha);
        }
        if (!modo.exigeCodigo()) {
            return recusa(linha, ColunaDoProduto.CHAVE_CODIGO, MotivoDaLinha.CODIGO_EM_USO.name());
        }
        return atualizar(linha, existente);
    }

    private DecisaoDaLinha criar(ProdutoDaLinha linha) {
        List<ErroDeCelula> erros = new ArrayList<>(errosDoNomeECodigo(linha.nome(), linha.codigo()));
        ValoresDoProduto.Validacao validacao = ValoresDoProduto.validar(linha.valores(), colunas);
        erros.addAll(emCelulas(validacao.erros()));
        if (!erros.isEmpty()) {
            return new Recusar(linha.linha(), erros);
        }
        return new Criar(linha.linha(), linha.nome(), linha.codigo(), validacao.valores().comoMapa());
    }

    private DecisaoDaLinha atualizar(ProdutoDaLinha linha, ProdutoExistente existente) {
        boolean doErp = existente.origem().somenteLeituraNaApi();
        String nome = doErp || linha.nome().isEmpty() ? existente.nome() : linha.nome();
        List<ErroDeCelula> erros = new ArrayList<>(errosDoNomeECodigo(nome, existente.codigo()));
        Map<String, Object> entrada = new LinkedHashMap<>(valoresQueGuardam(existente.valores()));
        linha.valores().forEach((chave, celula) -> {
            if (!celula.isEmpty() && !(doErp && colunasDoErp.contains(chave))) {
                entrada.put(chave, celula);
            }
        });
        ValoresDoProduto.Validacao validacao = ValoresDoProduto.validar(entrada, colunas);
        erros.addAll(emCelulas(validacao.erros()));
        if (!erros.isEmpty()) {
            return new Recusar(linha.linha(), erros);
        }
        Map<String, Object> depois = new LinkedHashMap<>(validacao.valores().comoMapa());
        existente.valores().forEach(depois::putIfAbsent);
        Map<String, List<Object>> alteracoes = alteracoes(existente, nome, depois);
        return alteracoes.isEmpty()
                ? new SemEfeito(linha.linha())
                : new Atualizar(linha.linha(), existente.id(), nome, existente.codigo(), depois, alteracoes);
    }

    /** Valores gravados de colunas ativas que guardam valor; o resto volta intacto depois da validacao. */
    private Map<String, Object> valoresQueGuardam(Map<String, Object> valores) {
        Set<String> ativas = colunas.stream().filter(ColunaDoProduto::guardaValor).map(ColunaDoProduto::chave)
                .collect(Collectors.toSet());
        Map<String, Object> filtrados = new LinkedHashMap<>();
        valores.forEach((chave, valor) -> {
            if (ativas.contains(chave)) {
                filtrados.put(chave, valor);
            }
        });
        return filtrados;
    }

    private static Map<String, List<Object>> alteracoes(ProdutoExistente existente, String nome,
            Map<String, Object> depois) {
        Map<String, List<Object>> alteracoes = new LinkedHashMap<>();
        if (!Objects.equals(existente.nome(), nome)) {
            alteracoes.put(ColunaDoProduto.CHAVE_NOME, par(existente.nome(), nome));
        }
        Set<String> chaves = new LinkedHashSet<>(existente.valores().keySet());
        chaves.addAll(depois.keySet());
        for (String chave : chaves) {
            Object antes = existente.valores().get(chave);
            Object novo = depois.get(chave);
            if (!mesmoValor(antes, novo)) {
                alteracoes.put(chave, par(antes, novo));
            }
        }
        return alteracoes;
    }

    /** Numero compara por valor ({@code 10.5} = {@code 10.50}); o resto por {@code equals}. */
    static boolean mesmoValor(Object a, Object b) {
        if (a instanceof Number x && b instanceof Number y) {
            return new BigDecimal(x.toString()).compareTo(new BigDecimal(y.toString())) == 0;
        }
        return Objects.equals(a, b);
    }

    private static List<Object> par(Object antes, Object depois) {
        return Collections.unmodifiableList(Arrays.asList(antes, depois));
    }

    private List<ErroDeCelula> errosDoNomeECodigo(String nome, String codigo) {
        List<ErroDeCelula> erros = new ArrayList<>(2);
        if (nome == null || nome.isEmpty()) {
            erros.add(erro(ColunaDoProduto.CHAVE_NOME, ErroDeCampo.Motivo.OBRIGATORIO));
        } else if (nome.length() > MAXIMO_NOME) {
            erros.add(erro(ColunaDoProduto.CHAVE_NOME, ErroDeCampo.Motivo.TEXTO_GRANDE_DEMAIS));
        }
        if (codigo != null && codigo.length() > MAXIMO_CODIGO) {
            erros.add(erro(ColunaDoProduto.CHAVE_CODIGO, ErroDeCampo.Motivo.TEXTO_GRANDE_DEMAIS));
        }
        return erros;
    }

    private ErroDeCelula erro(String coluna, ErroDeCampo.Motivo motivo) {
        return new ErroDeCelula(mapeamento.indiceDe(coluna).orElse(null), coluna, motivo.name());
    }

    private List<ErroDeCelula> emCelulas(List<ErroDeCampo> erros) {
        return erros.stream()
                .map(e -> new ErroDeCelula(mapeamento.indiceDe(e.campo()).orElse(null), e.campo(), e.motivo().name()))
                .toList();
    }

    private DecisaoDaLinha recusa(ProdutoDaLinha linha, String coluna, String motivo) {
        return new Recusar(linha.linha(),
                List.of(new ErroDeCelula(mapeamento.indiceDe(coluna).orElse(null), coluna, motivo)));
    }
}
