package com.synapse.crm.catalogo.application.foto;

/**
 * O conteudo nunca vai virar foto: tentar de novo nao adianta. A mensagem e o motivo gravado em
 * {@code produto_imagem.motivo} e mostrado na tela — texto para o usuario, sem nome de arquivo nem detalhe tecnico.
 */
public class ImagemRecusadaException extends RuntimeException {

    private static final long serialVersionUID = 1L;

    public static final String CONTEUDO_INVALIDO = "O arquivo não é uma imagem JPG, PNG ou WebP válida.";
    public static final String TIPO_DIVERGENTE = "O conteúdo do arquivo não corresponde ao tipo informado.";
    public static final String GRANDE_DEMAIS = "A imagem passa do tamanho máximo permitido.";
    public static final String PIXELS_DEMAIS = "A imagem tem resolução grande demais. Reduza e envie de novo.";

    public ImagemRecusadaException(String motivo) {
        super(motivo, null, false, false);
    }

    public String motivo() {
        return getMessage();
    }
}
