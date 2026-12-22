package com.synapse.crm.catalogo.interfaces.internal;

import io.swagger.v3.oas.annotations.Operation;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.synapse.crm.catalogo.application.busca.BuscarProdutosParaIaUseCase;
import com.synapse.crm.catalogo.application.busca.SincronizarProdutosUseCase;

/**
 * Contrato interno do catalogo para a IA (desenho, secao 4; docs/21, secao E258). {@code X-Synapse-Token}
 * pelo filtro existente (papel SERVICO). Flag desligada → 404: "esta loja nao tem catalogo".
 */
@RestController
@RequestMapping("/internal/v1/produtos")
class ProdutosInternalController {

    private final BuscarProdutosParaIaUseCase buscar;
    private final SincronizarProdutosUseCase sincronizar;

    ProdutosInternalController(BuscarProdutosParaIaUseCase buscar, SincronizarProdutosUseCase sincronizar) {
        this.buscar = buscar;
        this.sincronizar = sincronizar;
    }

    @Operation(summary = "Busca produtos para a IA", description = "Busca textual nos produtos ativos, devolvendo só as colunas marcadas para a IA. 404 quando a loja não tem catálogo.")
    @GetMapping("/busca")
    BuscarProdutosParaIaUseCase.ResultadoDaBuscaDeProdutos buscar(
            @RequestParam(required = false) String q, @RequestParam(required = false) Integer limite) {
        return buscar.executar(q, limite);
    }

    @Operation(summary = "Sincroniza os produtos ativos", description = "Página de produtos ativos alterados desde o cursor, com ETag; 304 quando nada mudou.")
    @GetMapping("/ativos")
    ResponseEntity<SincronizarProdutosUseCase.PaginaDeProdutosSincronizados> ativos(
            @RequestParam(required = false) String desde,
            @RequestParam(required = false) Integer limite,
            @RequestHeader(name = HttpHeaders.IF_NONE_MATCH, required = false) String seNaoCorresponder) {
        SincronizarProdutosUseCase.Resposta resposta = sincronizar.executar(desde, limite, seNaoCorresponder);
        if (resposta.pagina() == null) {
            return ResponseEntity.status(HttpStatus.NOT_MODIFIED).eTag(resposta.etag()).build();
        }
        return ResponseEntity.ok().eTag(resposta.etag()).body(resposta.pagina());
    }
}
