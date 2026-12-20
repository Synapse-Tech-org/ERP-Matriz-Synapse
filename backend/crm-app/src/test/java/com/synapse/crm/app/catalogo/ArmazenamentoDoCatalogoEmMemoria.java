package com.synapse.crm.app.catalogo;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.net.URI;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;

import com.synapse.crm.catalogo.application.ArmazenamentoDoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo.Motivo;
import com.synapse.crm.catalogo.application.PoliticaDeEnvio;

/**
 * Storage do catalogo em memoria para os ITs das frentes A, B e C. Cumpre o contrato da porta (falhas como
 * {@link FalhaDoCatalogo}, remocao idempotente, tamanho conferido) e expoe o que um teste precisa ver ou
 * provocar: {@link #conteudo}, {@link #chaves}, {@link #guardar} (simula o POST direto do navegador) e
 * {@link #indisponivel} (storage fora do ar → {@code STORAGE_INDISPONIVEL}).
 *
 * <p>Registro num IT: {@code @Import(ArmazenamentoDoCatalogoEmMemoria.Config.class)} e injetar este tipo.
 * O {@code @Primary} vence o adaptador MinIO quando ele existir. Lembre de {@link #limpar()} no
 * {@code @BeforeEach}: o bean vive no contexto cacheado e e compartilhado entre suites.
 */
public class ArmazenamentoDoCatalogoEmMemoria implements ArmazenamentoDoCatalogo {

    public static final String HOST = "memoria.catalogo.test";

    private final Map<String, Objeto> objetos = new ConcurrentHashMap<>();
    private final Clock relogio;
    private volatile boolean fora;

    public ArmazenamentoDoCatalogoEmMemoria() {
        this(Clock.systemUTC());
    }

    public ArmazenamentoDoCatalogoEmMemoria(Clock relogio) {
        this.relogio = relogio;
    }

    @TestConfiguration(proxyBeanMethods = false)
    public static class Config {

        @Bean
        @Primary
        ArmazenamentoDoCatalogoEmMemoria armazenamentoDoCatalogoEmMemoria() {
            return new ArmazenamentoDoCatalogoEmMemoria();
        }
    }

    public record Objeto(byte[] bytes, String contentType) {}

    @Override
    public void salvar(InputStream conteudo, long tamanho, String chave, String contentType) {
        disponivel();
        byte[] bytes = ler(conteudo);
        if (bytes.length != tamanho) {
            throw new IllegalArgumentException("fluxo com " + bytes.length + " bytes, declarado " + tamanho);
        }
        guardar(chave, bytes, contentType);
    }

    @Override
    public InputStream abrir(String chave) {
        disponivel();
        Objeto objeto = objetos.get(chave);
        if (objeto == null) {
            throw new FalhaDoCatalogo(Motivo.NAO_ENCONTRADO);
        }
        return new ByteArrayInputStream(objeto.bytes());
    }

    @Override
    public Optional<Long> tamanho(String chave) {
        disponivel();
        return Optional.ofNullable(objetos.get(chave)).map(o -> (long) o.bytes().length);
    }

    @Override
    public void remover(String chave) {
        disponivel();
        objetos.remove(chave);
    }

    @Override
    public URI urlDeLeitura(String chave, Duration validade, Optional<String> nomeParaDownload) {
        disponivel();
        String download = nomeParaDownload.map(n -> "&download=" + codificar(n)).orElse("");
        return URI.create("https://" + HOST + "/" + chave + "?expira=" + expiracao(validade).getEpochSecond()
                + download);
    }

    @Override
    public PoliticaDeEnvio politicaDeEnvio(String chave, String contentType, long tamanhoMaximo, Duration validade) {
        disponivel();
        return new PoliticaDeEnvio(URI.create("https://" + HOST + "/"), Map.of(
                "key", chave,
                "Content-Type", contentType,
                "x-tamanho-maximo", Long.toString(tamanhoMaximo),
                "policy", "memoria"), expiracao(validade));
    }

    // ---- apoio de teste ---------------------------------------------------------------------

    /** Grava direto, como o navegador faria pelo POST pre-assinado. */
    public void guardar(String chave, byte[] bytes, String contentType) {
        objetos.put(chave, new Objeto(bytes.clone(), contentType));
    }

    public Optional<Objeto> conteudo(String chave) {
        return Optional.ofNullable(objetos.get(chave));
    }

    public Set<String> chaves() {
        return Set.copyOf(objetos.keySet());
    }

    /** {@code true}: toda operacao da porta lanca {@code STORAGE_INDISPONIVEL} ate voltar a {@code false}. */
    public void indisponivel(boolean fora) {
        this.fora = fora;
    }

    public void limpar() {
        objetos.clear();
        fora = false;
    }

    private void disponivel() {
        if (fora) {
            throw new FalhaDoCatalogo(Motivo.STORAGE_INDISPONIVEL);
        }
    }

    private Instant expiracao(Duration validade) {
        return relogio.instant().plus(validade);
    }

    private static byte[] ler(InputStream conteudo) {
        try (conteudo) {
            return conteudo.readAllBytes();
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    private static String codificar(String texto) {
        return URLEncoder.encode(texto, StandardCharsets.UTF_8);
    }
}
