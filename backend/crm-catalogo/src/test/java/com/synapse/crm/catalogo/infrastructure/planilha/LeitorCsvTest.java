package com.synapse.crm.catalogo.infrastructure.planilha;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.io.IOException;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import com.synapse.crm.catalogo.application.FalhaDoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo.Motivo;
import com.synapse.crm.catalogo.domain.planilha.FormatoDePlanilha;
import com.synapse.crm.catalogo.domain.planilha.LinhaDaPlanilha;

class LeitorCsvTest {

    private static final byte[] BOM = {(byte) 0xEF, (byte) 0xBB, (byte) 0xBF};

    @TempDir
    Path pasta;

    @Test
    void separadorPontoEVirgula() throws IOException {
        List<LinhaDaPlanilha> linhas = ler(gravar("Nome;Preço\nVidro, 8mm;12,90\n", StandardCharsets.UTF_8, false));

        assertThat(linhas).extracting(LinhaDaPlanilha::celulas)
                .containsExactly(List.of("Nome", "Preço"), List.of("Vidro, 8mm", "12,90"));
    }

    @Test
    void separadorVirgula() throws IOException {
        List<LinhaDaPlanilha> linhas = ler(gravar("Nome,Preço,Estoque\n\"Box; vidro\",12.90,3\n",
                StandardCharsets.UTF_8, false));

        assertThat(linhas.get(1).celulas()).containsExactly("Box; vidro", "12.90", "3");
    }

    @Test
    void empateFicaComPontoEVirgula() {
        assertThat(LeitorCsv.separador("a")).isEqualTo(';');
        assertThat(LeitorCsv.separador("\"a,b\";c")).isEqualTo(';');
        assertThat(LeitorCsv.separador("a,b;c,d")).isEqualTo(',');
    }

    @Test
    void utf8ComBom() throws IOException {
        Path arquivo = gravar("Descrição;Ação\nPão;Sim\n", StandardCharsets.UTF_8, true);

        assertThat(LeitorCsv.detectar(arquivo).codificacao()).isEqualTo(StandardCharsets.UTF_8);
        assertThat(ler(arquivo).get(0).celulas()).containsExactly("Descrição", "Ação");
    }

    @Test
    void utf8SemBom() throws IOException {
        Path arquivo = gravar("Descrição;Ação\nPão;Sim\n", StandardCharsets.UTF_8, false);

        assertThat(LeitorCsv.detectar(arquivo).pularBom()).isFalse();
        assertThat(ler(arquivo).get(1).celulas()).containsExactly("Pão", "Sim");
    }

    @Test
    void windows1252QuandoNaoEUtf8Valido() throws IOException {
        Path arquivo = gravar("Descrição;Preço\nCoração €;12,90\n", Charset.forName("windows-1252"), false);

        assertThat(LeitorCsv.detectar(arquivo).codificacao()).isEqualTo(LeitorCsv.WINDOWS_1252);
        assertThat(ler(arquivo).get(1).celulas()).containsExactly("Coração €", "12,90");
    }

    @Test
    void utf8CortadoNoFimDaAmostraContinuaUtf8() {
        byte[] amostra = "ação".getBytes(StandardCharsets.UTF_8);
        byte[] cortada = java.util.Arrays.copyOf(amostra, amostra.length - 1);

        assertThat(LeitorCsv.utf8Estrito(cortada)).isTrue();
        assertThat(LeitorCsv.utf8Estrito(new byte[] {(byte) 0xE7, 'a'})).isFalse();
    }

    @Test
    void aspasComQuebraDeLinhaDentroDaCelula() throws IOException {
        List<LinhaDaPlanilha> linhas = ler(gravar("Nome;Descrição\r\nVidro;\"linha 1\r\nlinha 2; com \"\"aspas\"\"\"\r\n"
                + "\r\nBox;ok\r\n", StandardCharsets.UTF_8, false));

        assertThat(linhas).hasSize(3);
        assertThat(linhas.get(1).celulas()).containsExactly("Vidro", "linha 1\r\nlinha 2; com \"aspas\"");
        assertThat(linhas.get(2).celulas()).containsExactly("Box", "ok");
    }

    @Test
    void recusaColunasAlemDoLimite() throws IOException {
        Path arquivo = gravar("a;b;c\n", StandardCharsets.UTF_8, false);

        assertThatThrownBy(() -> LeitorXlsxTest.leitor(50_000, 2).percorrer(arquivo, FormatoDePlanilha.CSV,
                Optional.empty(), l -> true)).isInstanceOfSatisfying(FalhaDoCatalogo.class,
                        f -> assertThat(f.motivo()).isEqualTo(Motivo.PLANILHA_INVALIDA));
    }

    @Test
    void identificaCsvERecusaBinario() throws IOException {
        Path csv = gravar("nome;codigo\n", StandardCharsets.UTF_8, false);
        Path binario = pasta.resolve("binario.csv");
        Files.write(binario, new byte[] {0x4D, 0x5A, 0, 0, 1, 2, 3});
        LeitorDePlanilhasPoi leitor = LeitorXlsxTest.leitor(50_000, 200);

        assertThat(leitor.identificar(csv, "lista.csv")).isEqualTo(FormatoDePlanilha.CSV);
        assertThatThrownBy(() -> leitor.identificar(binario, "binario.csv"))
                .isInstanceOfSatisfying(FalhaDoCatalogo.class, f -> assertThat(f.motivo()).isEqualTo(Motivo.TIPO_DE_ARQUIVO));
    }

    private Path gravar(String texto, Charset codificacao, boolean bom) throws IOException {
        Path arquivo = Files.createTempFile(pasta, "planilha", ".csv");
        byte[] corpo = texto.getBytes(codificacao);
        byte[] tudo = bom ? new byte[BOM.length + corpo.length] : corpo;
        if (bom) {
            System.arraycopy(BOM, 0, tudo, 0, BOM.length);
            System.arraycopy(corpo, 0, tudo, BOM.length, corpo.length);
        }
        Files.write(arquivo, tudo);
        return arquivo;
    }

    private static List<LinhaDaPlanilha> ler(Path arquivo) {
        List<LinhaDaPlanilha> linhas = new ArrayList<>();
        LeitorXlsxTest.leitor(50_000, 200).percorrer(arquivo, FormatoDePlanilha.CSV, Optional.empty(), linhas::add);
        return linhas;
    }
}
