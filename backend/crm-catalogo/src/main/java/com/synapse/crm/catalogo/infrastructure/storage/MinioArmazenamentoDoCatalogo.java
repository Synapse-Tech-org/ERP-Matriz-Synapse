package com.synapse.crm.catalogo.infrastructure.storage;

import java.io.InputStream;
import java.net.URI;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

import io.github.resilience4j.circuitbreaker.CircuitBreaker;
import io.github.resilience4j.circuitbreaker.CircuitBreakerRegistry;
import io.minio.BucketExistsArgs;
import io.minio.GetObjectArgs;
import io.minio.GetPresignedObjectUrlArgs;
import io.minio.MakeBucketArgs;
import io.minio.MinioClient;
import io.minio.PostPolicy;
import io.minio.PutObjectArgs;
import io.minio.RemoveObjectArgs;
import io.minio.StatObjectArgs;
import io.minio.errors.ErrorResponseException;
import io.minio.http.Method;
import okhttp3.OkHttpClient;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import com.synapse.crm.catalogo.application.ArmazenamentoDoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo.Motivo;
import com.synapse.crm.catalogo.application.PoliticaDeEnvio;

/**
 * Adaptador de producao de {@link ArmazenamentoDoCatalogo}: bucket privado {@code ${MIDIA_S3_BUCKET}-catalogo} no
 * MinIO/S3 da instancia.
 *
 * <p>Dois clientes, como o storage de midia: {@code io} fala com {@code endpoint} (o que o backend alcanca);
 * {@code assinador} so assina, com o host de {@code url-publica} (o que o navegador alcanca). Os dois com regiao
 * explicita: assinar nunca faz ida a rede para descobrir a regiao.
 *
 * <p>Toda ida ao storage passa pelo circuit breaker {@value #CIRCUITO}; erro, timeout ou circuito aberto viram
 * {@code STORAGE_INDISPONIVEL} (503) sem a excecao do SDK, que pode carregar URL assinada. Objeto inexistente nao
 * conta como falha do storage. Assinar URL de leitura e local (sem rede) e fica fora do circuito: uma lista de
 * produtos nao deixa de abrir porque o storage caiu.
 *
 * <p>O bucket e criado no primeiro uso, nao no boot: storage fora nao pode impedir a aplicacao de subir.
 */
@Component
class MinioArmazenamentoDoCatalogo implements ArmazenamentoDoCatalogo {

    static final String CIRCUITO = "catalogo-storage";
    private static final Set<String> INEXISTENTE = Set.of("NoSuchKey", "NoSuchBucket", "NoSuchObject");
    private static final Logger log = LoggerFactory.getLogger(MinioArmazenamentoDoCatalogo.class);

    private final MinioClient io;
    private final MinioClient assinador;
    private final ArmazenamentoDoCatalogoProperties propriedades;
    private final CircuitBreaker circuito;
    private final AtomicBoolean bucketGarantido = new AtomicBoolean();

    MinioArmazenamentoDoCatalogo(ArmazenamentoDoCatalogoProperties propriedades, CircuitBreakerRegistry circuitos) {
        this.propriedades = propriedades;
        this.circuito = circuitos.circuitBreaker(CIRCUITO);
        OkHttpClient http = new OkHttpClient.Builder()
                .connectTimeout(propriedades.timeoutConexao())
                .readTimeout(propriedades.timeoutLeitura())
                .writeTimeout(propriedades.timeoutLeitura())
                .build();
        this.io = cliente(propriedades.endpoint(), http);
        this.assinador = propriedades.urlPublica().equals(propriedades.endpoint())
                ? io
                : cliente(propriedades.urlPublica(), http);
    }

    private MinioClient cliente(String endpoint, OkHttpClient http) {
        return MinioClient.builder()
                .endpoint(endpoint)
                .region(propriedades.regiao())
                .credentials(propriedades.accessKey(), propriedades.secretKey())
                .httpClient(http)
                .build();
    }

    @Override
    public void salvar(InputStream conteudo, long tamanho, String chave, String contentType) {
        noStorage(() -> {
            garantirBucket();
            io.putObject(PutObjectArgs.builder().bucket(propriedades.bucket()).object(chave)
                    .stream(conteudo, tamanho, -1).contentType(contentType).build());
            return null;
        });
    }

    @Override
    public InputStream abrir(String chave) {
        Optional<InputStream> aberto = noStorage(() -> seExistir(() ->
                io.getObject(GetObjectArgs.builder().bucket(propriedades.bucket()).object(chave).build())));
        return aberto.orElseThrow(() -> new FalhaDoCatalogo(Motivo.NAO_ENCONTRADO));
    }

