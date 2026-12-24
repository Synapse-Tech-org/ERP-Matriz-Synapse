package com.synapse.crm.atendimento.infrastructure.automacao;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.net.HttpURLConnection;
import java.net.URI;
import java.security.GeneralSecurityException;
import java.security.KeyStore;
import java.security.cert.CertificateFactory;
import java.security.cert.X509Certificate;
import java.util.Base64;

import javax.net.ssl.HttpsURLConnection;
import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLSocketFactory;
import javax.net.ssl.TrustManagerFactory;

import org.springframework.http.client.SimpleClientHttpRequestFactory;

final class FabricaHttpDoRepasse extends SimpleClientHttpRequestFactory {

    private final SSLSocketFactory tls;

    FabricaHttpDoRepasse(RepasseWebhookAutomacaoProperties propriedades) {
        setConnectTimeout(propriedades.timeout());
        setReadTimeout(propriedades.timeout());
        tls = propriedades.caPemBase64().isBlank() ? null : carregarCa(propriedades);
    }

    @Override
    protected void prepareConnection(HttpURLConnection conexao, String metodoHttp) throws IOException {
        super.prepareConnection(conexao, metodoHttp);
        if (tls != null) {
            ((HttpsURLConnection) conexao).setSSLSocketFactory(tls);
        }
    }

    private static SSLSocketFactory carregarCa(RepasseWebhookAutomacaoProperties propriedades) {
        URI destino = URI.create(propriedades.url());
        if (!"https".equals(destino.getScheme()) || destino.getHost() == null || destino.getUserInfo() != null) {
            throw new IllegalArgumentException("REPASSE_CA_PRIVADA_EXIGE_HTTPS");
        }
        try {
            byte[] pem = Base64.getDecoder().decode(propriedades.caPemBase64());
            var certificados = CertificateFactory.getInstance("X.509")
                    .generateCertificates(new ByteArrayInputStream(pem));
            if (certificados.size() != 1 || !(certificados.iterator().next() instanceof X509Certificate ca)
                    || ca.getBasicConstraints() < 0) {
                throw new IllegalArgumentException("Informe um único certificado de CA.");
            }
            ca.checkValidity();
            KeyStore confiaveis = KeyStore.getInstance(KeyStore.getDefaultType());
            confiaveis.load(null, null);
            confiaveis.setCertificateEntry("ca-repasse", ca);
            TrustManagerFactory gerenciador = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm());
            gerenciador.init(confiaveis);
            SSLContext contexto = SSLContext.getInstance("TLS");
            contexto.init(null, gerenciador.getTrustManagers(), null);
            return contexto.getSocketFactory();
        } catch (GeneralSecurityException | IOException | IllegalArgumentException erro) {
            throw new IllegalArgumentException("REPASSE_CA_PRIVADA_INVALIDA", erro);
        }
    }
}
