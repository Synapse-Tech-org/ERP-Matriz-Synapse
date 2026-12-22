package com.synapse.crm.catalogo.infrastructure.planilha;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Optional;

import javax.xml.parsers.ParserConfigurationException;

import org.apache.poi.openxml4j.exceptions.OpenXML4JException;
import org.apache.poi.openxml4j.opc.OPCPackage;
import org.apache.poi.openxml4j.opc.PackageAccess;
import org.apache.poi.openxml4j.util.ZipSecureFile;
import org.apache.poi.ss.usermodel.Comment;
import org.apache.poi.ss.usermodel.DataFormatter;
import org.apache.poi.ss.util.CellReference;
import org.apache.poi.util.XMLHelper;
import org.apache.poi.xssf.eventusermodel.XSSFReader;
import org.apache.poi.xssf.eventusermodel.XSSFSheetXMLHandler;
import org.apache.poi.xssf.eventusermodel.XSSFSheetXMLHandler.SheetContentsHandler;
import org.apache.poi.xssf.model.SharedStrings;
import org.apache.poi.xssf.model.StylesTable;
import org.xml.sax.InputSource;
import org.xml.sax.SAXException;
import org.xml.sax.XMLReader;

import com.synapse.crm.catalogo.application.FalhaDoCatalogo;

/**
 * {@code .xlsx} em streaming (desenho, secao 5.2): {@code XSSFReader} + SAX {@code XSSFSheetXMLHandler}, strings
 * compartilhadas so leitura. Formula nunca e avaliada: o handler entrega o <b>valor em cache</b> gravado pelo
 * Excel ({@code formulasNotResults = false}); sem cache, a celula vem vazia. Macro nunca e lida (o pacote com
 * macro ja foi recusado na inspecao). Numero formatado em pt-BR ({@code 1234,5}) para a leitura de numero do
 * dominio nao confundir decimal com milhar.
 *
 * <p>Os limites de zip do POI sao globais da JVM: entrada de ate 100 MB e taxa minima 1:100. A soma
 * descompactada ja foi conferida por {@link InspecaoDoPacoteXlsx} antes de o POI abrir o arquivo.
 */
final class LeitorXlsx {

    private static final Locale PT_BR = Locale.forLanguageTag("pt-BR");

    static {
        ZipSecureFile.setMinInflateRatio(InspecaoDoPacoteXlsx.TAXA_MINIMA);
        ZipSecureFile.setMaxEntrySize(InspecaoDoPacoteXlsx.ENTRADA_MAXIMA);
    }

    private LeitorXlsx() {}

    static List<String> abas(Path arquivo) {
        try (OPCPackage pacote = OPCPackage.open(arquivo.toFile(), PackageAccess.READ)) {
            XSSFReader.SheetIterator folhas = (XSSFReader.SheetIterator) new XSSFReader(pacote).getSheetsData();
            List<String> abas = new ArrayList<>();
            while (folhas.hasNext()) {
                try (InputStream folha = folhas.next()) {
                    abas.add(folhas.getSheetName());
                }
            }
            return abas;
        } catch (IOException | OpenXML4JException | RuntimeException e) {
            throw FalhasDePlanilha.ilegivel();
        }
    }

    static void percorrer(Path arquivo, Optional<String> aba, ColetorDeLinhas coletor) {
        try (OPCPackage pacote = OPCPackage.open(arquivo.toFile(), PackageAccess.READ)) {
            XSSFReader leitor = new XSSFReader(pacote);
            leitor.setUseReadOnlySharedStringsTable(true);
            SharedStrings textos = leitor.getSharedStringsTable();
            StylesTable estilos = leitor.getStylesTable();
            XSSFReader.SheetIterator folhas = (XSSFReader.SheetIterator) leitor.getSheetsData();
            while (folhas.hasNext()) {
                try (InputStream folha = folhas.next()) {
                    if (aba.isEmpty() || aba.get().equals(folhas.getSheetName())) {
                        ler(folha, estilos, textos, coletor);
                        return;
                    }
                }
            }
            throw FalhasDePlanilha.abaInexistente();
        } catch (ColetorDeLinhas.Interrupcao interrupcao) {
            coletor.interrompido();
        } catch (FalhaDoCatalogo falha) {
            throw falha;
        } catch (IOException | OpenXML4JException | SAXException | ParserConfigurationException | RuntimeException e) {
            // O SAX pode embrulhar o que o handler lancou: o coletor sabe se foi parada, consumidor ou limite.
            if (coletor.interrompido()) {
                return;
            }
            throw FalhasDePlanilha.ilegivel();
        }
    }

    private static void ler(InputStream folha, StylesTable estilos, SharedStrings textos, ColetorDeLinhas coletor)
            throws IOException, SAXException, ParserConfigurationException {
        XMLReader xml = XMLHelper.newXMLReader();
        xml.setContentHandler(new XSSFSheetXMLHandler(estilos, null, textos, new Linhas(coletor),
                new DataFormatter(PT_BR), false));
        xml.parse(new InputSource(folha));
    }

    /** Monta cada linha com as celulas na posicao da coluna (lacunas viram texto vazio). */
    private static final class Linhas implements SheetContentsHandler {

        private final ColetorDeLinhas coletor;
        private final List<String> celulas = new ArrayList<>();
        private int proximaColuna;

        Linhas(ColetorDeLinhas coletor) {
            this.coletor = coletor;
        }

        @Override
        public void startRow(int linha) {
            celulas.clear();
            proximaColuna = 0;
        }

        @Override
        public void endRow(int linha) {
            coletor.entregar(linha + 1, List.copyOf(celulas));
        }

        @Override
        public void cell(String referencia, String valor, Comment comentario) {
            int coluna = referencia == null ? proximaColuna : new CellReference(referencia).getCol();
            proximaColuna = coluna + 1;
            if (valor == null || valor.isBlank()) {
                return;
            }
            coletor.exigirColuna(coluna);
            while (celulas.size() < coluna) {
                celulas.add("");
            }
            celulas.add(valor);
        }
    }
}
