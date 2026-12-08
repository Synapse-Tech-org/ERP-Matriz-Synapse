package com.synapse.crm.equipe.interfaces;

import java.net.URI;
import java.util.List;
import java.util.UUID;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.synapse.crm.equipe.application.telefonia.DesvincularRamalDoUsuarioUseCase;
import com.synapse.crm.equipe.application.telefonia.FalhaDaTelefonia;
import com.synapse.crm.equipe.application.telefonia.ListarRamaisDaCentralUseCase;
import com.synapse.crm.equipe.application.telefonia.ListarRamaisDaCentralUseCase.RamalParaSelecao;
import com.synapse.crm.equipe.application.telefonia.ObterSoftphoneUseCase;
import com.synapse.crm.equipe.application.telefonia.ObterSoftphoneUseCase.Softphone;
import com.synapse.crm.equipe.application.telefonia.VincularRamalAoUsuarioUseCase;
import com.synapse.crm.equipe.domain.telefonia.VinculoDeRamal;

/**
 * Telefonia, fase 1 (E239): vinculo usuario -> ramal da FS PBX e a credencial SIP do softphone. Tudo atras da
 * flag {@code telefonia}. Falhas saem como RFC 7807 com a propriedade {@code motivo}; nenhuma resposta de erro
 * carrega corpo, URL ou header da central.
 */
@RestController
@RequestMapping("/api/v1/telefonia")
@Tag(name = "Telefonia", description = "Ramal do usuário e credencial do softphone (feature flag telefonia).")
@SecurityRequirement(name = "bearerAuth")
class TelefoniaController {

    private static final String BASE = "https://synapse.crm/problemas/";
    private static final String SEGUNDOS_ATE_NOVA_CREDENCIAL = "60";

    private final ListarRamaisDaCentralUseCase listar;
    private final VincularRamalAoUsuarioUseCase vincular;
    private final DesvincularRamalDoUsuarioUseCase desvincular;
    private final ObterSoftphoneUseCase softphone;

    TelefoniaController(
            ListarRamaisDaCentralUseCase listar,
            VincularRamalAoUsuarioUseCase vincular,
            DesvincularRamalDoUsuarioUseCase desvincular,
            ObterSoftphoneUseCase softphone) {
        this.listar = listar;
        this.vincular = vincular;
        this.desvincular = desvincular;
        this.softphone = softphone;
    }

    record RamaisDaCentral(List<RamalParaSelecao> ramais) {}

    record VincularRamalRequest(@NotNull UUID extensionUuid) {}

    @Operation(
            summary = "Listar ramais da central",
            description = "Ramais do domínio configurado na FS PBX, com quem já está vinculado a cada um. Exige equipe.editar.",
            responses = {
                @ApiResponse(responseCode = "200", description = "Ramais da central."),
                @ApiResponse(responseCode = "403", description = "Sem permissão para editar a equipe."),
                @ApiResponse(responseCode = "404", description = "Telefonia desligada nesta instância."),
                @ApiResponse(responseCode = "502", description = "A central recusou o acesso ou respondeu fora do contrato."),
                @ApiResponse(responseCode = "503", description = "Telefonia não configurada ou central indisponível.")
            })
    @GetMapping("/ramais-da-central")
    RamaisDaCentral ramaisDaCentral() {
        return new RamaisDaCentral(listar.executar());
    }

    @Operation(
            summary = "Vincular ramal ao usuário",
            description = "Confere na central que o ramal existe e está habilitado antes de gravar. Um ramal, um usuário.",
            responses = {
                @ApiResponse(responseCode = "200", description = "Ramal vinculado."),
                @ApiResponse(responseCode = "409", description = "Ramal já vinculado a outro usuário."),
                @ApiResponse(responseCode = "422", description = "Ramal inexistente, desabilitado ou suspenso na central.")
            })
    @PutMapping("/usuarios/{usuarioId}/ramal")
    VinculoDeRamal vincular(@PathVariable UUID usuarioId, @Valid @RequestBody VincularRamalRequest corpo) {
        return vincular.executar(usuarioId, corpo.extensionUuid());
    }

    @Operation(
            summary = "Remover ramal do usuário",
            description = "Desfaz o vínculo do usuário com o ramal da central. Não altera nada na FS PBX.",
            responses = {@ApiResponse(responseCode = "204", description = "Vínculo removido (ou já não existia).")})
    @DeleteMapping("/usuarios/{usuarioId}/ramal")
    ResponseEntity<Void> desvincular(@PathVariable UUID usuarioId) {
        desvincular.executar(usuarioId);
        return ResponseEntity.noContent().build();
    }

    @Operation(
            summary = "Credencial do softphone",
            description = "Credencial SIP do ramal do próprio usuário autenticado, lida da central a cada pedido e nunca"
                    + " guardada. Exige telefonia.ligar.",
            responses = {
                @ApiResponse(responseCode = "200", description = "Credencial e parâmetros de conexão."),
                @ApiResponse(responseCode = "403", description = "Sem a capacidade telefonia.ligar."),
                @ApiResponse(responseCode = "404", description = "Sem ramal vinculado (motivo SEM_RAMAL)."),
                @ApiResponse(responseCode = "429", description = "Limite de pedidos de credencial por minuto excedido."),
                @ApiResponse(responseCode = "503", description = "Telefonia não configurada ou central indisponível.")
            })
    @GetMapping("/softphone")
    ResponseEntity<Softphone> softphone() {
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore().cachePrivate())
                .header(HttpHeaders.PRAGMA, "no-cache")
                .body(softphone.executar());
    }

    @ExceptionHandler(FalhaDaTelefonia.class)
    ResponseEntity<ProblemDetail> falha(FalhaDaTelefonia falha) {
        HttpStatus status = statusDe(falha.motivo());
        ProblemDetail problema = ProblemDetail.forStatus(status);
        problema.setType(URI.create(BASE + "telefonia"));
        problema.setTitle("Telefonia indisponível para este pedido");
        problema.setProperty("motivo", falha.motivo().name());
        var resposta = ResponseEntity.status(status).cacheControl(CacheControl.noStore());
        if (status == HttpStatus.TOO_MANY_REQUESTS) {
            resposta.header(HttpHeaders.RETRY_AFTER, SEGUNDOS_ATE_NOVA_CREDENCIAL);
        }
        return resposta.body(problema);
    }

    static HttpStatus statusDe(FalhaDaTelefonia.Motivo motivo) {
        return switch (motivo) {
            case TELEFONIA_DESLIGADA, SEM_RAMAL -> HttpStatus.NOT_FOUND;
            case TELEFONIA_NAO_CONFIGURADA, CENTRAL_INDISPONIVEL -> HttpStatus.SERVICE_UNAVAILABLE;
            case RAMAL_NAO_ENCONTRADO_NA_CENTRAL, RAMAL_INDISPONIVEL -> HttpStatus.UNPROCESSABLE_ENTITY;
            case RAMAL_JA_VINCULADO -> HttpStatus.CONFLICT;
            case CENTRAL_RECUSOU_ACESSO, RESPOSTA_INVALIDA_DA_CENTRAL -> HttpStatus.BAD_GATEWAY;
            case LIMITE_DE_REQUISICOES -> HttpStatus.TOO_MANY_REQUESTS;
        };
    }
}
