package com.synapse.crm.catalogo.interfaces;

import java.net.URI;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import io.swagger.v3.oas.annotations.Operation;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.util.MultiValueMap;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import com.synapse.crm.catalogo.application.FalhaDoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo.Motivo;
import com.synapse.crm.catalogo.application.produto.AlterarAtivoDoProdutoUseCase;
import com.synapse.crm.catalogo.application.produto.AtualizarProdutoUseCase;
import com.synapse.crm.catalogo.application.produto.ConsultarProdutoUseCase;
import com.synapse.crm.catalogo.application.produto.ContagemDeProdutos;
import com.synapse.crm.catalogo.application.produto.ContarProdutosUseCase;
import com.synapse.crm.catalogo.application.produto.CriarProdutoUseCase;
import com.synapse.crm.catalogo.application.produto.EntradaDoProduto;
import com.synapse.crm.catalogo.application.produto.EventoDoProduto;
import com.synapse.crm.catalogo.application.produto.ExcluirProdutoUseCase;
import com.synapse.crm.catalogo.application.produto.FiltroDeProdutos;
import com.synapse.crm.catalogo.application.produto.ListarEventosDoProdutoUseCase;
import com.synapse.crm.catalogo.application.produto.ListarProdutosUseCase;
import com.synapse.crm.catalogo.application.produto.OrdemDaLista;
import com.synapse.crm.catalogo.application.produto.PaginaDeProdutos;
import com.synapse.crm.catalogo.application.produto.ProdutoVisto;
import com.synapse.crm.catalogo.application.produto.RestaurarProdutoUseCase;

/** Produtos da aba Produtos (desenho, secao 3.1). Flag desligada → 404 antes de chegar aqui. */
@RestController
@RequestMapping("/api/v1/automacao/produtos")
class ProdutosController {

    /** {@code f.<chave>=<valor>}: filtro por coluna LISTA ou SIM_NAO. */
    static final String PREFIXO_DO_FILTRO = "f.";

    private final ListarProdutosUseCase listar;
    private final ContarProdutosUseCase contar;
    private final ConsultarProdutoUseCase consultar;
    private final CriarProdutoUseCase criar;
    private final AtualizarProdutoUseCase atualizar;
    private final AlterarAtivoDoProdutoUseCase alterarAtivo;
    private final ExcluirProdutoUseCase excluir;
    private final RestaurarProdutoUseCase restaurar;
    private final ListarEventosDoProdutoUseCase eventos;

    ProdutosController(ListarProdutosUseCase listar, ContarProdutosUseCase contar, ConsultarProdutoUseCase consultar,
            CriarProdutoUseCase criar, AtualizarProdutoUseCase atualizar, AlterarAtivoDoProdutoUseCase alterarAtivo,
            ExcluirProdutoUseCase excluir, RestaurarProdutoUseCase restaurar, ListarEventosDoProdutoUseCase eventos) {
        this.listar = listar;
        this.contar = contar;
        this.consultar = consultar;
        this.criar = criar;
        this.atualizar = atualizar;
        this.alterarAtivo = alterarAtivo;
        this.excluir = excluir;
        this.restaurar = restaurar;
        this.eventos = eventos;
    }

    record AtivoDoProduto(Boolean ativo, Integer versao) {}

    @Operation(summary = "Lista os produtos do catálogo", description = "Página por cursor, com busca, filtro por ativo, foto e colunas filtráveis (parâmetros f.chave) e ordenação.")
    @GetMapping
    PaginaDeProdutos listar(
            @RequestParam(required = false) String cursor,
            @RequestParam(required = false) Integer limite,
            @RequestParam(required = false) String q,
            @RequestParam(required = false) Boolean ativo,
            @RequestParam(required = false) String foto,
            @RequestParam(required = false) String ordem,
            @RequestParam MultiValueMap<String, String> parametros) {
        FiltroDeProdutos filtro = new FiltroDeProdutos(q, ativo, FiltroDeProdutos.Foto.de(foto), filtrosPorColuna(parametros));
        return listar.executar(filtro, OrdemDaLista.de(ordem), cursor, limite);
    }

    @Operation(summary = "Contagem de produtos para o menu", description = "Total de produtos e de ativos; o número pode ter até alguns segundos de atraso.")
    @GetMapping("/contagem")
    ContagemDeProdutos contagem() {
        return contar.executar();
    }

    @Operation(summary = "Consulta um produto", description = "Produto com os valores de todas as colunas e a versão para edição concorrente.")
    @GetMapping("/{id}")
    ProdutoVisto consultar(@PathVariable UUID id) {
        return consultar.executar(id);
    }

    @Operation(summary = "Cria um produto", description = "Novo produto com os valores das colunas ativas. Responde 201.")
    @PostMapping
    ResponseEntity<ProdutoVisto> criar(@RequestBody EntradaDoProduto entrada) {
        ProdutoVisto criado = criar.executar(entrada);
        return ResponseEntity.created(URI.create("/api/v1/automacao/produtos/" + criado.id())).body(criado);
    }

    @Operation(summary = "Edita um produto", description = "Substitui os valores do produto. Exige a versão lida; versão desatualizada responde 409.")
    @PutMapping("/{id}")
    ProdutoVisto atualizar(@PathVariable UUID id, @RequestBody EntradaDoProduto entrada) {
        return atualizar.executar(id, entrada);
    }

    @Operation(summary = "Ativa ou desativa um produto", description = "Altera só a marcação de ativo, conferindo a versão.")
    @PatchMapping("/{id}/ativo")
    ProdutoVisto alterarAtivo(@PathVariable UUID id, @RequestBody AtivoDoProduto corpo) {
        if (corpo.ativo() == null) {
            throw new FalhaDoCatalogo(Motivo.ENTRADA_INVALIDA);
        }
        return alterarAtivo.executar(id, corpo.ativo(), corpo.versao());
    }

    @Operation(summary = "Exclui um produto", description = "Exclusão lógica: o produto sai da lista e da IA e pode ser restaurado.")
    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void excluir(@PathVariable UUID id) {
        excluir.executar(id);
    }

    @Operation(summary = "Restaura um produto excluído", description = "Desfaz a exclusão lógica do produto.")
    @PostMapping("/{id}/restaurar")
    ProdutoVisto restaurar(@PathVariable UUID id) {
        return restaurar.executar(id);
    }

    @Operation(summary = "Histórico do produto", description = "Últimos eventos do produto (criação, edições, importação, foto), do mais recente para o mais antigo.")
    @GetMapping("/{id}/eventos")
    List<EventoDoProduto> eventos(@PathVariable UUID id, @RequestParam(required = false) Integer limite) {
        return eventos.executar(id, limite);
    }

    private static Map<String, String> filtrosPorColuna(MultiValueMap<String, String> parametros) {
        Map<String, String> campos = new LinkedHashMap<>();
        parametros.forEach((nome, valores) -> {
            if (nome.startsWith(PREFIXO_DO_FILTRO) && !valores.isEmpty()) {
                campos.put(nome.substring(PREFIXO_DO_FILTRO.length()), valores.getFirst());
            }
        });
        return campos;
    }
}
