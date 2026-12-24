package com.synapse.crm.catalogo.interfaces;

import java.net.URI;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

import com.fasterxml.jackson.annotation.JsonInclude;
import io.swagger.v3.oas.annotations.Operation;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.synapse.crm.catalogo.application.FalhaDoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo.Motivo;
import com.synapse.crm.catalogo.application.exportacao.ConsultarExportacaoUseCase;
import com.synapse.crm.catalogo.application.exportacao.ConsultarExportacaoUseCase.Situacao;
import com.synapse.crm.catalogo.application.exportacao.Exportacao;
import com.synapse.crm.catalogo.application.exportacao.SolicitarExportacaoUseCase;
import com.synapse.crm.catalogo.application.exportacao.SolicitarExportacaoUseCase.PedidoDeFiltro;
import com.synapse.crm.catalogo.domain.planilha.FormatoDePlanilha;

/**
 * Exportacao sempre assincrona (desenho, secao 3.5): {@code POST} → 202; {@code GET /{id}} →
 * {@code {id, status, total, processadas, url?, erro?}} (forma combinada com a frente D).
 */
@RestController
@RequestMapping("/api/v1/automacao/produtos/exportacoes")
class ExportacoesController {

    private final SolicitarExportacaoUseCase solicitar;
    private final ConsultarExportacaoUseCase consultar;

    ExportacoesController(SolicitarExportacaoUseCase solicitar, ConsultarExportacaoUseCase consultar) {
        this.solicitar = solicitar;
        this.consultar = consultar;
    }

    record PedidoDeExportacao(String formato, PedidoDeFiltro filtro) {}

    @JsonInclude(JsonInclude.Include.NON_NULL)
    record SituacaoResposta(UUID id, String status, Integer total, int processadas, URI url, String erro) {}

    @Operation(summary = "Pede uma exportação do catálogo", description = "Enfileira a geração de um CSV ou XLSX com os produtos que casam com o filtro da lista. Responde 202; há no máximo uma exportação em andamento por pessoa.")
    @PostMapping
    ResponseEntity<SituacaoResposta> solicitar(@RequestBody PedidoDeExportacao pedido) {
        FormatoDePlanilha formato = formato(pedido == null ? null : pedido.formato());
        PedidoDeFiltro filtro = pedido.filtro() == null ? new PedidoDeFiltro(null, null, null, Map.of())
                : pedido.filtro();
        UUID id = solicitar.executar(formato, filtro);
        return ResponseEntity.accepted()
                .location(URI.create("/api/v1/automacao/produtos/exportacoes/" + id))
                .body(new SituacaoResposta(id, Exportacao.PENDENTE, null, 0, null, null));
    }

    @Operation(summary = "Situação de uma exportação", description = "Progresso da exportação e, quando concluída, o link temporário de download. Só quem pediu a exportação a enxerga.")
    @GetMapping("/{id}")
    SituacaoResposta situacao(@PathVariable UUID id) {
        Situacao s = consultar.executar(id);
        return new SituacaoResposta(s.id(), s.status(), s.total(), s.processadas(), s.url().orElse(null),
                s.erro().orElse(null));
    }

    private static FormatoDePlanilha formato(String texto) {
        if (texto != null) {
            for (FormatoDePlanilha formato : FormatoDePlanilha.values()) {
                if (formato.name().equals(texto.strip().toUpperCase(Locale.ROOT))) {
                    return formato;
                }
            }
        }
        throw new FalhaDoCatalogo(Motivo.ENTRADA_INVALIDA, "Escolha o formato: XLSX ou CSV.", Map.of());
    }
}
