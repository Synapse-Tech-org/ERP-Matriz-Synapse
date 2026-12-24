package com.synapse.crm.catalogo.application;

import java.time.Duration;
import java.util.List;
import java.util.Objects;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.util.unit.DataSize;

/**
 * Limites do catalogo ({@code synapse.catalogo.*} no {@code application.yml}; desenho, secao 8). Nenhum valor
 * tem padrao em codigo: faltou no YAML, o boot falha aqui — limite inventado em Java e limite que ninguem acha.
 *
 * <p>Frente nova acrescenta seu bloco no fim, sem reordenar.
 */
@ConfigurationProperties("synapse.catalogo")
public record LimitesDoCatalogo(
        int colunasAtivas,
        Faixa lista,
        Faixa buscaIa,
        Faixa sincronizacao,
        int acaoEmMassaSincrona,
        Importacao importacao,
        Foto foto,
        UrlDeLeitura urlDeLeitura,
        Duration politicaDeEnvio) {

    public LimitesDoCatalogo {
        positivo("colunas-ativas", colunasAtivas);
        positivo("acao-em-massa-sincrona", acaoEmMassaSincrona);
        exigir("lista", lista);
        exigir("busca-ia", buscaIa);
        exigir("sincronizacao", sincronizacao);
        exigir("importacao", importacao);
        exigir("foto", foto);
        exigir("url-de-leitura", urlDeLeitura);
        exigir("politica-de-envio", politicaDeEnvio);
    }

    /** Tamanho de pagina: {@code padrao} quando nao pedido, nunca acima de {@code maximo}. */
    public record Faixa(int padrao, int maximo) {

        public Faixa {
            positivo("padrao", padrao);
            if (maximo < padrao) {
                throw new IllegalStateException("synapse.catalogo: maximo menor que o padrao");
            }
        }

        public boolean aceita(int pedido) {
            return pedido >= 1 && pedido <= maximo;
        }
    }

    public record Importacao(DataSize tamanhoMaximo, int linhas, int colunas, DataSize descompactado, int lote) {

        public Importacao {
            exigir("importacao.tamanho-maximo", tamanhoMaximo);
            exigir("importacao.descompactado", descompactado);
            positivo("importacao.linhas", linhas);
            positivo("importacao.colunas", colunas);
            positivo("importacao.lote", lote);
        }
    }

    /** @param pixels area maxima decodificada (largura x altura) */
    public record Foto(DataSize tamanhoMaximo, List<String> tipos, long pixels, int lado) {

        public Foto {
            exigir("foto.tamanho-maximo", tamanhoMaximo);
            tipos = List.copyOf(exigir("foto.tipos", tipos));
            positivo("foto.pixels", pixels);
            positivo("foto.lado", lado);
        }
    }

    /** Validade das URLs assinadas de leitura, por quem as recebe. */
    public record UrlDeLeitura(Duration tela, Duration ia, Duration download) {

        public UrlDeLeitura {
            exigir("url-de-leitura.tela", tela);
            exigir("url-de-leitura.ia", ia);
            exigir("url-de-leitura.download", download);
        }
    }

    private static <T> T exigir(String nome, T valor) {
        return Objects.requireNonNull(valor, () -> "synapse.catalogo." + nome + " ausente no application.yml");
    }

    private static void positivo(String nome, long valor) {
        if (valor <= 0) {
            throw new IllegalStateException("synapse.catalogo." + nome + " precisa ser maior que zero");
        }
    }
}
