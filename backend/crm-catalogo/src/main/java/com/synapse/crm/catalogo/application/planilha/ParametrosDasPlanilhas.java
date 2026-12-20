package com.synapse.crm.catalogo.application.planilha;

import java.time.Duration;
import java.util.Objects;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Parametros dos jobs de importacao/exportacao e do cliente do Google Sheets ({@code synapse.catalogo.planilhas}
 * no {@code application.yml}). Sem padrao em codigo, como {@code LimitesDoCatalogo}: faltou no YAML, o boot
 * falha aqui.
 *
 * @param intervaloMs pausa entre rodadas dos jobs (lido tambem pelo {@code @Scheduled})
 * @param lease posse de uma importacao/exportacao por uma replica; renovada a cada lote
 * @param rodadaMaxima tempo de trabalho de uma rodada antes de devolver o thread do agendador
 * @param esperaAposFalha quanto uma rodada que falhou espera para ser retomada (evita repetir um erro a cada 2 s)
 * @param amostra linhas da analise e da previa
 * @param errosNoProgresso recusas mostradas no progresso
 * @param paginaDaExportacao produtos lidos por consulta na exportacao
 * @param validadeDaExportacao por quanto tempo o arquivo exportado fica disponivel
 */
@ConfigurationProperties("synapse.catalogo.planilhas")
public record ParametrosDasPlanilhas(
        long intervaloMs,
        Duration lease,
        Duration rodadaMaxima,
        Duration esperaAposFalha,
        int amostra,
        int errosNoProgresso,
        int paginaDaExportacao,
        Duration validadeDaExportacao,
        GoogleSheets googleSheets) {

    public ParametrosDasPlanilhas {
        positivo("intervalo-ms", intervaloMs);
        exigir("lease", lease);
        exigir("rodada-maxima", rodadaMaxima);
        exigir("espera-apos-falha", esperaAposFalha);
        positivo("amostra", amostra);
        positivo("erros-no-progresso", errosNoProgresso);
        positivo("pagina-da-exportacao", paginaDaExportacao);
        exigir("validade-da-exportacao", validadeDaExportacao);
        exigir("google-sheets", googleSheets);
        if (rodadaMaxima.compareTo(lease) >= 0) {
            throw new IllegalStateException("synapse.catalogo.planilhas: rodada-maxima precisa ser menor que o lease");
        }
    }

    /** Limites da chamada ao Google (desenho, secao 5.4). */
    public record GoogleSheets(Duration conexao, Duration leitura, Duration chamada, int saltos) {

        public GoogleSheets {
            exigir("google-sheets.conexao", conexao);
            exigir("google-sheets.leitura", leitura);
            exigir("google-sheets.chamada", chamada);
            positivo("google-sheets.saltos", saltos);
        }
    }

    private static <T> T exigir(String nome, T valor) {
        return Objects.requireNonNull(valor,
                () -> "synapse.catalogo.planilhas." + nome + " ausente no application.yml");
    }

    private static void positivo(String nome, long valor) {
        if (valor <= 0) {
            throw new IllegalStateException("synapse.catalogo.planilhas." + nome + " precisa ser maior que zero");
        }
    }
}
