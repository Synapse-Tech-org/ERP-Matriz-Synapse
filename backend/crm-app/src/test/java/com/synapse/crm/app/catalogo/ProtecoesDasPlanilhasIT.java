package com.synapse.crm.app.catalogo;

import static org.assertj.core.api.Assertions.assertThat;

import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.UUID;

import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;

import com.synapse.crm.app.seguranca.ApoioAutenticacao;

/**
 * Revisao de seguranca da E258: tetos contra abuso (409), retencao das importacoes e exportacao visivel so para
 * quem a pediu. Cada teto e violado de proposito; os jobs sao chamados como o agendador chamaria.
 */
class ProtecoesDasPlanilhasIT extends ApoioPlanilhasIT {

    private static final byte[] CSV = "nome\nVidro\n".getBytes(StandardCharsets.UTF_8);

    @Test
    @DisplayName("exportacao: a segunda em andamento da mesma pessoa e 409; concluida, libera; outra pessoa recebe 404")
    void exportacaoEmAndamentoEDeQuemPediu() {
        UUID id = exportar(gestor);

        ResponseEntity<String> segunda = post(gestor, EXPORTACOES, Map.of("formato", "CSV"));
        assertThat(segunda.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(ler(segunda).path("codigo").asText()).isEqualTo("CATALOGO_EXPORTACAO_EM_ANDAMENTO");
        assertThat(jdbc.queryForObject("SELECT count(*) FROM produto_exportacao", Integer.class)).isEqualTo(1);

        String subgestor = token(ApoioAutenticacao.EMAIL_SUBGESTOR, ApoioAutenticacao.SENHA_SUBGESTOR);
        ResponseEntity<String> alheia = get(subgestor, EXPORTACOES + "/" + id);
        assertThat(alheia.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
        JsonNode inexistente = ler(get(subgestor, EXPORTACOES + "/" + UUID.randomUUID()));
        assertThat(ler(alheia).path("codigo")).as("indistinguivel de um id que nao existe")
                .isEqualTo(inexistente.path("codigo"));
        assertThat(ler(alheia).path("detail")).isEqualTo(inexistente.path("detail"));
        assertThat(get(gestor, EXPORTACOES + "/" + id).getStatusCode()).isEqualTo(HttpStatus.OK);

        agendador.processarExportacao();
        assertThat(post(gestor, EXPORTACOES, Map.of("formato", "CSV")).getStatusCode())
                .isEqualTo(HttpStatus.ACCEPTED);
    }

    @Test
    @DisplayName("importacao: a 6a enviada e nao processada da mesma pessoa e 409; cancelar uma libera a vaga")
    void tetoDeImportacoesAbertas() {
        UUID primeira = enviada();
        for (int i = 0; i < 4; i++) {
            enviada();
        }

        ResponseEntity<String> sexta = enviar(gestor, CSV, "f.csv");
        assertThat(sexta.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(ler(sexta).path("codigo").asText()).isEqualTo("CATALOGO_IMPORTACOES_ABERTAS");
        assertThat(post(gestor, IMPORTACOES + "/google-sheets",
                Map.of("url", "https://docs.google.com/spreadsheets/d/abcdefghijklmnopqrstuvwxyz/edit"))
                .getStatusCode()).as("o link tambem respeita o teto, antes de baixar").isEqualTo(HttpStatus.CONFLICT);

        post(gestor, IMPORTACOES + "/" + primeira + "/cancelar", Map.of());
        assertThat(enviar(gestor, CSV, "g.csv").getStatusCode().value()).isEqualTo(201);
    }

    @Test
    @DisplayName("cancelar antes de processar remove o arquivo enviado do storage")
    void cancelarRemoveOArquivo() {
        UUID id = enviada();
        String objeto = objeto(id);
        assertThat(armazenamento.chaves()).contains(objeto);

        post(gestor, IMPORTACOES + "/" + id + "/cancelar", Map.of());

        assertThat(armazenamento.chaves()).doesNotContain(objeto);
    }

    @Test
    @DisplayName("limpeza: enviada ha mais de 24 h expira e perde o arquivo; a recente fica")
    void importacaoAbertaExpira() {
        UUID velha = enviada();
        UUID recente = enviada();
        String objetoVelho = objeto(velha);
        jdbc.update("UPDATE produto_importacao SET criado_em = now() - interval '25 hours' WHERE id = ?", velha);

        agendador.limparImportacoes();

        JsonNode expirada = ler(get(gestor, IMPORTACOES + "/" + velha));
        assertThat(expirada.path("status").asText()).isEqualTo("CANCELADA");
        assertThat(expirada.path("erro").asText()).isEqualTo("Importação expirada");
        assertThat(armazenamento.chaves()).doesNotContain(objetoVelho).contains(objeto(recente));
        assertThat(ler(get(gestor, IMPORTACOES + "/" + recente)).path("status").asText()).isEqualTo("ENVIADA");
    }

    @Test
    @DisplayName("limpeza: recusas de importacao encerrada ha mais de 30 dias sao apagadas; as recentes ficam")
    void recusasAntigasApagadas() {
        UUID antiga = encerradaComRecusa("CONCLUIDA", 31);
        UUID recente = encerradaComRecusa("CANCELADA", 1);

        agendador.limparImportacoes();

        assertThat(recusas(antiga)).isZero();
        assertThat(recusas(recente)).isEqualTo(1);
    }

    @Test
    @DisplayName("JSON malformado num corpo do catalogo: 400 ENTRADA_INVALIDA sem ecoar o corpo")
    void jsonMalformado() {
        HttpHeaders cabecalhos = new HttpHeaders();
        cabecalhos.setBearerAuth(gestor);
        cabecalhos.setContentType(MediaType.APPLICATION_JSON);

        ResponseEntity<String> resposta = http.exchange(EXPORTACOES, HttpMethod.POST,
                new HttpEntity<>("{\"formato\": [\"segredo-do-corpo\"", cabecalhos), String.class);

        assertThat(resposta.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(ler(resposta).path("codigo").asText()).isEqualTo("CATALOGO_ENTRADA_INVALIDA");
        assertThat(resposta.getBody()).doesNotContain("segredo-do-corpo");
    }

    private UUID exportar(String token) {
        ResponseEntity<String> resposta = post(token, EXPORTACOES, Map.of("formato", "CSV"));
        assertThat(resposta.getStatusCode()).as(resposta.getBody()).isEqualTo(HttpStatus.ACCEPTED);
        return UUID.fromString(ler(resposta).path("id").asText());
    }

    private UUID enviada() {
        ResponseEntity<String> resposta = enviar(gestor, CSV, "a.csv");
        assertThat(resposta.getStatusCode().value()).as(resposta.getBody()).isEqualTo(201);
        return UUID.fromString(ler(resposta).path("id").asText());
    }

    private String objeto(UUID importacao) {
        return jdbc.queryForObject("SELECT objeto FROM produto_importacao WHERE id = ?", String.class, importacao);
    }

    private UUID encerradaComRecusa(String status, int diasAtras) {
        UUID id = UUID.randomUUID();
        jdbc.update("INSERT INTO produto_importacao (id, status, fonte, objeto, criado_por, concluida_em)"
                + " VALUES (?, ?, 'CSV', 'importacoes/x/arquivo', gen_random_uuid(), now() - make_interval(days => ?))",
                id, status, diasAtras);
        jdbc.update("INSERT INTO produto_importacao_recusa (importacao_id, linha, motivo, celulas)"
                + " VALUES (?, 2, 'Nome: obrigatório', '[\"\"]'::jsonb)", id);
        return id;
    }

    private int recusas(UUID importacao) {
        return jdbc.queryForObject("SELECT count(*) FROM produto_importacao_recusa WHERE importacao_id = ?",
                Integer.class, importacao);
    }
}
