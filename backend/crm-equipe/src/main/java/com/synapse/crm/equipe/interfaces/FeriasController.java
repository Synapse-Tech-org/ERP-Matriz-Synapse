package com.synapse.crm.equipe.interfaces;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import com.synapse.crm.equipe.application.ferias.FeriasDaEquipeUseCase;
import com.synapse.crm.equipe.application.ferias.FeriasRecusadaException;
import com.synapse.crm.equipe.domain.ferias.Ferias;

@RestController
@SecurityRequirement(name = "bearerAuth")
class FeriasController {

    private final FeriasDaEquipeUseCase ferias;

    FeriasController(FeriasDaEquipeUseCase ferias) {
        this.ferias = ferias;
    }

    @GetMapping("/api/v1/usuarios/{id}/ferias")
    @Operation(summary = "Férias e substituto de um integrante", description = "Só gestor e administrador.")
    FeriasDaEquipeUseCase.Ficha consultar(@PathVariable UUID id) {
        return ouNaoEncontrado(ferias.consultar(id));
    }

    @PostMapping("/api/v1/usuarios/{id}/ferias")
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Agendar férias", description = "Datas inteiras e inclusivas no fuso da instância.")
    FeriasDaEquipeUseCase.Ficha agendar(@PathVariable UUID id, @Valid @RequestBody Periodo corpo) {
        return ouNaoEncontrado(ferias.agendar(id, corpo.dataInicio(), corpo.dataFim()));
    }

    @DeleteMapping("/api/v1/usuarios/{id}/ferias/{periodoId}")
    @Operation(summary = "Cancelar um período de férias", description = "O histórico é preservado.")
    FeriasDaEquipeUseCase.Ficha cancelar(@PathVariable UUID id, @PathVariable UUID periodoId) {
        return ouNaoEncontrado(ferias.cancelar(id, periodoId));
    }

    @PutMapping("/api/v1/usuarios/{id}/substituto-em-ferias")
    @Operation(
            summary = "Definir quem assume nas férias",
            description = "`destino` RODIZIO, USUARIO (com `substitutoId`) ou ausente para entregar normalmente.")
    FeriasDaEquipeUseCase.Ficha definirSubstituto(@PathVariable UUID id, @RequestBody Substituicao corpo) {
        return ouNaoEncontrado(ferias.definirSubstituto(id, corpo.destino(), corpo.substitutoId()));
    }

    @GetMapping("/api/v1/ferias/vigentes")
    @Operation(
            summary = "Quem está de férias agora",
            description = "Um item por usuário com férias vigentes, com o último dia do período. Vazio quando ninguém está de férias.")
    List<Vigente> vigentes() {
        return ferias.vigentes().entrySet().stream()
                .map(item -> new Vigente(item.getKey(), item.getValue()))
                .toList();
    }

    @ExceptionHandler(FeriasRecusadaException.class)
    ProblemDetail aoRecusar(FeriasRecusadaException erro) {
        HttpStatus status = switch (erro.motivo()) {
            case SOBREPOSICAO -> HttpStatus.CONFLICT;
            case PERIODO_INVALIDO, SUBSTITUTO_INVALIDO -> HttpStatus.UNPROCESSABLE_ENTITY;
        };
        ProblemDetail problema = ProblemDetail.forStatusAndDetail(status, erro.getMessage());
        problema.setProperty("motivo", erro.motivo().name());
        return problema;
    }

    private static FeriasDaEquipeUseCase.Ficha ouNaoEncontrado(Optional<FeriasDaEquipeUseCase.Ficha> ficha) {
        return ficha.orElseThrow(
                () -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Usuário ou período não encontrado."));
    }

    record Periodo(@NotNull LocalDate dataInicio, @NotNull LocalDate dataFim) {}

    record Substituicao(Ferias.Destino destino, UUID substitutoId) {}

    record Vigente(UUID usuarioId, LocalDate ate) {}
}
