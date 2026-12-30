package com.synapse.crm.app.observabilidade.sentry;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

/**
 * O texto-modelo de todo {@code log.error} nosso vai para o Sentry (docs/80). Por isso ele precisa ser constante: dado
 * concatenado no modelo sairia do servidor. O dado vai nos {@code {}}, que nunca sao enviados.
 */
class ModelosDeLogDeErroTest {

    private static final Pattern CHAMADA =
            Pattern.compile("\\b(?:log|logger|LOG|LOGGER)\\s*\\.\\s*(?:error\\s*\\(|atError\\s*\\()");
    private static final Pattern TEXTO = Pattern.compile("\"\"\"[\\s\\S]*?\"\"\"|\"(?:\\\\.|[^\"\\\\])*\"");
    private static final Pattern SO_CONSTANTES =
            Pattern.compile("(?:(?:\\w+\\.)*[A-Z][A-Z0-9_]*|\"\")(?:\\+(?:(?:\\w+\\.)*[A-Z][A-Z0-9_]*|\"\"))*");

    @Test
    void nenhumLogDeErroConcatenaVariavelNoModelo() throws IOException {
        List<String> violacoes = new ArrayList<>();
        int chamadas = 0;
        for (Path arquivo : fontes()) {
            String codigo = Files.readString(arquivo);
            Matcher chamada = CHAMADA.matcher(codigo);
            while (chamada.find()) {
                chamadas++;
                String modelo = primeiroArgumento(codigo, chamada.end());
                if (!modeloConstante(modelo)) {
                    violacoes.add(arquivo.getFileName() + ": " + modelo);
                }
            }
        }

        assertThat(chamadas).as("a busca precisa estar achando os logs de erro").isGreaterThan(50);
        assertThat(violacoes).isEmpty();
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "log.error(\"falha no lead \" + nome);",
            "log.error(\"falha: \" + e.getMessage(), e);",
            "log.error(mensagem, e);",
            "log.error(String.format(\"falha %s\", nome));",
            "log.error(\"falha %s\".formatted(nome));",
            "log.atError().log(\"falha\");"})
    void modeloComDadoEReprovado(String codigo) {
        assertThat(modeloConstante(extrair(codigo))).isFalse();
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "log.error(\"falha no lead {}, etapa ({})\", nome, etapa);",
            "log.error(\"parte um \" + \"parte dois {}\", nome + sobrenome);",
            "log.error(MARCADOR + \" falhou {}\", nome);",
            "log.error(Alarmes.MARCADOR, e);"})
    void modeloConstanteEAceito(String codigo) {
        assertThat(modeloConstante(extrair(codigo))).isTrue();
    }

    private static String extrair(String codigo) {
        Matcher chamada = CHAMADA.matcher(codigo);
        assertThat(chamada.find()).isTrue();
        return primeiroArgumento(codigo, chamada.end());
    }

    private static boolean modeloConstante(String argumento) {
        String semTextos = TEXTO.matcher(argumento).replaceAll("\"\"").replaceAll("\\s+", "");
        return SO_CONSTANTES.matcher(semTextos).matches();
    }

    /** Do parentese aberto ate a virgula ou o fechamento do mesmo nivel, pulando o que esta entre aspas. */
    private static String primeiroArgumento(String codigo, int inicio) {
        Matcher texto = TEXTO.matcher(codigo);
        int profundidade = 0;
        int posicao = inicio;
        while (posicao < codigo.length()) {
            char atual = codigo.charAt(posicao);
            if (atual == '"' && texto.find(posicao)) {
                posicao = texto.end();
                continue;
            }
            if (profundidade == 0 && (atual == ',' || atual == ')')) {
                break;
            }
            profundidade += atual == '(' ? 1 : atual == ')' ? -1 : 0;
            posicao++;
        }
        return codigo.substring(inicio, posicao);
    }

    private static List<Path> fontes() throws IOException {
        Path backend = Path.of("").toAbsolutePath().getParent();
        try (Stream<Path> modulos = Files.list(backend)) {
            List<Path> raizes = modulos.map(modulo -> modulo.resolve("src/main/java")).filter(Files::isDirectory).toList();
            List<Path> arquivos = new ArrayList<>();
            for (Path raiz : raizes) {
                try (Stream<Path> dentro = Files.walk(raiz)) {
                    dentro.filter(caminho -> caminho.toString().endsWith(".java")).forEach(arquivos::add);
                }
            }
            return arquivos;
        }
    }
}
