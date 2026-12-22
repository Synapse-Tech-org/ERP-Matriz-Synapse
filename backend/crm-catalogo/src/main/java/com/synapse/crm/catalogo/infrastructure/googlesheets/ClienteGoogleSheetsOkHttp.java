package com.synapse.crm.catalogo.infrastructure.googlesheets;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.Proxy;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.function.UnaryOperator;
import java.util.regex.Pattern;

import io.github.resilience4j.circuitbreaker.CallNotPermittedException;
import io.github.resilience4j.circuitbreaker.CircuitBreaker;
import io.github.resilience4j.circuitbreaker.CircuitBreakerRegistry;
import okhttp3.CookieJar;
import okhttp3.Dns;
import okhttp3.HttpUrl;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;
import okhttp3.ResponseBody;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import com.synapse.crm.catalogo.application.FalhaDoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo.Motivo;
import com.synapse.crm.catalogo.application.importacao.BaixadorDoGoogleSheets;
import com.synapse.crm.catalogo.application.importacao.LinkDoGoogleSheets;
import com.synapse.crm.catalogo.application.planilha.ParametrosDasPlanilhas;

/**
 * Download do CSV de uma planilha publica (desenho, secao 5.4). Protecao contra SSRF:
 * <ul>
 *   <li>a primeira URL e sempre o export montado por {@link LinkDoGoogleSheets}, nunca o texto colado;</li>
 *   <li>DNS so publico ({@link DnsPublico}), {@code Proxy.NO_PROXY}, sem cookie;</li>
 *   <li>sem redirecionamento automatico: cada salto e conferido a mao e so vai para {@code https} porta 443 em
 *       {@code docs.google.com} ou {@code doc-*.googleusercontent.com} (o host do export), no maximo {@code saltos} vezes;</li>
 *   <li>tempo de conexao, de leitura e da chamada inteira; corpo cortado em {@code maximo} bytes.</li>
 * </ul>
 * Redirecionamento para {@code accounts.google.com}, 401/403 ou pagina HTML = planilha nao publica. Rede, 5xx e
 * 429 contam no circuit breaker {@value #CIRCUITO}; erro do usuario (link, permissao, tamanho) nao conta.
 * Nenhum log leva a URL.
 */
@Component
class ClienteGoogleSheetsOkHttp implements BaixadorDoGoogleSheets {

    static final String CIRCUITO = "catalogo-google-sheets";
    private static final Logger LOG = LoggerFactory.getLogger(ClienteGoogleSheetsOkHttp.class);
    private static final String CONTAS = "accounts.google.com";
    /** Host para onde o export responde 307: {@code doc-<letras-digitos-hifen>.googleusercontent.com}, um rotulo so. */
    private static final Pattern CONTEUDO_DO_GOOGLE = Pattern.compile("doc-[a-z0-9-]+\\.googleusercontent\\.com");
    private static final int BLOCO = 64 * 1024;

    private final OkHttpClient http;
    private final CircuitBreaker circuito;
    private final UnaryOperator<HttpUrl> destino;
    private final int saltos;
    private final long chamadaNanos;

    @Autowired
    ClienteGoogleSheetsOkHttp(ParametrosDasPlanilhas parametros, CircuitBreakerRegistry circuitos) {
        this(parametros, circuitos, new DnsPublico(Dns.SYSTEM), UnaryOperator.identity());
    }

    /**
     * So para teste: {@code dns} e {@code destino} deixam o MockWebServer local responder no lugar do Google. A
     * politica de hosts continua conferida na URL logica, antes da troca.
     */
    ClienteGoogleSheetsOkHttp(ParametrosDasPlanilhas parametros, CircuitBreakerRegistry circuitos, Dns dns,
            UnaryOperator<HttpUrl> destino) {
        ParametrosDasPlanilhas.GoogleSheets limites = parametros.googleSheets();
        this.http = new OkHttpClient.Builder()
                .proxy(Proxy.NO_PROXY)
                .dns(dns)
                .cookieJar(CookieJar.NO_COOKIES)
                .followRedirects(false)
                .followSslRedirects(false)
                .retryOnConnectionFailure(false)
                .connectTimeout(limites.conexao())
                .readTimeout(limites.leitura())
                .callTimeout(limites.chamada())
                .build();
        this.circuito = circuitos.circuitBreaker(CIRCUITO);
        this.destino = destino;
        this.saltos = limites.saltos();
        this.chamadaNanos = limites.chamada().toNanos();
    }

    @Override
    public void baixar(LinkDoGoogleSheets link, Path arquivo, long maximo) {
        Optional<FalhaDoCatalogo> recusa;
        try {
            recusa = circuito.executeSupplier(() -> seguir(HttpUrl.get(link.exportacaoCsv()), arquivo, maximo));
        } catch (CallNotPermittedException aberto) {
            throw indisponivel();
        } catch (Indisponivel e) {
            LOG.warn("Google Sheets indisponivel: {}", e.getMessage());
            throw indisponivel();
        }
        if (recusa.isPresent()) {
            throw recusa.get();
        }
    }

