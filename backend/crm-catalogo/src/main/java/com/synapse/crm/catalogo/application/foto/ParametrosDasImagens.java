package com.synapse.crm.catalogo.application.foto;

import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Objects;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Job de fotos do catalogo ({@code synapse.catalogo.imagens.*}; desenho, secoes 1 e 3.4). Bloco proprio, fora de
 * {@code LimitesDoCatalogo}, para nao mudar o construtor que as outras frentes usam. Sem padrao em codigo: faltou
 * no YAML, o boot falha.
 *
 * @param lote imagens reivindicadas por rodada
 * @param lease quanto tempo uma reivindicacao vale antes de outra replica poder retomar
 * @param tentativas tentativas com erro transitorio antes de {@code RECUSADA}
 * @param esperaDoStorage adiamento quando o storage esta fora (nao gasta tentativa)
 * @param aguardandoMaximo envio nunca confirmado depois disso vai para remocao
 * @param recusadaMantida a recusa fica visivel na tela por este tempo; depois a linha sai
 * @param excluidosHa fotos de produto excluido ha mais que isso sao removidas
 * @param limpezaLote linhas removidas por rodada de limpeza
 * @param variantes nome da variante → maior lado em px (contrato: {@code p}, {@code m}, {@code g})
 * @param qualidade qualidade da compressao com perda (0 a 1)
 * @param trabalhadores threads do {@code catalogoImagensExecutor}
 * @param fila tarefas aguardando no executor; cheia, a reivindicacao e devolvida
 */
@ConfigurationProperties("synapse.catalogo.imagens")
public record ParametrosDasImagens(
        int lote,
        Duration lease,
        int tentativas,
        Duration esperaDoStorage,
        Duration aguardandoMaximo,
        Duration recusadaMantida,
        Duration excluidosHa,
        int limpezaLote,
        Map<String, Integer> variantes,
        float qualidade,
        int trabalhadores,
        int fila) {

    public static final String MINIATURA = "p";
    public static final String AMPLIADA = "g";

    public ParametrosDasImagens {
        positivo("lote", lote);
        positivo("tentativas", tentativas);
        positivo("limpeza-lote", limpezaLote);
        positivo("trabalhadores", trabalhadores);
        positivo("fila", fila);
        exigir("lease", lease);
        exigir("espera-do-storage", esperaDoStorage);
        exigir("aguardando-maximo", aguardandoMaximo);
        exigir("recusada-mantida", recusadaMantida);
        exigir("excluidos-ha", excluidosHa);
        variantes = Map.copyOf(new LinkedHashMap<>(exigir("variantes", variantes)));
        if (!variantes.containsKey(MINIATURA) || !variantes.containsKey(AMPLIADA)) {
            throw new IllegalStateException("synapse.catalogo.imagens.variantes precisa de 'p' e 'g'");
        }
        variantes.values().forEach(lado -> positivo("variantes", lado));
        if (!(qualidade > 0 && qualidade <= 1)) {
            throw new IllegalStateException("synapse.catalogo.imagens.qualidade precisa estar entre 0 e 1");
        }
    }

    private static <T> T exigir(String nome, T valor) {
        return Objects.requireNonNull(valor, () -> "synapse.catalogo.imagens." + nome + " ausente no application.yml");
    }

    private static void positivo(String nome, long valor) {
        if (valor <= 0) {
            throw new IllegalStateException("synapse.catalogo.imagens." + nome + " precisa ser maior que zero");
        }
    }
}
