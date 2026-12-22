package com.synapse.crm.catalogo.application;

import java.time.Duration;
import java.util.Objects;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Tetos contra abuso e prazos de retencao ({@code synapse.catalogo.protecoes} no {@code application.yml}). Sem
 * padrao em codigo, como os demais blocos do catalogo: faltou no YAML, o boot falha aqui.
 *
 * @param exportacoesEmAndamentoPorUsuario {@code PENDENTE}/{@code PROCESSANDO} de uma mesma pessoa ao mesmo tempo
 * @param fotosAguardandoPorProduto envios de foto pedidos e ainda nao confirmados, por produto
 * @param importacoesAbertasPorUsuario importacoes {@code ENVIADA}/{@code ANALISADA} de uma mesma pessoa
 * @param importacaoAbertaExpiraEm {@code ENVIADA}/{@code ANALISADA} sem processar ha mais que isso e cancelada e
 *     perde o arquivo
 * @param recusasMantidas recusas de importacao encerrada ha mais que isso sao apagadas
 * @param leiturasDePlanilhaSimultaneas analises/previas de {@code .xlsx} ao mesmo tempo nesta replica (memoria)
 * @param limpezaIntervaloMs pausa entre rodadas da limpeza das importacoes (lido pelo {@code @Scheduled})
 */
@ConfigurationProperties("synapse.catalogo.protecoes")
public record ProtecoesDoCatalogo(
        int exportacoesEmAndamentoPorUsuario,
        int fotosAguardandoPorProduto,
        int importacoesAbertasPorUsuario,
        Duration importacaoAbertaExpiraEm,
        Duration recusasMantidas,
        int leiturasDePlanilhaSimultaneas,
        long limpezaIntervaloMs) {

    public ProtecoesDoCatalogo {
        positivo("exportacoes-em-andamento-por-usuario", exportacoesEmAndamentoPorUsuario);
        positivo("fotos-aguardando-por-produto", fotosAguardandoPorProduto);
        positivo("importacoes-abertas-por-usuario", importacoesAbertasPorUsuario);
        exigir("importacao-aberta-expira-em", importacaoAbertaExpiraEm);
        exigir("recusas-mantidas", recusasMantidas);
        positivo("leituras-de-planilha-simultaneas", leiturasDePlanilhaSimultaneas);
        positivo("limpeza-intervalo-ms", limpezaIntervaloMs);
    }

    private static void exigir(String nome, Object valor) {
        Objects.requireNonNull(valor, () -> "synapse.catalogo.protecoes." + nome + " ausente no application.yml");
    }

    private static void positivo(String nome, long valor) {
        if (valor <= 0) {
            throw new IllegalStateException("synapse.catalogo.protecoes." + nome + " precisa ser maior que zero");
        }
    }
}
