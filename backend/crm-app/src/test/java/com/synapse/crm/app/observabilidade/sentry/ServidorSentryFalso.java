package com.synapse.crm.app.observabilidade.sentry;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.stream.Stream;
import java.util.zip.GZIPInputStream;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;

/** Recebe o que sairia para o Sentry e guarda descompactado: cabecalhos HTTP e corpo. Nada sai da maquina. */
final class ServidorSentryFalso implements AutoCloseable {

    private static final ObjectMapper JSON = new ObjectMapper();

    private final HttpServer servidor;
    private final ExecutorService atendentes = Executors.newVirtualThreadPerTaskExecutor();
    private final List<String> cabecalhos = new CopyOnWriteArrayList<>();
    private final List<String> envelopes = new CopyOnWriteArrayList<>();
    private final CountDownLatch fechado = new CountDownLatch(1);

    private ServidorSentryFalso(boolean responde) {
        try {
            servidor = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        } catch (IOException erro) {
            throw new UncheckedIOException(erro);
        }
        servidor.setExecutor(atendentes);
        servidor.createContext("/", troca -> {
            cabecalhos.add(troca.getRequestURI() + " " + troca.getRequestHeaders().entrySet());
            envelopes.add(descompactar(troca.getRequestBody().readAllBytes()));
            if (!responde) {
                esperarOFechamento();
            }
            troca.sendResponseHeaders(200, -1);
            troca.close();
        });
        servidor.start();
    }

    static ServidorSentryFalso queResponde() {
        return new ServidorSentryFalso(true);
    }

    static ServidorSentryFalso queNuncaResponde() {
        return new ServidorSentryFalso(false);
    }

    /** DSN de mentira, montado para o servidor local. */
    String dsn() {
        return "http://chave-falsa@127.0.0.1:" + servidor.getAddress().getPort() + "/1";
    }

    int conexoes() {
        return cabecalhos.size();
    }

    /** Tudo o que saiu, cabecalho HTTP e envelope, num texto so. */
    String tudoQueSaiu() {
        return String.join("\n", cabecalhos) + "\n" + String.join("\n", envelopes);
    }

    List<JsonNode> eventos() {
        return envelopes.stream().flatMap(ServidorSentryFalso::eventosDo).toList();
    }

    /** Envelope: uma linha de cabecalho e, por item, uma linha de cabecalho e uma de conteudo. */
    private static Stream<JsonNode> eventosDo(String envelope) {
        String[] linhas = envelope.split("\n");
        return Stream.iterate(1, linha -> linha + 1 < linhas.length, linha -> linha + 2)
                .filter(linha -> "event".equals(ler(linhas[linha]).path("type").asText()))
                .map(linha -> ler(linhas[linha + 1]));
    }

    private static JsonNode ler(String texto) {
        try {
            return JSON.readTree(texto);
        } catch (IOException erro) {
            throw new UncheckedIOException(erro);
        }
    }

    private static String descompactar(byte[] corpo) throws IOException {
        try (GZIPInputStream entrada = new GZIPInputStream(new ByteArrayInputStream(corpo))) {
            return new String(entrada.readAllBytes(), StandardCharsets.UTF_8);
        }
    }

    private void esperarOFechamento() {
        try {
            fechado.await();
        } catch (InterruptedException interrompido) {
            Thread.currentThread().interrupt();
        }
    }

    @Override
    public void close() {
        fechado.countDown();
        servidor.stop(0);
        atendentes.close();
    }
}
