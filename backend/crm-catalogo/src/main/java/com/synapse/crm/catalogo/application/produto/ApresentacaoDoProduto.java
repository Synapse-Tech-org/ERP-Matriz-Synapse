package com.synapse.crm.catalogo.application.produto;

import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

import org.springframework.stereotype.Component;

import com.synapse.crm.catalogo.application.UrlsDeFoto;
import com.synapse.crm.catalogo.domain.ColunaDoProduto;

/** {@link ProdutoGravado} → {@link ProdutoVisto}: esconde valores de colunas desativadas e assina a miniatura. */
@Component
public class ApresentacaoDoProduto {

    private final UrlsDeFoto urls;

    public ApresentacaoDoProduto(UrlsDeFoto urls) {
        this.urls = urls;
    }

    public ProdutoVisto ver(ProdutoGravado produto, Collection<ColunaDoProduto> colunas) {
        return ver(produto, chavesVisiveis(colunas));
    }

    /** Versao para listas: as chaves visiveis sao calculadas uma vez por pagina. */
    public ProdutoVisto ver(ProdutoGravado produto, Set<String> chavesVisiveis) {
        Map<String, Object> valores = new LinkedHashMap<>();
        produto.valores().forEach((chave, valor) -> {
            if (chavesVisiveis.contains(chave)) {
                valores.put(chave, valor);
            }
        });
        ProdutoVisto.FotoDoProduto foto = produto.miniatura() == null ? null
                : new ProdutoVisto.FotoDoProduto(urls.paraTela(produto.miniatura()).orElse(null), ProdutoVisto.FotoDoProduto.PRONTA);
        return new ProdutoVisto(produto.id(), produto.nome(), produto.codigo(), valores, produto.ativo(),
                produto.origem(), produto.versao(), foto, produto.atualizadoEm());
    }

    public static Set<String> chavesVisiveis(Collection<ColunaDoProduto> colunas) {
        return colunas.stream().filter(ColunaDoProduto::guardaValor).map(ColunaDoProduto::chave)
                .collect(Collectors.toSet());
    }
}
