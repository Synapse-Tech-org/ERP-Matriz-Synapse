package com.synapse.crm.equipe.interfaces;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.synapse.crm.equipe.application.usuario.AlterarPresencaDeTodosUseCase;
import com.synapse.crm.equipe.application.usuario.ObterPresencaDeTodosUseCase;
import com.synapse.crm.equipe.application.usuario.StatusEmMassaDesligadoException;
import com.synapse.crm.equipe.domain.usuario.StatusPresenca;

/** Ferramenta de homologacao (E254). A restricao ao ADMINISTRADOR e a feature flag ficam nos casos de uso. */
@RestController
@RequestMapping("/api/v1/usuarios/presenca/todos")
@Tag(name = "Usuários e presença", description = "Gestão da equipe e presença do usuário autenticado.")
@SecurityRequirement(name = "bearerAuth")
class PresencaDeTodosController {

    private final ObterPresencaDeTodosUseCase obter;
    private final AlterarPresencaDeTodosUseCase alterar;

    PresencaDeTodosController(ObterPresencaDeTodosUseCase obter, AlterarPresencaDeTodosUseCase alterar) {
        this.obter = obter;
        this.alterar = alterar;
    }

    @Operation(summary = "Resumo da presença de todos", description = "Quantos usuários ativos, sem contas de teste, seriam alcançados pela alteração. Exclusivo do ADMINISTRADOR e da instância com gestao.status_em_massa ligada.", responses = {@ApiResponse(responseCode = "200", description = "Contagem atual."), @ApiResponse(responseCode = "403", description = "Sem autorização."), @ApiResponse(responseCode = "404", description = "Ferramenta desligada nesta instância.")})
    @GetMapping
    ResumoResposta resumo() {
        var resumo = obter.executar();
        var contagem = resumo.contagem();
        return new ResumoResposta(contagem.total(), contagem.online(), contagem.ausente(), contagem.offline(),
                resumo.presencaAutomatica());
    }

    @Operation(summary = "Alterar a presença de todos", description = "Coloca todos os usuários ativos, sem contas de teste, no mesmo estado. ONLINE também remove ajustes PAUSA/OFFLINE vigentes da gestão.", responses = {@ApiResponse(responseCode = "200", description = "Alteração aplicada."), @ApiResponse(responseCode = "403", description = "Sem autorização."), @ApiResponse(responseCode = "404", description = "Ferramenta desligada nesta instância.")})
    @PostMapping
    ResultadoResposta alterar(@Valid @RequestBody Requisicao requisicao) {
        var resultado = alterar.executar(requisicao.status());
        return new ResultadoResposta(resultado.alterados(), resultado.jaEstavam(), resultado.ajustesLimpos());
    }

    @ExceptionHandler(StatusEmMassaDesligadoException.class)
    ProblemDetail desligado(StatusEmMassaDesligadoException e) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.NOT_FOUND, e.getMessage());
    }

    record Requisicao(
            @Schema(description = "Estado a aplicar a todos.", requiredMode = Schema.RequiredMode.REQUIRED)
                    @NotNull StatusPresenca status) {}

    record ResumoResposta(int total, int online, int ausente, int offline, boolean presencaAutomatica) {}

    record ResultadoResposta(int alterados, int jaEstavam, int ajustesLimpos) {}
}
