package com.synapse.crm.catalogo.interfaces;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.net.URI;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import jakarta.servlet.http.HttpServletResponse;

import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo.Motivo;
import com.synapse.crm.catalogo.application.importacao.AnalisarImportacaoUseCase;
import com.synapse.crm.catalogo.application.importacao.BaixarRecusasUseCase;
import com.synapse.crm.catalogo.application.importacao.CancelarImportacaoUseCase;
import com.synapse.crm.catalogo.application.importacao.ConsultarImportacaoUseCase;
import com.synapse.crm.catalogo.application.importacao.ConsultarImportacaoUseCase.Progresso;
import com.synapse.crm.catalogo.application.importacao.EnviarPlanilhaUseCase;
import com.synapse.crm.catalogo.application.importacao.Importacao;
import com.synapse.crm.catalogo.application.importacao.ImportacaoCriada;
import com.synapse.crm.catalogo.application.importacao.ImportarDoGoogleSheetsUseCase;
import com.synapse.crm.catalogo.application.importacao.IniciarImportacaoUseCase;
import com.synapse.crm.catalogo.application.importacao.PreverImportacaoUseCase;
import com.synapse.crm.catalogo.application.importacao.PreverImportacaoUseCase.LinhaDaPrevia;
import com.synapse.crm.catalogo.domain.ModoDeImportacao;
import com.synapse.crm.catalogo.domain.StatusDaImportacao;
import com.synapse.crm.catalogo.domain.planilha.ErroDeCelula;
import com.synapse.crm.catalogo.domain.planilha.MapeamentoDaImportacao.Destino;

/**
 * Importacao de planilha (desenho, secao 5.1, com o formato de previa combinado com a frente D — "Desvios
 * registrados"). A permissao fica no {@code @PreAuthorize} de cada caso de uso.
 */
@RestController
@RequestMapping("/api/v1/automacao/produtos/importacoes")
class ImportacoesController {

    static final String BASE = "/api/v1/automacao/produtos/importacoes/";

    private final EnviarPlanilhaUseCase enviar;
    private final ImportarDoGoogleSheetsUseCase googleSheets;
    private final AnalisarImportacaoUseCase analisar;
    private final PreverImportacaoUseCase prever;
    private final IniciarImportacaoUseCase iniciar;
    private final ConsultarImportacaoUseCase consultar;
    private final CancelarImportacaoUseCase cancelar;
    private final BaixarRecusasUseCase recusadas;

    ImportacoesController(EnviarPlanilhaUseCase enviar, ImportarDoGoogleSheetsUseCase googleSheets,
            AnalisarImportacaoUseCase analisar, PreverImportacaoUseCase prever, IniciarImportacaoUseCase iniciar,
            ConsultarImportacaoUseCase consultar, CancelarImportacaoUseCase cancelar,
            BaixarRecusasUseCase recusadas) {
        this.enviar = enviar;
        this.googleSheets = googleSheets;
        this.analisar = analisar;
        this.prever = prever;
        this.iniciar = iniciar;
        this.consultar = consultar;
        this.cancelar = cancelar;
        this.recusadas = recusadas;
    }

    record PedidoDoGoogleSheets(String url) {}

    record PedidoDeAnalise(String aba) {}

    record PedidoDePrevia(List<Destino> mapeamento, ModoDeImportacao modo) {}

    record Previa(List<LinhaDaPreviaResposta> linhas) {}

    record LinhaDaPreviaResposta(int linha, List<String> celulas, List<ErroResposta> erros) {}

    /** Sem {@code indice} nem {@code coluna}: o erro vale para a linha inteira. */
    @JsonInclude(JsonInclude.Include.NON_NULL)
    record ErroResposta(Integer indice, String coluna, String motivo) {}

    record Iniciada(UUID id, StatusDaImportacao status) {}

    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    ResponseEntity<ImportacaoCriada> enviar(@RequestPart(name = "arquivo", required = false) MultipartFile arquivo) {
        if (arquivo == null) {
            throw new FalhaDoCatalogo(Motivo.ENTRADA_INVALIDA, "Envie o arquivo no campo \"arquivo\".", Map.of());
        }
        String nome = Optional.ofNullable(arquivo.getOriginalFilename()).orElse("");
        try (InputStream conteudo = arquivo.getInputStream()) {
            return criada(enviar.executar(conteudo, arquivo.getSize(), nome));
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    @PostMapping("/google-sheets")
    ResponseEntity<ImportacaoCriada> googleSheets(@RequestBody PedidoDoGoogleSheets pedido) {
        return criada(googleSheets.executar(pedido == null ? null : pedido.url()));
    }

    @PostMapping("/{id}/analise")
    AnalisarImportacaoUseCase.Analise analisar(@PathVariable UUID id,
            @RequestBody(required = false) PedidoDeAnalise pedido) {
        return analisar.executar(id, Optional.ofNullable(pedido).map(PedidoDeAnalise::aba).filter(a -> !a.isBlank()));
    }

    @PostMapping("/{id}/previa")
    Previa prever(@PathVariable UUID id, @RequestBody PedidoDePrevia pedido) {
        if (pedido == null || pedido.mapeamento() == null) {
            throw new FalhaDoCatalogo(Motivo.ENTRADA_INVALIDA, "Informe o mapeamento das colunas.", Map.of());
        }
        List<LinhaDaPrevia> linhas = prever.executar(id, pedido.mapeamento(), pedido.modo());
        return new Previa(linhas.stream().map(ImportacoesController::linha).toList());
    }

    @PostMapping("/{id}/processar")
    ResponseEntity<Iniciada> processar(@PathVariable UUID id) {
        return ResponseEntity.status(HttpStatus.ACCEPTED).body(new Iniciada(id, iniciar.executar(id)));
    }

    @GetMapping("/ativa")
    ResponseEntity<Progresso> ativa() {
        return consultar.ativa().map(ResponseEntity::ok).orElseGet(() -> ResponseEntity.noContent().build());
    }

    @GetMapping("/{id}")
    Progresso progresso(@PathVariable UUID id) {
        return consultar.executar(id);
    }

    @PostMapping("/{id}/cancelar")
    ResponseEntity<Progresso> cancelar(@PathVariable UUID id) {
        return ResponseEntity.status(HttpStatus.ACCEPTED).body(cancelar.executar(id));
    }

    /** Streaming direto na resposta: existencia e permissao conferidas antes do primeiro byte. */
    @GetMapping("/{id}/recusadas.csv")
    void recusadas(@PathVariable UUID id, HttpServletResponse resposta) throws IOException {
        Importacao importacao = recusadas.exigir(id);
        resposta.setContentType("text/csv; charset=UTF-8");
        resposta.setHeader(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"recusadas.csv\"");
        resposta.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
        recusadas.executar(importacao, resposta.getOutputStream());
        resposta.flushBuffer();
    }

    private static ResponseEntity<ImportacaoCriada> criada(ImportacaoCriada criada) {
        return ResponseEntity.created(URI.create(BASE + criada.id())).body(criada);
    }

    private static LinhaDaPreviaResposta linha(LinhaDaPrevia linha) {
        return new LinhaDaPreviaResposta(linha.linha(), linha.celulas(),
                linha.erros().stream().map(ImportacoesController::erro).toList());
    }

    private static ErroResposta erro(ErroDeCelula erro) {
        return new ErroResposta(erro.indice(), erro.coluna(), erro.motivo());
    }
}