    @Override
    public Optional<Long> tamanho(String chave) {
        return noStorage(() -> seExistir(() ->
                io.statObject(StatObjectArgs.builder().bucket(propriedades.bucket()).object(chave).build()).size()));
    }

    @Override
    public void remover(String chave) {
        noStorage(() -> seExistir(() -> {
            io.removeObject(RemoveObjectArgs.builder().bucket(propriedades.bucket()).object(chave).build());
            return Boolean.TRUE;
        }));
    }

    @Override
    public URI urlDeLeitura(String chave, Duration validade, Optional<String> nomeParaDownload) {
        try {
            var argumentos = GetPresignedObjectUrlArgs.builder()
                    .method(Method.GET)
                    .bucket(propriedades.bucket())
                    .object(chave)
                    .expiry(Math.toIntExact(validade.toSeconds()), TimeUnit.SECONDS);
            nomeParaDownload.ifPresent(nome ->
                    argumentos.extraQueryParams(Map.of("response-content-disposition", anexo(nome))));
            return URI.create(assinador.getPresignedObjectUrl(argumentos.build()));
        } catch (Exception erro) {
            throw indisponivel(erro);
        }
    }

    @Override
    public PoliticaDeEnvio politicaDeEnvio(String chave, String contentType, long tamanhoMaximo, Duration validade) {
        noStorage(() -> {
            garantirBucket();
            return null;
        });
        Instant expiraEm = Instant.now().plus(validade);
        try {
            PostPolicy politica = new PostPolicy(propriedades.bucket(), expiraEm.atZone(ZoneOffset.UTC));
            politica.addEqualsCondition("key", chave);
            politica.addEqualsCondition("Content-Type", contentType);
            politica.addContentLengthRangeCondition(1, tamanhoMaximo);
            Map<String, String> campos = new LinkedHashMap<>();
            campos.put("key", chave);
            campos.put("Content-Type", contentType);
            campos.putAll(assinador.getPresignedPostFormData(politica));
            return new PoliticaDeEnvio(urlDoBucket(), campos, expiraEm);
        } catch (Exception erro) {
            throw indisponivel(erro);
        }
    }

    private URI urlDoBucket() {
        String base = propriedades.urlPublica().replaceAll("/+$", "");
        return URI.create(base + "/" + propriedades.bucket());
    }

    /** Idempotente e repetido ate dar certo: uma falha no primeiro uso nao trava o bucket para sempre. */
    private void garantirBucket() throws Exception {
        if (bucketGarantido.get()) {
            return;
        }
        String bucket = propriedades.bucket();
        if (!io.bucketExists(BucketExistsArgs.builder().bucket(bucket).build())) {
            try {
                io.makeBucket(MakeBucketArgs.builder().bucket(bucket).build());
            } catch (ErrorResponseException corrida) {
                if (!"BucketAlreadyOwnedByYou".equals(corrida.errorResponse().code())) {
                    throw corrida;
                }
            }
        }
        bucketGarantido.set(true);
    }

    @FunctionalInterface
    private interface Operacao<T> {
        T executar() throws Exception;
    }

    private <T> T noStorage(Operacao<T> operacao) {
        try {
            return circuito.executeCallable(operacao::executar);
        } catch (Exception erro) {
            throw indisponivel(erro);
        }
    }

    /** Objeto (ou bucket) inexistente → vazio, dentro do circuito como chamada bem-sucedida. */
    private static <T> Optional<T> seExistir(Operacao<T> operacao) throws Exception {
        try {
            return Optional.of(operacao.executar());
        } catch (ErrorResponseException erro) {
            if (INEXISTENTE.contains(erro.errorResponse().code())) {
                return Optional.empty();
            }
            throw erro;
        }
    }

    private static FalhaDoCatalogo indisponivel(Exception erro) {
        log.warn("storage do catalogo falhou: tipoErro={}", erro.getClass().getSimpleName());
        return new FalhaDoCatalogo(Motivo.STORAGE_INDISPONIVEL);
    }

    /** {@code attachment} com nome ASCII seguro e a forma RFC 5987 para acentos. */
    static String anexo(String nome) {
        String seguro = nome.replaceAll("[^A-Za-z0-9._ -]", "_");
        String codificado = URLEncoder.encode(nome, StandardCharsets.UTF_8).replace("+", "%20");
        return "attachment; filename=\"" + seguro + "\"; filename*=UTF-8''" + codificado;
    }
}
