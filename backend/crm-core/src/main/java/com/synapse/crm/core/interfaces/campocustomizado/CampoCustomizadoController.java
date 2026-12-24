package com.synapse.crm.core.interfaces.campocustomizado;

import java.util.List;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import com.synapse.crm.core.application.campocustomizado.AlterarSituacaoDoCampoUseCase;
import com.synapse.crm.core.application.campocustomizado.CampoNaGestao;
import com.synapse.crm.core.application.campocustomizado.CriarCampoCustomizadoUseCase;
import com.synapse.crm.core.application.campocustomizado.EditarCampoCustomizadoUseCase;
import com.synapse.crm.core.application.campocustomizado.ListarCamposCustomizadosUseCase;
import com.synapse.crm.core.application.campocustomizado.ListarCamposParaGestaoUseCase;
import com.synapse.crm.core.application.campocustomizado.ReordenarCamposCustomizadosUseCase;
import com.synapse.crm.core.domain.campocustomizado.CampoCustomizado;
import com.synapse.crm.core.domain.campocustomizado.CampoCustomizadoRecusadoException;
import com.synapse.crm.core.domain.campocustomizado.DefinicaoDeCampo;
import com.synapse.crm.core.domain.campocustomizado.TipoCampoCustomizado;

/**
 * Metadados de campo customizado: a leitura que a ficha usa (E06b) e a gestao feita em
 * Configuracoes gerais. Quem pode o que esta em cada caso de uso.
 */
@RestController
@RequestMapping("/api/v1/campos-customizados")
@Tag(name = "Campos customizados", description = "Metadados configuráveis da ficha de lead.")
@SecurityRequirement(name = "bearerAuth")
class CampoCustomizadoController {

    private final ListarCamposCustomizadosUseCase listar;
    private final ListarCamposParaGestaoUseCase listarParaGestao;
    private final CriarCampoCustomizadoUseCase criar;
    private final EditarCampoCustomizadoUseCase editar;
    private final ReordenarCamposCustomizadosUseCase reordenar;
    private final AlterarSituacaoDoCampoUseCase alterarSituacao;

    CampoCustomizadoController(
            ListarCamposCustomizadosUseCase listar,
            ListarCamposParaGestaoUseCase listarParaGestao,
            CriarCampoCustomizadoUseCase criar,
            EditarCampoCustomizadoUseCase editar,
            ReordenarCamposCustomizadosUseCase reordenar,
            AlterarSituacaoDoCampoUseCase alterarSituacao) {
        this.listar = listar;
        this.listarParaGestao = listarParaGestao;
        this.criar = criar;
        this.editar = editar;
        this.reordenar = reordenar;
        this.alterarSituacao = alterarSituacao;
    }

    @Operation(
            summary = "Listar campos customizados",
            description = "Retorna os campos ativos na ordem em que a ficha de lead deve exibi-los.",
            responses = @ApiResponse(responseCode = "200", description = "Metadados dos campos."))
    @GetMapping
    List<CampoCustomizadoResposta> listar() {
        return listar.executar().stream().map(CampoCustomizadoResposta::de).toList();
    }

    @Operation(
            summary = "Listar campos para gestão",
            description = "Inclui os desativados. Exige acesso de leitura às Configurações gerais.")
    @GetMapping("/gestao")
    List<CampoDaGestaoResposta> listarParaGestao() {
        return listarParaGestao.executar().stream().map(CampoDaGestaoResposta::de).toList();
    }

    @Operation(
            summary = "Criar campo da ficha",
            description = "A chave é gerada a partir do rótulo e não muda depois.",
            responses = {
                @ApiResponse(responseCode = "201", description = "Campo criado."),
                @ApiResponse(responseCode = "400", description = "Rótulo, tipo ou opções inválidos."),
                @ApiResponse(responseCode = "409", description = "Já existe um campo com este nome.")
            })
    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    CampoDaGestaoResposta criar(@Valid @RequestBody CampoRequisicao requisicao) {
        return CampoDaGestaoResposta.de(criar.executar(requisicao.paraDefinicao()));
    }

    @Operation(
            summary = "Editar campo da ficha",
            description = "O tipo só muda enquanto nenhum cliente tiver o campo preenchido.",
            responses = {
                @ApiResponse(responseCode = "200", description = "Campo atualizado."),
                @ApiResponse(responseCode = "404", description = "Campo não cadastrado."),
                @ApiResponse(responseCode = "409", description = "Nome repetido ou tipo que não pode mudar.")
            })
    @PutMapping("/{chave}")
    CampoDaGestaoResposta editar(@PathVariable String chave, @Valid @RequestBody CampoRequisicao requisicao) {
        return CampoDaGestaoResposta.de(editar.executar(chave, requisicao.paraDefinicao()));
    }

