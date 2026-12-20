package com.synapse.crm.catalogo.application;

import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;

/**
 * Toda recusa do catalogo atravessa as camadas so com o motivo e, quando o contrato pede, propriedades extras
 * do Problem Details ({@code atual}, {@code erros}, {@code produtosQueImpedem}...). {@code ProblemasDoCatalogo}
 * traduz o motivo em status HTTP (desenho, secao 3.6).
 *
 * <p>Nunca carrega nome de arquivo, conteudo de celula, URL assinada nem a causa original — a mensagem e o
 * nome do motivo, e a pilha nem e preenchida. O {@code detalhe} opcional substitui o texto padrao do motivo e
 * vai para a tela: so texto escrito para o usuario.
 *
 * <p>Motivo novo: acrescente no fim da sua secao, sem reordenar. O {@code switch} de
 * {@code ProblemasDoCatalogo} e exaustivo e quebra o build ate o status ser escolhido.
 */
public class FalhaDoCatalogo extends RuntimeException {

    private static final long serialVersionUID = 1L;

    public enum Motivo {
        // 404
        /** Flag {@code automacao_produtos} desligada: o catalogo nao existe nesta instancia. */
        CATALOGO_DESLIGADO,
        NAO_ENCONTRADO,
        // 400
        ENTRADA_INVALIDA,
        FILTRO_INVALIDO,
        // 409
        /** Propriedade {@code atual}: o item como esta gravado. */
        CONFLITO_DE_VERSAO,
        CODIGO_EM_USO,
        IMPORTACAO_EM_ANDAMENTO,
        /** A pessoa ja tem uma exportacao pendente ou em processamento (revisao de seguranca). */
        EXPORTACAO_EM_ANDAMENTO,
        /** O produto ja tem o maximo de envios de foto pedidos e nao confirmados. */
        ENVIOS_DE_FOTO_PENDENTES,
        /** A pessoa ja tem o maximo de importacoes enviadas ou analisadas sem processar. */
        IMPORTACOES_ABERTAS,
        // 413
        ARQUIVO_GRANDE_DEMAIS,
        // 415
        TIPO_DE_ARQUIVO,
        // 422
        /** Propriedade {@code erros}: {@code [{"campo","motivo"}]}. */
        VALORES_INVALIDOS,
        LIMITE_DE_COLUNAS,
        COLUNA_FIXA,
        /** Propriedade {@code produtosQueImpedem}. */
        TIPO_INCOMPATIVEL,
        OPCAO_EM_USO,
        OBRIGATORIA_COM_VAZIOS,
        CAMPO_DO_ERP,
        PLANILHA_INVALIDA,
        PLANILHA_NAO_PUBLICA,
        LINK_INVALIDO,
        // 503
        STORAGE_INDISPONIVEL,
        GOOGLE_INDISPONIVEL,
        /** Leituras de planilha simultaneas no limite desta replica (memoria do {@code .xlsx}). */
        LEITURA_DE_PLANILHA_OCUPADA
    }

    private final Motivo motivo;
    private final String detalhe;
    /** Excecao nunca e serializada aqui; transient so para o lint {@code serial}. */
    private final transient Map<String, Object> propriedades;

    public FalhaDoCatalogo(Motivo motivo) {
        this(motivo, null, Map.of());
    }

    public FalhaDoCatalogo(Motivo motivo, Map<String, ?> propriedades) {
        this(motivo, null, propriedades);
    }

    /**
     * @param detalhe texto para o usuario no lugar do padrao do motivo; {@code null} usa o padrao
     * @param propriedades extras do Problem Details; chaves e valores nao nulos, serializaveis em JSON
     */
    public FalhaDoCatalogo(Motivo motivo, String detalhe, Map<String, ?> propriedades) {
        super(Objects.requireNonNull(motivo, "motivo").name(), null, false, false);
        this.motivo = motivo;
        this.detalhe = detalhe;
        this.propriedades = propriedades == null ? Map.of()
                : Collections.unmodifiableMap(new LinkedHashMap<>(propriedades));
    }

    public Motivo motivo() {
        return motivo;
    }

    public Optional<String> detalhe() {
        return Optional.ofNullable(detalhe).filter(d -> !d.isBlank());
    }

    /** Somente leitura, na ordem em que foram passadas. */
    public Map<String, Object> propriedades() {
        return propriedades;
    }
}
