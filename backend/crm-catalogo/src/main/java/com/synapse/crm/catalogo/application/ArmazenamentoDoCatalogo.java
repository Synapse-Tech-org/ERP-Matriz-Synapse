package com.synapse.crm.catalogo.application;

import java.io.InputStream;
import java.net.URI;
import java.time.Duration;
import java.util.Optional;

/**
 * Porta do storage privado do catalogo (fotos, planilhas enviadas, exportacoes). O adaptador de producao fala
 * com o bucket {@code ${MIDIA_S3_BUCKET}-catalogo}; os testes usam um fake em memoria.
 *
 * <p>Contrato de falha, igual para todo adaptador: storage fora do ar, timeout ou circuito aberto →
 * {@link FalhaDoCatalogo} {@code STORAGE_INDISPONIVEL} (503). Nenhum metodo devolve {@code null} nem deixa
 * escapar excecao do SDK — ela poderia carregar URL assinada ou credencial.
 *
 * <p>A chave e sempre gerada pelo servidor ({@code produtos/<produtoId>/<imagemId>/original},
 * {@code importacoes/<id>/arquivo}...): nunca nome de arquivo do usuario.
 */
public interface ArmazenamentoDoCatalogo {

    /**
     * Grava em streaming, substituindo o objeto se ja existir.
     *
     * @param tamanho bytes que o fluxo vai entregar; o adaptador recusa fluxo de tamanho diferente
     */
    void salvar(InputStream conteudo, long tamanho, String chave, String contentType);

    /**
     * Abre o objeto para leitura em streaming; quem chama fecha o fluxo.
     *
     * @throws FalhaDoCatalogo {@code NAO_ENCONTRADO} se o objeto nao existe
     */
    InputStream abrir(String chave);

    /** Tamanho em bytes, ou vazio se o objeto nao existe. */
    Optional<Long> tamanho(String chave);

    /** Remove o objeto; objeto inexistente nao e erro (a remocao e idempotente). */
    void remover(String chave);

    /**
     * URL GET assinada, com o host publico do storage.
     *
     * @param nomeParaDownload presente → {@code Content-Disposition: attachment} com esse nome
     */
    URI urlDeLeitura(String chave, Duration validade, Optional<String> nomeParaDownload);

    /**
     * Politica de POST direto do navegador: fixa {@code key}, {@code Content-Type} igual a {@code contentType}
     * e {@code content-length-range} de 1 a {@code tamanhoMaximo}.
     */
    PoliticaDeEnvio politicaDeEnvio(String chave, String contentType, long tamanhoMaximo, Duration validade);
}
