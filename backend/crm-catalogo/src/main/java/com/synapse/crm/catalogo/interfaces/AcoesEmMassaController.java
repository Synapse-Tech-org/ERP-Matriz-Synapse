package com.synapse.crm.catalogo.interfaces;

import java.util.UUID;

import io.swagger.v3.oas.annotations.Operation;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.synapse.crm.catalogo.application.massa.AcaoAgendada.ProgressoDaAcaoEmMassa;
import com.synapse.crm.catalogo.application.massa.ConsultarAcaoEmMassaUseCase;
import com.synapse.crm.catalogo.application.massa.ExecutarAcaoEmMassaUseCase;
import com.synapse.crm.catalogo.application.massa.ExecutarAcaoEmMassaUseCase.ResultadoDaAcaoEmMassa;

/**
 * {@code POST /produtos/acoes}: 200 {@code {"afetados"}} quando aplicada na hora; 202 {@code {"id","status","total"}}
 * quando agendada. {@code GET /produtos/acoes/{id}} acompanha a agendada.
 */
@RestController
@RequestMapping("/api/v1/automacao/produtos/acoes")
class AcoesEmMassaController {

    private final ExecutarAcaoEmMassaUseCase executar;
    private final ConsultarAcaoEmMassaUseCase consultar;

    AcoesEmMassaController(ExecutarAcaoEmMassaUseCase executar, ConsultarAcaoEmMassaUseCase consultar) {
        this.executar = executar;
        this.consultar = consultar;
    }

    @Operation(summary = "Executa uma ação em massa no catálogo", description = "Ativa, desativa, exclui ou altera uma coluna dos produtos selecionados (por ids ou pelo filtro da lista). Até o limite síncrono responde 200 com o resultado; acima dele enfileira e responde 202 com o id para acompanhar.")
    @PostMapping
    ResponseEntity<ResultadoDaAcaoEmMassa> executar(@RequestBody ExecutarAcaoEmMassaUseCase.PedidoDeAcaoEmMassa pedido) {
        ResultadoDaAcaoEmMassa resultado = executar.executar(pedido);
        HttpStatus status = switch (resultado) {
            case ResultadoDaAcaoEmMassa.AcaoEmMassaAplicada s -> HttpStatus.OK;
            case ResultadoDaAcaoEmMassa.AcaoEmMassaAgendada a -> HttpStatus.ACCEPTED;
        };
        return ResponseEntity.status(status).body(resultado);
    }

    @Operation(summary = "Progresso de uma ação em massa enfileirada", description = "Situação, total e quantos produtos já foram processados de uma ação em massa assíncrona.")
    @GetMapping("/{id}")
    ProgressoDaAcaoEmMassa consultar(@PathVariable UUID id) {
        return consultar.executar(id);
    }
}
