package com.synapse.crm.equipe.interfaces.internal;

import java.util.List;
import java.util.UUID;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.synapse.crm.equipe.application.disponibilidade.ListarAtendentesDisponiveisUseCase;
import com.synapse.crm.equipe.domain.disponibilidade.AtendenteDaLista;
import com.synapse.crm.sharedkernel.identidade.ContextoDeServico;

/** {@code /internal/v1/atendentes/disponiveis} — parte do contrato da Automacao (E07 §1). */
@RestController
@RequestMapping("/internal/v1/atendentes")
@Tag(name = "Disponibilidade interna", description = "Atendentes elegíveis para distribuição pela automação.")
@SecurityRequirement(name = "synapseToken")
class AtendentesDisponiveisInternalController {

    private final ListarAtendentesDisponiveisUseCase listar;

    AtendentesDisponiveisInternalController(ListarAtendentesDisponiveisUseCase listar) {
        this.listar = listar;
    }

    @Operation(
            summary = "Listar atendentes disponíveis",
            description = "Retorna os atendentes ativos e disponíveis na ordem recomendada de distribuição: menor carga, maior tempo desde o último recebimento e id. Com `incluirIndisponiveis=true`, acrescenta ao final, em ordem de nome, os atendentes que poderiam receber mas não estão online agora (offline, ausentes ou com a presença bloqueada pela gestão). Quem está desligado para a IA, inativo, de férias ou em setor que não recebe da triagem nunca aparece. Cada item traz `disponivel`: sempre `true` quando o parâmetro é omitido ou falso.",
            responses = @ApiResponse(responseCode = "200", description = "Atendentes disponíveis e, se pedido, indisponíveis."))
    @GetMapping("/disponiveis")
    List<AtendenteResposta> disponiveis(
            @Parameter(
                            description =
                                    "Inclui, depois dos disponíveis, os atendentes elegíveis que não estão online agora. Padrão: falso.")
                    @RequestParam(name = "incluirIndisponiveis", defaultValue = "false")
                    boolean incluirIndisponiveis) {
        return ContextoDeServico.buscarComo(
                "listar-atendentes-disponiveis",
                () -> listar.listarParaEscolha(incluirIndisponiveis).stream()
                        .map(AtendenteResposta::de)
                        .toList());
    }

    record AtendenteResposta(UUID usuarioId, String nome, String email, boolean disponivel) {
        static AtendenteResposta de(AtendenteDaLista atendente) {
            return new AtendenteResposta(
                    atendente.usuarioId(), atendente.nome(), atendente.email(), atendente.disponivel());
        }
    }
}
