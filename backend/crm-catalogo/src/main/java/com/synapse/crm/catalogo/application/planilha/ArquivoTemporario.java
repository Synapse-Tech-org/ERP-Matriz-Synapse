package com.synapse.crm.catalogo.application.planilha;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;

import com.synapse.crm.catalogo.application.FalhaDoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo.Motivo;

/**
 * Arquivo local de vida curta para ler ou escrever planilha em streaming (o POI le {@code .xlsx} de arquivo
 * sem carregar tudo na memoria). Sempre em try-with-resources: fechar apaga.
 */
public final class ArquivoTemporario implements AutoCloseable {

    private static final int BLOCO = 64 * 1024;

    private final Path caminho;

    private ArquivoTemporario(Path caminho) {
        this.caminho = caminho;
    }

    public static ArquivoTemporario criar() {
        try {
            return new ArquivoTemporario(Files.createTempFile("catalogo-", ".tmp"));
        } catch (IOException e) {
            throw new UncheckedIOException("nao foi possivel criar arquivo temporario", e);
        }
    }

    /**
     * Copia o fluxo para um arquivo novo, recusando o que passar de {@code maximo} bytes sem ler alem disso.
     *
     * @throws FalhaDoCatalogo {@code ARQUIVO_GRANDE_DEMAIS}
     */
    public static ArquivoTemporario copiar(InputStream origem, long maximo) {
        ArquivoTemporario arquivo = criar();
        try (InputStream entrada = origem; OutputStream saida = Files.newOutputStream(arquivo.caminho)) {
            byte[] bloco = new byte[BLOCO];
            long total = 0;
            for (int lidos = entrada.read(bloco); lidos >= 0; lidos = entrada.read(bloco)) {
                total += lidos;
                if (total > maximo) {
                    throw new FalhaDoCatalogo(Motivo.ARQUIVO_GRANDE_DEMAIS);
                }
                saida.write(bloco, 0, lidos);
            }
            return arquivo;
        } catch (IOException e) {
            arquivo.close();
            throw new UncheckedIOException("falha ao copiar para arquivo temporario", e);
        } catch (RuntimeException e) {
            arquivo.close();
            throw e;
        }
    }

    public Path caminho() {
        return caminho;
    }

    public long tamanho() {
        try {
            return Files.size(caminho);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    public InputStream abrir() {
        try {
            return Files.newInputStream(caminho);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    public OutputStream escrever() {
        try {
            return Files.newOutputStream(caminho);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    @Override
    public void close() {
        try {
            Files.deleteIfExists(caminho);
        } catch (IOException e) {
            caminho.toFile().deleteOnExit();
        }
    }
}
