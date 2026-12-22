package com.synapse.crm.catalogo.application.importacao;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;

import com.synapse.crm.catalogo.application.AcessoAoCatalogo;
import com.synapse.crm.catalogo.application.LimitesDoCatalogo;
import com.synapse.crm.catalogo.application.planilha.ArquivoTemporario;

/**
 * {@code POST /importacoes/google-sheets}: valida o link, baixa o CSV da aba (secao 5.4) e segue como um envio
 * de CSV. O link nao e guardado nem logado. Nenhuma transacao fica aberta durante o download.
 */
@Service
public class ImportarDoGoogleSheetsUseCase {

    private final BaixadorDoGoogleSheets baixador;
    private final EnviarPlanilhaUseCase envio;
    private final LimitesDoCatalogo limites;

    public ImportarDoGoogleSheetsUseCase(BaixadorDoGoogleSheets baixador, EnviarPlanilhaUseCase envio,
            LimitesDoCatalogo limites) {
        this.baixador = baixador;
        this.envio = envio;
        this.limites = limites;
    }

    @PreAuthorize(AcessoAoCatalogo.ESCREVER)
    public ImportacaoCriada executar(String url) {
        LinkDoGoogleSheets link = LinkDoGoogleSheets.ler(url);
        envio.exigirVaga();
        try (ArquivoTemporario arquivo = ArquivoTemporario.criar()) {
            baixador.baixar(link, arquivo.caminho(), limites.importacao().tamanhoMaximo().toBytes());
            return envio.guardarCsvDoGoogle(arquivo);
        }
    }
}