    /** Recusa do usuario volta como valor (nao conta no circuito); falha do Google sai como {@link Indisponivel}. */
    private Optional<FalhaDoCatalogo> seguir(HttpUrl inicio, Path arquivo, long maximo) {
        long limite = System.nanoTime() + chamadaNanos;
        HttpUrl atual = inicio;
        try {
            for (int salto = 0; salto <= saltos; salto++) {
                if (System.nanoTime() > limite) {
                    throw new Indisponivel("tempo da chamada esgotado");
                }
                Passo passo = pedir(atual, arquivo, maximo);
                if (passo.recusa().isPresent() || passo.proximo() == null) {
                    return passo.recusa();
                }
                atual = passo.proximo();
            }
            return Optional.of(linkInvalido());
        } catch (FalhaDoCatalogo recusa) {
            return Optional.of(recusa);
        }
    }

    private record Passo(Optional<FalhaDoCatalogo> recusa, HttpUrl proximo) {

        static Passo fim() {
            return new Passo(Optional.empty(), null);
        }

        static Passo recusa(FalhaDoCatalogo falha) {
            return new Passo(Optional.of(falha), null);
        }
    }

    private Passo pedir(HttpUrl url, Path arquivo, long maximo) {
        exigirPermitido(url);
        Request pedido = new Request.Builder().url(destino.apply(url)).get()
                .header("Accept", "text/csv, text/plain;q=0.5")
                .build();
        try (Response resposta = http.newCall(pedido).execute()) {
            int status = resposta.code();
            if (resposta.isRedirect()) {
                return redirecionar(url, resposta.header("Location"));
            }
            if (status == 401 || status == 403) {
                return Passo.recusa(naoPublica());
            }
            if (status == 429 || status >= 500) {
                throw new Indisponivel("HTTP " + status);
            }
            if (status != 200) {
                return Passo.recusa(linkInvalido());
            }
            return gravar(resposta, arquivo, maximo);
        } catch (IOException e) {
            throw new Indisponivel(e.getClass().getSimpleName());
        }
    }

    private Passo redirecionar(HttpUrl atual, String location) {
        HttpUrl proximo = location == null ? null : atual.resolve(location);
        if (proximo == null) {
            return Passo.recusa(linkInvalido());
        }
        if (CONTAS.equals(proximo.host().toLowerCase(Locale.ROOT))) {
            return Passo.recusa(naoPublica());
        }
        if (!permitido(proximo)) {
            return Passo.recusa(linkInvalido());
        }
        return new Passo(Optional.empty(), proximo);
    }

    private Passo gravar(Response resposta, Path arquivo, long maximo) throws IOException {
        ResponseBody corpo = resposta.body();
        String tipo = resposta.header("Content-Type", "").toLowerCase(Locale.ROOT);
        if (corpo == null || tipo.startsWith("text/html")) {
            return Passo.recusa(naoPublica());
        }
        if (corpo.contentLength() > maximo) {
            return Passo.recusa(new FalhaDoCatalogo(Motivo.ARQUIVO_GRANDE_DEMAIS));
        }
        long gravados = 0;
        try (InputStream in = corpo.byteStream(); OutputStream out = Files.newOutputStream(arquivo)) {
            byte[] bloco = new byte[BLOCO];
            for (int n = in.read(bloco); n >= 0; n = in.read(bloco)) {
                gravados += n;
                if (gravados > maximo) {
                    return Passo.recusa(new FalhaDoCatalogo(Motivo.ARQUIVO_GRANDE_DEMAIS));
                }
                out.write(bloco, 0, n);
            }
        }
        return Passo.fim();
    }

    private static void exigirPermitido(HttpUrl url) {
        if (!permitido(url)) {
            throw linkInvalido();
        }
    }

    /** https, porta 443, {@code docs.google.com} ou {@code doc-*.googleusercontent.com}. */
    static boolean permitido(HttpUrl url) {
        String host = url.host().toLowerCase(Locale.ROOT);
        boolean hostAceito = LinkDoGoogleSheets.HOST.equals(host)
                || CONTEUDO_DO_GOOGLE.matcher(host).matches();
        return url.isHttps() && url.port() == 443 && url.username().isEmpty() && url.password().isEmpty()
                && hostAceito;
    }

    private static FalhaDoCatalogo naoPublica() {
        return new FalhaDoCatalogo(Motivo.PLANILHA_NAO_PUBLICA, "A planilha não está pública. No Google Sheets, use"
                + " Compartilhar → Qualquer pessoa com o link → Leitor, e tente de novo.", Map.of());
    }

    private static FalhaDoCatalogo linkInvalido() {
        return new FalhaDoCatalogo(Motivo.LINK_INVALIDO,
                "Não foi possível abrir esta planilha pelo link. Confira o link e a aba.", Map.of());
    }

    private static FalhaDoCatalogo indisponivel() {
        return new FalhaDoCatalogo(Motivo.GOOGLE_INDISPONIVEL);
    }

    /** Falha do lado do Google ou da rede: a unica que o circuit breaker conta. */
    static final class Indisponivel extends RuntimeException {

        private static final long serialVersionUID = 1L;

        Indisponivel(String motivo) {
            super(motivo, null, false, false);
        }
    }
}
