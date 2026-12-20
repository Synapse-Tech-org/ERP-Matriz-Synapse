package com.synapse.crm.catalogo.interfaces;

import java.util.UUID;

import io.swagger.v3.oas.annotations.Operation;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import com.synapse.crm.catalogo.application.foto.ConfirmarEnvioDeFotoUseCase;
import com.synapse.crm.catalogo.application.foto.ConfirmarEnvioDeFotoUseCase.EnvioConfirmado;
import com.synapse.crm.catalogo.application.foto.ConsultarFotoDoProdutoUseCase;
import com.synapse.crm.catalogo.application.foto.ConsultarFotoDoProdutoUseCase.FotoDoProduto;
import com.synapse.crm.catalogo.application.foto.PedirEnvioDeFotoUseCase;
import com.synapse.crm.catalogo.application.foto.PedirEnvioDeFotoUseCase.EnvioDeFoto;
import com.synapse.crm.catalogo.application.foto.RemoverFotoDoProdutoUseCase;

/**
 * Foto do produto (desenho, secao 3.4). O arquivo nunca passa pelo backend: {@code POST /envio} devolve a politica
 * de POST direto ao storage, o navegador envia {@code multipart/form-data} com todos os {@code campos} e o
 * {@code file} por ultimo, sem o token do CRM, e depois chama {@code confirmar}. Leitura com {@code automacao.ver};
 * o resto com {@code automacao.produtos} (nos casos de uso).
 */
@RestController
@RequestMapping("/api/v1/automacao/produtos/{produtoId}/foto")
class FotoDoProdutoController {

    private final PedirEnvioDeFotoUseCase pedirEnvio;
    private final ConfirmarEnvioDeFotoUseCase confirmar;
    private final ConsultarFotoDoProdutoUseCase consultar;
    private final RemoverFotoDoProdutoUseCase remover;

    FotoDoProdutoController(
            PedirEnvioDeFotoUseCase pedirEnvio,
            ConfirmarEnvioDeFotoUseCase confirmar,
            ConsultarFotoDoProdutoUseCase consultar,
            RemoverFotoDoProdutoUseCase remover) {
        this.pedirEnvio = pedirEnvio;
        this.confirmar = confirmar;
        this.consultar = consultar;
        this.remover = remover;
    }

    /** @param bytes tamanho do arquivo que o navegador vai enviar */
    record PedidoDeEnvio(String tipo, Long bytes) {}

    @Operation(summary = "Pede a autorização para enviar a foto", description = "Devolve a política de envio direto ao storage (URL, campos e validade curta) para a imagem informada (tipo e tamanho).")
    @PostMapping("/envio")
    EnvioDeFoto pedirEnvio(@PathVariable UUID produtoId, @RequestBody PedidoDeEnvio pedido) {
        return pedirEnvio.executar(produtoId, pedido.tipo(), pedido.bytes());
    }

    @Operation(summary = "Confirma o envio da foto", description = "Depois do envio ao storage, confere o arquivo e coloca a imagem na fila de processamento (miniaturas).")
    @PostMapping("/{imagemId}/confirmar")
    @ResponseStatus(HttpStatus.ACCEPTED)
    EnvioConfirmado confirmar(@PathVariable UUID produtoId, @PathVariable UUID imagemId) {
        return confirmar.executar(produtoId, imagemId);
    }

    /** 404 {@code NAO_ENCONTRADO} quando o produto nao tem foto: a tela mostra "Sem foto". */
    @Operation(summary = "Consulta a foto do produto", description = "Foto atual do produto com as URLs das versões geradas. 404 quando o produto não tem foto pronta.")
    @GetMapping
    FotoDoProduto consultar(@PathVariable UUID produtoId) {
        return consultar.executar(produtoId);
    }

    @Operation(summary = "Remove a foto do produto", description = "Tira a foto atual do produto; os arquivos são apagados pela limpeza.")
    @DeleteMapping
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void remover(@PathVariable UUID produtoId) {
        remover.executar(produtoId);
    }
}
