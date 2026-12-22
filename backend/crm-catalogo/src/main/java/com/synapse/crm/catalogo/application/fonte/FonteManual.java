package com.synapse.crm.catalogo.application.fonte;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import com.synapse.crm.catalogo.application.busca.ConsultasDaIa;
import com.synapse.crm.catalogo.application.busca.CursorDeSincronizacao;
import com.synapse.crm.catalogo.application.produto.ProdutoRepositorio;
import com.synapse.crm.catalogo.domain.FonteDeProdutos;
import com.synapse.crm.catalogo.domain.PaginaDaFonte;
import com.synapse.crm.catalogo.domain.ProdutoDaFonte;

/**
 * A fonte "manual": o proprio catalogo lido pela porta {@link FonteDeProdutos} (desenho, secao 6). E a
 * implementacao de referencia do contrato que um conector de ERP vai cumprir — e o teste dele: paginacao por
 * cursor opaco, produto excluido ou desativado sai como {@code ativo = false}, {@code codigoExterno} e o id.
 */
@Component
public class FonteManual implements FonteDeProdutos {

    public static final String TIPO = "MANUAL";

    private final ConsultasDaIa consultas;
    private final ProdutoRepositorio produtos;

    public FonteManual(ConsultasDaIa consultas, ProdutoRepositorio produtos) {
        this.consultas = consultas;
        this.produtos = produtos;
    }

    @Override
    public String tipo() {
        return TIPO;
    }

    @Override
    @Transactional(readOnly = true)
    public PaginaDaFonte listarAlterados(Instant desde, String cursor, int limite) {
        if (limite <= 0) {
            throw new IllegalArgumentException("limite precisa ser maior que zero");
        }
        CursorDeSincronizacao posicao = cursor == null
                ? new CursorDeSincronizacao(true, desde.minusNanos(1000), new UUID(0, 0))
                : CursorDeSincronizacao.decodificar(cursor);
        List<ConsultasDaIa.Alterado> lidos =
                consultas.alterados(posicao.instante(), posicao.apos(), false, limite + 1);
        boolean haMais = lidos.size() > limite;
        List<ConsultasDaIa.Alterado> pagina = haMais ? lidos.subList(0, limite) : lidos;
        List<ProdutoDaFonte> itens = pagina.stream().map(FonteManual::traduzir).toList();
        String proximo = haMais
                ? posicao.seguinte(pagina.getLast().atualizadoEm(), pagina.getLast().id()).codificar()
                : null;
        return new PaginaDaFonte(itens, proximo);
    }

    @Override
    @Transactional(readOnly = true)
    public Optional<ProdutoDaFonte> buscar(String codigoExterno) {
        UUID id;
        try {
            id = UUID.fromString(codigoExterno);
        } catch (IllegalArgumentException naoEhDesteCatalogo) {
            return Optional.empty();
        }
        return produtos.buscar(id).map(p -> new ProdutoDaFonte(p.id().toString(), p.nome(), p.codigo(), p.valores(),
                p.ativo() && !p.excluido(), List.of(), p.atualizadoEm()));
    }

    private static ProdutoDaFonte traduzir(ConsultasDaIa.Alterado a) {
        return new ProdutoDaFonte(a.id().toString(), a.nome(), a.codigo(), a.valores(), a.ativo() && !a.excluido(),
                List.of(), a.atualizadoEm());
    }
}
