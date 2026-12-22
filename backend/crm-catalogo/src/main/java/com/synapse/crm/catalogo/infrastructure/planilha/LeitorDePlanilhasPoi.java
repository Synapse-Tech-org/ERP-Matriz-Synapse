package com.synapse.crm.catalogo.infrastructure.planilha;

import java.io.BufferedInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.Set;
import java.util.function.Predicate;

import org.apache.tika.Tika;
import org.springframework.stereotype.Component;

import com.synapse.crm.catalogo.application.LimitesDoCatalogo;
import com.synapse.crm.catalogo.application.planilha.LeitorDePlanilhas;
import com.synapse.crm.catalogo.domain.planilha.FormatoDePlanilha;
import com.synapse.crm.catalogo.domain.planilha.LinhaDaPlanilha;

/**
 * Adaptador de leitura: Tika confirma o tipo pelo conteudo, a inspecao do pacote barra macro e zip bomb, e a
 * leitura vai para {@link LeitorXlsx} (SAX) ou {@link LeitorCsv}. Limites de {@code synapse.catalogo.importacao}.
 */
@Component
class LeitorDePlanilhasPoi implements LeitorDePlanilhas {

    /** O que o Tika so com {@code tika-core} diz de um .xlsx: o tipo OOXML generico ou zip. */
    private static final Set<String> TIPOS_ZIP = Set.of("application/x-tika-ooxml", "application/zip",
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");

    private final Tika tika = new Tika();
    private final LimitesDoCatalogo limites;

    LeitorDePlanilhasPoi(LimitesDoCatalogo limites) {
        this.limites = limites;
    }

    @Override
    public FormatoDePlanilha identificar(Path arquivo, String nomeOriginal) {
        String nome = nomeOriginal.toLowerCase(Locale.ROOT).strip();
        String tipo = detectar(arquivo);
        if (nome.endsWith(".xlsx") && TIPOS_ZIP.contains(tipo)) {
            new InspecaoDoPacoteXlsx(limites.importacao().descompactado().toBytes()).inspecionar(arquivo);
            return FormatoDePlanilha.XLSX;
        }
        if (nome.endsWith(".csv") && tipo.startsWith("text/") && LeitorCsv.pareceTexto(arquivo)) {
            return FormatoDePlanilha.CSV;
        }
        throw FalhasDePlanilha.tipo();
    }

    @Override
    public List<String> abas(Path arquivo, FormatoDePlanilha formato) {
        return formato == FormatoDePlanilha.XLSX ? LeitorXlsx.abas(arquivo) : List.of();
    }

    @Override
    public void percorrer(Path arquivo, FormatoDePlanilha formato, Optional<String> aba,
            Predicate<LinhaDaPlanilha> consumidor) {
        ColetorDeLinhas coletor = new ColetorDeLinhas(consumidor, limites.importacao().linhas(),
                limites.importacao().colunas());
        if (formato == FormatoDePlanilha.XLSX) {
            LeitorXlsx.percorrer(arquivo, aba, coletor);
        } else {
            LeitorCsv.percorrer(arquivo, coletor);
        }
    }

    /** So pelo conteudo: o nome nao entra na deteccao (um .exe renomeado continua .exe). */
    private String detectar(Path arquivo) {
        try (InputStream in = new BufferedInputStream(Files.newInputStream(arquivo))) {
            return tika.detect(in);
        } catch (IOException e) {
            throw FalhasDePlanilha.ilegivel();
        }
    }
}