    @Operation(
            summary = "Reordenar campos da ficha",
            description = "Recebe todas as chaves ativas na nova ordem.",
            responses = {
                @ApiResponse(responseCode = "204", description = "Ordem gravada."),
                @ApiResponse(responseCode = "409", description = "A lista enviada não bate com os campos ativos.")
            })
    @PutMapping("/ordem")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void reordenar(@Valid @RequestBody OrdemRequisicao requisicao) {
        reordenar.executar(requisicao.chaves());
    }

    @Operation(
            summary = "Desativar ou reativar campo",
            description = "Desativado some da ficha e do filtro; o valor gravado nos clientes permanece.",
            responses = {
                @ApiResponse(responseCode = "200", description = "Situação atualizada."),
                @ApiResponse(responseCode = "404", description = "Campo não cadastrado."),
                @ApiResponse(responseCode = "409", description = "Data de nascimento com aniversário ligado.")
            })
    @PutMapping("/{chave}/ativo")
    CampoDaGestaoResposta alterarSituacao(
            @PathVariable String chave, @Valid @RequestBody SituacaoRequisicao requisicao) {
        return CampoDaGestaoResposta.de(alterarSituacao.executar(chave, requisicao.ativo()));
    }

    @ExceptionHandler(CampoCustomizadoRecusadoException.class)
    ProblemDetail aoRecusar(CampoCustomizadoRecusadoException erro) {
        HttpStatus status = switch (erro.motivo()) {
            case CAMPO_INVALIDO -> HttpStatus.BAD_REQUEST;
            case CAMPO_NAO_ENCONTRADO -> HttpStatus.NOT_FOUND;
            case CAMPO_JA_EXISTE, CAMPO_DESATIVADO_JA_EXISTE, TIPO_RESERVADO, TIPO_COM_DADOS,
                    ANIVERSARIO_LIGADO, ORDEM_DESATUALIZADA -> HttpStatus.CONFLICT;
        };
        ProblemDetail problema = ProblemDetail.forStatusAndDetail(status, erro.getMessage());
        problema.setTitle("Campo da ficha recusado");
        problema.setProperty("codigo", erro.motivo().name());
        return problema;
    }

    record CampoRequisicao(
            @NotBlank @Size(max = 120) String rotulo,
            @NotNull TipoCampoCustomizado tipo,
            @Schema(description = "Obrigatório quando o tipo é LISTA.") List<String> opcoes,
            boolean obrigatorio,
            boolean filtravel) {

        DefinicaoDeCampo paraDefinicao() {
            return new DefinicaoDeCampo(rotulo, tipo, opcoes, obrigatorio, filtravel);
        }
    }

    record OrdemRequisicao(@NotNull List<@NotBlank String> chaves) {}

    record SituacaoRequisicao(@NotNull Boolean ativo) {}

    record CampoDaGestaoResposta(
            String chave,
            String rotulo,
            TipoCampoCustomizado tipo,
            List<String> opcoes,
            boolean obrigatorio,
            boolean filtravel,
            short ordem,
            boolean ativo,
            @Schema(description = "Data de nascimento com o aniversário ligado: não pode ser desativada.")
                    boolean desativacaoBloqueada) {

        static CampoDaGestaoResposta de(CampoNaGestao item) {
            CampoCustomizado campo = item.cadastrado().campo();
            return new CampoDaGestaoResposta(
                    campo.chave(), campo.rotulo(), campo.tipo(), campo.opcoes(), campo.obrigatorio(),
                    campo.filtravel(), campo.ordem(), item.cadastrado().ativo(), item.desativacaoBloqueada());
        }
    }

    record CampoCustomizadoResposta(
            @Schema(description = "Chave usada em dadosCustomizados.", example = "segmento") String chave,
            @Schema(description = "Rótulo apresentado ao usuário.", example = "Segmento") String rotulo,
            @Schema(description = "Tipo que determina o componente e a validação.") TipoCampoCustomizado tipo,
            @Schema(description = "Valores aceitos quando o tipo possui opções fechadas.") List<String> opcoes,
            @Schema(description = "Indica se o preenchimento é obrigatório.") boolean obrigatorio,
            @Schema(description = "Indica se o campo pode ser usado no filtro modular.") boolean filtravel,
            @Schema(description = "Posição de exibição.", example = "1") short ordem) {

        static CampoCustomizadoResposta de(CampoCustomizado campo) {
            return new CampoCustomizadoResposta(
                    campo.chave(), campo.rotulo(), campo.tipo(), campo.opcoes(), campo.obrigatorio(),
                    campo.filtravel(), campo.ordem());
        }
    }
}
