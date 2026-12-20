package com.synapse.crm.catalogo.application.exportacao;

import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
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
 * O filtro da lista ({@code {"q","ativo","foto","f":{"cor":"Azul"}}}, desenho 3.1/3.2) aplicado a exportacao.
 * Versao isolada da frente C: a integracao unifica com o {@code FiltroDeProdutos} da frente A.
 *
 * @param termos {@link TextoDeBusca#termos} de {@code q} — so letras e digitos, seguros num {@code LIKE}
 * @param foto {@code com}, {@code sem} ou nulo
 * @param colunas chave → valor ja convertido para o JSON da coluna ({@code String} ou {@code Boolean})
 */
public record FiltroDaExportacao(String q, List<String> termos, Boolean ativo, String foto,
        Map<String, Object> colunas) {

    public static final String COM_FOTO = "com";
    public static final String SEM_FOTO = "sem";

    public FiltroDaExportacao {
        termos = List.copyOf(termos);
        colunas = Map.copyOf(colunas);
    }

    public static FiltroDaExportacao vazio() {
        return new FiltroDaExportacao(null, List.of(), null, null, Map.of());
    }

    /**
     * @param f filtro por coluna; so LISTA e SIM_NAO ativas
     * @throws FalhaDoCatalogo {@code FILTRO_INVALIDO}
     */
    public static FiltroDaExportacao validar(String q, Boolean ativo, String foto, Map<String, String> f,
            Collection<ColunaDoProduto> todas) {
        if (foto != null && !COM_FOTO.equals(foto) && !SEM_FOTO.equals(foto)) {
            throw new FalhaDoCatalogo(Motivo.FILTRO_INVALIDO);
        }
        Map<String, ColunaDoProduto> filtraveis = todas.stream()
                .filter(c -> c.ativa() && (c.tipo() == TipoDeColuna.LISTA || c.tipo() == TipoDeColuna.SIM_NAO))
                .collect(Collectors.toMap(ColunaDoProduto::chave, Function.identity()));
        Map<String, Object> colunas = new LinkedHashMap<>();
        (f == null ? Map.<String, String>of() : f).forEach((chave, valor) -> {
            ColunaDoProduto coluna = filtraveis.get(chave);
            if (coluna == null || valor == null) {
                throw new FalhaDoCatalogo(Motivo.FILTRO_INVALIDO);
            }
            colunas.put(chave, converter(coluna, valor));
        });
        String busca = q == null || q.isBlank() ? null : q.strip();
        return new FiltroDaExportacao(busca, busca == null ? List.of() : TextoDeBusca.termos(busca), ativo, foto,
                colunas);
    }

    private static Object converter(ColunaDoProduto coluna, String valor) {
        if (coluna.tipo() == TipoDeColuna.SIM_NAO) {
            return LeituraDeTexto.simNao(valor).orElseThrow(() -> new FalhaDoCatalogo(Motivo.FILTRO_INVALIDO));
        }
        Optional<String> opcao = coluna.opcoes().stream()
                .filter(o -> TextoDeBusca.normalizar(o).equals(TextoDeBusca.normalizar(valor)))
                .findFirst();
        return opcao.orElse(valor.strip());
    }
}
