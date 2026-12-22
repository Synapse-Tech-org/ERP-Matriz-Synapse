package com.synapse.crm.catalogo.application.importacao;

import java.io.InputStream;
import java.util.List;
import java.util.UUID;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;

import com.synapse.crm.catalogo.application.AcessoAoCatalogo;
import com.synapse.crm.catalogo.application.ArmazenamentoDoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo.Motivo;
import com.synapse.crm.catalogo.application.LimitesDoCatalogo;
import com.synapse.crm.catalogo.application.ProtecoesDoCatalogo;
import com.synapse.crm.catalogo.application.planilha.ArquivoTemporario;
import com.synapse.crm.catalogo.application.planilha.LeitorDePlanilhas;
import com.synapse.crm.catalogo.domain.StatusDaImportacao;
import com.synapse.crm.catalogo.domain.planilha.FonteDaImportacao;
import com.synapse.crm.catalogo.domain.planilha.FormatoDePlanilha;
import com.synapse.crm.sharedkernel.identidade.UsuarioContext;

/**
 * Passo 1 da importacao (desenho, secao 5.1): recebe {@code .xlsx}/{@code .csv} de ate 20 MB, confirma o tipo
 * pelo conteudo e guarda em {@code importacoes/<id>/arquivo}. Tambem e a entrada do CSV baixado do Google
 * Sheets ({@link ImportarDoGoogleSheetsUseCase}).
 */
@Service
public class EnviarPlanilhaUseCase {

    static final int MAXIMO_NOME_DO_ARQUIVO = 200;

    private final ArmazenamentoDoCatalogo armazenamento;
    private final LeitorDePlanilhas leitor;
    private final ImportacoesRepositorio importacoes;
    private final LimitesDoCatalogo limites;
    private final ProtecoesDoCatalogo protecoes;
    private final UsuarioContext usuario;

    public EnviarPlanilhaUseCase(ArmazenamentoDoCatalogo armazenamento, LeitorDePlanilhas leitor,
            ImportacoesRepositorio importacoes, LimitesDoCatalogo limites, ProtecoesDoCatalogo protecoes,
            UsuarioContext usuario) {
        this.protecoes = protecoes;
        this.armazenamento = armazenamento;
        this.leitor = leitor;
        this.importacoes = importacoes;
        this.limites = limites;
        this.usuario = usuario;
    }

    /**
     * @param tamanhoDeclarado tamanho que o multipart informou; acima do limite recusa sem ler
     * @param nomeOriginal nome do arquivo no computador do usuario: so a extensao conta; nunca vai para log
     */
    @PreAuthorize(AcessoAoCatalogo.ESCREVER)
    public ImportacaoCriada executar(InputStream conteudo, long tamanhoDeclarado, String nomeOriginal) {
        long maximo = limites.importacao().tamanhoMaximo().toBytes();
        if (tamanhoDeclarado > maximo) {
            throw new FalhaDoCatalogo(Motivo.ARQUIVO_GRANDE_DEMAIS);
        }
        exigirVaga();
        try (ArquivoTemporario arquivo = ArquivoTemporario.copiar(conteudo, maximo)) {
            if (arquivo.tamanho() == 0) {
                throw new FalhaDoCatalogo(Motivo.PLANILHA_INVALIDA, "O arquivo está vazio.", java.util.Map.of());
            }
            FormatoDePlanilha formato = leitor.identificar(arquivo.caminho(), nomeOriginal == null ? "" : nomeOriginal);
            FonteDaImportacao fonte = formato == FormatoDePlanilha.XLSX ? FonteDaImportacao.XLSX : FonteDaImportacao.CSV;
            return guardar(arquivo, fonte, formato, nomeCurto(nomeOriginal));
        }
    }

    /**
     * Teto de importacoes {@code ENVIADA}/{@code ANALISADA} por pessoa (409), conferido antes de ler ou baixar: cada
     * uma guarda um arquivo de ate 20 MB no storage ate ser processada, cancelada ou expirar.
     */
    void exigirVaga() {
        if (importacoes.abertasDe(usuario.atual().id()) >= protecoes.importacoesAbertasPorUsuario()) {
            throw new FalhaDoCatalogo(Motivo.IMPORTACOES_ABERTAS);
        }
    }

    /** CSV baixado do Google: o conteudo tambem passa pela identificacao (texto de verdade, sem binario). */
    ImportacaoCriada guardarCsvDoGoogle(ArquivoTemporario arquivo) {
        if (arquivo.tamanho() == 0
                || leitor.identificar(arquivo.caminho(), "google-sheets.csv") != FormatoDePlanilha.CSV) {
            throw new FalhaDoCatalogo(Motivo.PLANILHA_INVALIDA);
        }
        return guardar(arquivo, FonteDaImportacao.GOOGLE_SHEETS, FormatoDePlanilha.CSV, null);
    }

    private ImportacaoCriada guardar(ArquivoTemporario arquivo, FonteDaImportacao fonte, FormatoDePlanilha formato,
            String nomeArquivo) {
        List<String> abas = leitor.abas(arquivo.caminho(), formato);
        UUID id = UUID.randomUUID();
        String objeto = "importacoes/" + id + "/arquivo";
        armazenamento.salvar(arquivo.abrir(), arquivo.tamanho(), objeto, formato.contentType());
        importacoes.criar(id, fonte, nomeArquivo, objeto, usuario.atual().id());
        return new ImportacaoCriada(id, StatusDaImportacao.ENVIADA, fonte, abas);
    }

    private static String nomeCurto(String nome) {
        if (nome == null || nome.isBlank()) {
            return null;
        }
        String limpo = nome.strip();
        return limpo.length() <= MAXIMO_NOME_DO_ARQUIVO ? limpo : limpo.substring(0, MAXIMO_NOME_DO_ARQUIVO);
    }
}
