package com.synapse.crm.catalogo.application.produto;

import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.function.Function;
import java.util.stream.Collectors;

import com.synapse.crm.catalogo.application.FalhaDoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo.Motivo;
import com.synapse.crm.catalogo.domain.ColunaDoProduto;
import com.synapse.crm.catalogo.domain.LeituraDeTexto;
import com.synapse.crm.catalogo.domain.TextoDeBusca;
import com.synapse.crm.catalogo.domain.TipoDeColuna;

/**
 * O filtro da lista de produtos como o usuario o pediu (desenho, secao 3.1) — o mesmo da acao em massa, da
 * exportacao e de qualquer outra rota que "aja sobre o que a tela mostra". E serializavel ({@link #comoMapa()}
 * / {@link #deMapa}) para ser gravado em {@code produto_acao_em_massa.filtro} e
 * {@code produto_exportacao.filtro}.
 *
 * <p>Antes de virar SQL passa por {@link #resolver}, que confere as colunas de {@code f.<chave>} contra o
 * catalogo atual: so LISTA e SIM_NAO ativas sao filtraveis; outra chave → 400 {@code FILTRO_INVALIDO}.
 *
 * @param q texto livre; vazio = sem busca
 * @param ativo {@code null} = ativos e inativos
 * @param foto {@code null} = com e sem foto
 * @param campos chave da coluna → valor pedido (texto, como veio da query string)
 */
public record FiltroDeProdutos(String q, Boolean ativo, Foto foto, Map<String, String> campos) {

    public static final FiltroDeProdutos NENHUM = new FiltroDeProdutos(null, null, null, Map.of());

    public enum Foto {
        COM,
        SEM;

        /** {@code com}/{@code sem} da query string; outro valor → 400 {@code FILTRO_INVALIDO}. */
        public static Foto de(String texto) {
            if (texto == null || texto.isBlank()) {
                return null;
            }
            return switch (texto.strip().toLowerCase(Locale.ROOT)) {
                case "com" -> COM;
                case "sem" -> SEM;
                default -> throw new FalhaDoCatalogo(Motivo.FILTRO_INVALIDO);
            };
        }
    }

    public FiltroDeProdutos {
        q = q == null || q.isBlank() ? null : q.strip();
        campos = campos == null ? Map.of() : semValorAusente(campos);
    }

    /** {@code "f":{"cor":null}} e erro de quem pediu (400), nao NPE (500) no {@code Map.copyOf}. */
    private static Map<String, String> semValorAusente(Map<String, String> campos) {
        if (campos.entrySet().stream().anyMatch(e -> e.getKey() == null || e.getValue() == null)) {
            throw new FalhaDoCatalogo(Motivo.FILTRO_INVALIDO);
        }
        return Map.copyOf(campos);
    }

    /** Termos e valores tipados, prontos para o SQL. */
    public CriterioDeProdutos resolver(Collection<ColunaDoProduto> colunas) {
        Map<String, ColunaDoProduto> porChave = colunas.stream()
                .collect(Collectors.toMap(ColunaDoProduto::chave, Function.identity()));
        Map<String, Object> contem = new LinkedHashMap<>();
        campos.forEach((chave, valor) -> contem.put(chave, valorFiltravel(porChave.get(chave), valor)));
        return new CriterioDeProdutos(TextoDeBusca.termos(q), ativo, foto, contem);
    }

    /** Forma gravada em JSONB: {@code {"q","ativo","foto","f":{...}}}, sem chaves vazias. */
    public Map<String, Object> comoMapa() {
        Map<String, Object> mapa = new LinkedHashMap<>();
        Optional.ofNullable(q).ifPresent(v -> mapa.put("q", v));
        Optional.ofNullable(ativo).ifPresent(v -> mapa.put("ativo", v));
        Optional.ofNullable(foto).ifPresent(v -> mapa.put("foto", v.name().toLowerCase(Locale.ROOT)));
        if (!campos.isEmpty()) {
            mapa.put("f", campos);
        }
        return mapa;
    }

    /** Inverso de {@link #comoMapa()}; tambem le o corpo {@code "filtro"} da acao em massa. */
    public static FiltroDeProdutos deMapa(Map<String, ?> mapa) {
        if (mapa == null) {
            return NENHUM;
        }
        Object ativo = mapa.get("ativo");
        if (ativo != null && !(ativo instanceof Boolean)) {
            throw new FalhaDoCatalogo(Motivo.FILTRO_INVALIDO);
        }
        return new FiltroDeProdutos(texto(mapa.get("q")), (Boolean) ativo, Foto.de(texto(mapa.get("foto"))),
                campos(mapa.get("f")));
    }

    private static Object valorFiltravel(ColunaDoProduto coluna, String valor) {
        if (coluna == null || !coluna.ativa() || valor == null || valor.isBlank()) {
            throw new FalhaDoCatalogo(Motivo.FILTRO_INVALIDO);
        }
        if (coluna.tipo() == TipoDeColuna.SIM_NAO) {
            return LeituraDeTexto.simNao(valor).orElseThrow(() -> new FalhaDoCatalogo(Motivo.FILTRO_INVALIDO));
        }
        if (coluna.tipo() == TipoDeColuna.LISTA) {
            String normalizado = TextoDeBusca.normalizar(valor);
            return coluna.opcoes().stream()
                    .filter(opcao -> TextoDeBusca.normalizar(opcao).equals(normalizado))
                    .findFirst()
                    .orElse(valor.strip());
        }
        throw new FalhaDoCatalogo(Motivo.FILTRO_INVALIDO);
    }

    private static String texto(Object valor) {
        if (valor == null) {
            return null;
        }
        if (valor instanceof String s) {
            return s;
        }
        throw new FalhaDoCatalogo(Motivo.FILTRO_INVALIDO);
    }

    private static Map<String, String> campos(Object valor) {
        if (valor == null) {
            return Map.of();
        }
        if (!(valor instanceof Map<?, ?> mapa)) {
            throw new FalhaDoCatalogo(Motivo.FILTRO_INVALIDO);
        }
        Map<String, String> campos = new LinkedHashMap<>();
        mapa.forEach((chave, v) -> campos.put(String.valueOf(chave), v == null ? null : String.valueOf(v)));
        return campos; // valor nulo → FILTRO_INVALIDO no construtor
    }
}
