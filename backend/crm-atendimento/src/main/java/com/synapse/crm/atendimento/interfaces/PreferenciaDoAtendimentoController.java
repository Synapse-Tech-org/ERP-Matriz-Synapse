package com.synapse.crm.atendimento.interfaces;

import java.util.List;
import java.util.UUID;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import com.synapse.crm.atendimento.application.RecursoDeAtendimentoIndisponivelException;
import com.synapse.crm.atendimento.application.preferencia.FixarAtendimentoNoTopoUseCase;
import com.synapse.crm.atendimento.application.preferencia.LimiteDeFixadosAtingidoException;
import com.synapse.crm.atendimento.application.preferencia.ListarAtendimentosSilenciadosUseCase;
import com.synapse.crm.atendimento.application.preferencia.MarcarAtendimentoComoNaoLidoUseCase;
import com.synapse.crm.atendimento.application.preferencia.SilenciarAtendimentoUseCase;

/**
 * Marcas pessoais do card (E244): nao lida, fixado no topo e silenciado. Tudo vale so para o usuario autenticado;
 * PUT liga, DELETE desliga, os dois sao idempotentes. Atendimento que o usuario nao alcanca e 404, como no resto de
 * {@code /api/v1/atendimentos}.
 */
@RestController
@PreAuthorize("@capacidades.permite('clientes.acessar')")
@RequestMapping("/api/v1/atendimentos")
@Tag(name = "Marcas pessoais do atendimento", description = "Não lida, fixado no topo e silenciado, por usuário.")
@SecurityRequirement(name = "bearerAuth")
class PreferenciaDoAtendimentoController {

    private final MarcarAtendimentoComoNaoLidoUseCase naoLida;
    private final FixarAtendimentoNoTopoUseCase fixacao;
    private final SilenciarAtendimentoUseCase silenciar;
    private final ListarAtendimentosSilenciadosUseCase listarSilenciados;

    PreferenciaDoAtendimentoController(
            MarcarAtendimentoComoNaoLidoUseCase naoLida,
            FixarAtendimentoNoTopoUseCase fixacao,
            SilenciarAtendimentoUseCase silenciar,
            ListarAtendimentosSilenciadosUseCase listarSilenciados) {
        this.naoLida = naoLida;
        this.fixacao = fixacao;
        this.silenciar = silenciar;
        this.listarSilenciados = listarSilenciados;
    }

    @Operation(
            summary = "Marcar conversa como não lida",
            description = "Põe o ponto de não lida no card só para o usuário autenticado. Não altera a leitura.",
            responses = {
                @ApiResponse(responseCode = "204", description = "Marcada (ou já estava)."),
                @ApiResponse(responseCode = "404", description = "Atendimento inexistente ou não visível.")
            })
    @PutMapping("/{id}/nao-lida")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void marcarNaoLida(@Parameter(description = "Identificador do atendimento.", required = true) @PathVariable UUID id) {
        naoLida.executar(id, true);
    }

    @Operation(
            summary = "Marcar conversa como lida",
            description = "Tira o ponto de não lida e avança a leitura do usuário, como o POST /leitura.",
            responses = {
                @ApiResponse(responseCode = "204", description = "Lida (ou já estava)."),
                @ApiResponse(responseCode = "404", description = "Atendimento inexistente ou não visível.")
            })
    @DeleteMapping("/{id}/nao-lida")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void marcarLida(@Parameter(description = "Identificador do atendimento.", required = true) @PathVariable UUID id) {
        naoLida.executar(id, false);
    }

    @Operation(
            summary = "Fixar conversa no topo",
            description = "Fixa o card acima dos demais na lista do usuário autenticado. O limite por usuário é configurável (padrão 3).",
            responses = {
                @ApiResponse(responseCode = "204", description = "Fixada (ou já estava)."),
                @ApiResponse(responseCode = "404", description = "Atendimento inexistente ou não visível."),
                @ApiResponse(responseCode = "409", description = "O usuário já tem o máximo de conversas fixadas.")
            })
    @PutMapping("/{id}/fixado")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void fixar(@Parameter(description = "Identificador do atendimento.", required = true) @PathVariable UUID id) {
        fixacao.executar(id, true);
    }

    @Operation(
            summary = "Desafixar conversa",
            description = "Tira o card do topo da lista do usuário autenticado; volta à posição normal.",
            responses = {
                @ApiResponse(responseCode = "204", description = "Desafixada (ou já não estava fixada)."),
                @ApiResponse(responseCode = "404", description = "Atendimento inexistente ou não visível.")
            })
    @DeleteMapping("/{id}/fixado")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void desafixar(@Parameter(description = "Identificador do atendimento.", required = true) @PathVariable UUID id) {
        fixacao.executar(id, false);
    }

    @Operation(
            summary = "Silenciar conversa",
            description = "Até reativar, mensagens do cliente deste atendimento não tocam som nem mostram aviso para o usuário. O contador continua.",
            responses = {
                @ApiResponse(responseCode = "204", description = "Silenciada (ou já estava)."),
                @ApiResponse(responseCode = "404", description = "Atendimento inexistente ou não visível.")
            })
    @PutMapping("/{id}/silenciado")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void silenciar(@Parameter(description = "Identificador do atendimento.", required = true) @PathVariable UUID id) {
        silenciar.executar(id, true);
    }

    @Operation(
            summary = "Reativar notificações da conversa",
            description = "Volta a tocar som e mostrar aviso das mensagens do cliente deste atendimento para o usuário.",
            responses = {
                @ApiResponse(responseCode = "204", description = "Reativadas (ou já estavam)."),
                @ApiResponse(responseCode = "404", description = "Atendimento inexistente ou não visível.")
            })
    @DeleteMapping("/{id}/silenciado")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void reativar(@Parameter(description = "Identificador do atendimento.", required = true) @PathVariable UUID id) {
        silenciar.executar(id, false);
    }

    @Operation(
            summary = "Listar conversas silenciadas",
            description = "Ids dos atendimentos abertos que o usuário autenticado silenciou; usados para não tocar som nem mostrar aviso.",
            responses = @ApiResponse(responseCode = "200", description = "Ids silenciados."))
    @GetMapping("/silenciados")
    List<UUID> silenciados() {
        return listarSilenciados.executar();
    }

    @ExceptionHandler(RecursoDeAtendimentoIndisponivelException.class)
    ResponseStatusException naoEncontrado() {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, "Atendimento nao encontrado");
    }

    @ExceptionHandler(LimiteDeFixadosAtingidoException.class)
    ProblemDetail limiteDeFixados(LimiteDeFixadosAtingidoException erro) {
        ProblemDetail problema = ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT,
                "Você já tem " + erro.limite() + " conversas fixadas. Desafixe uma para fixar esta.");
        problema.setTitle("Limite de conversas fixadas");
        problema.setProperty("motivo", "LIMITE_DE_FIXADOS");
        problema.setProperty("limite", erro.limite());
        return problema;
    }
}
