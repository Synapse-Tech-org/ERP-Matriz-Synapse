package com.synapse.crm.catalogo.application.importacao;

import java.net.URI;
import java.net.URISyntaxException;
import java.util.Locale;
import java.util.Objects;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import com.synapse.crm.catalogo.application.FalhaDoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo.Motivo;

/**
 * Link de planilha do Google Sheets aceito pela importacao (desenho, secao 5.4): so
 * {@code https://docs.google.com/spreadsheets/d/<id>/...}, sem porta, sem usuario. O que se baixa e sempre o
 * export CSV montado aqui — nunca o endereco que o usuario colou.
 *
 * @param planilha identificador da planilha ({@code [A-Za-z0-9_-]{20,}})
 * @param aba {@code gid} da aba (padrao 0)
 */
public record LinkDoGoogleSheets(String planilha, long aba) {

    public static final String HOST = "docs.google.com";
    private static final Pattern CAMINHO = Pattern.compile("^/spreadsheets/d/([A-Za-z0-9_-]{20,})(/.*)?$");
    private static final Pattern GID = Pattern.compile("(?:^|[&#?])gid=(\\d{1,18})(?:$|[&#])");
    private static final int MAXIMO = 2_000;

    public LinkDoGoogleSheets {
        Objects.requireNonNull(planilha, "planilha");
    }

    /** @throws FalhaDoCatalogo {@code LINK_INVALIDO} */
    public static LinkDoGoogleSheets ler(String texto) {
        if (texto == null || texto.isBlank() || texto.length() > MAXIMO) {
            throw invalido();
        }
        URI uri = uri(texto.strip());
        boolean origemAceita = "https".equalsIgnoreCase(uri.getScheme())
                && HOST.equals(uri.getHost() == null ? null : uri.getHost().toLowerCase(Locale.ROOT))
                && uri.getRawUserInfo() == null
                && (uri.getPort() == -1 || uri.getPort() == 443);
        Matcher caminho = CAMINHO.matcher(uri.getRawPath() == null ? "" : uri.getRawPath());
        if (!origemAceita || !caminho.matches()) {
            throw invalido();
        }
        return new LinkDoGoogleSheets(caminho.group(1), gid(uri));
    }

    /** {@code https://docs.google.com/spreadsheets/d/<id>/export?format=csv&gid=<gid>}. */
    public URI exportacaoCsv() {
        return URI.create("https://" + HOST + "/spreadsheets/d/" + planilha + "/export?format=csv&gid=" + aba);
    }

    private static long gid(URI uri) {
        for (String parte : new String[] {uri.getRawFragment(), uri.getRawQuery()}) {
            if (parte != null) {
                Matcher gid = GID.matcher(parte);
                if (gid.find()) {
                    return Long.parseLong(gid.group(1));
                }
            }
        }
        return 0;
    }

    private static URI uri(String texto) {
        try {
            return new URI(texto);
        } catch (URISyntaxException e) {
            throw invalido();
        }
    }

    private static FalhaDoCatalogo invalido() {
        return new FalhaDoCatalogo(Motivo.LINK_INVALIDO);
    }
}
