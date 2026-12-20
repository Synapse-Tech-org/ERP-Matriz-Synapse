package com.synapse.crm.catalogo.application.foto;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.io.ByteArrayInputStream;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.util.unit.DataSize;

import com.synapse.crm.catalogo.application.ArmazenamentoDoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo.Motivo;
import com.synapse.crm.catalogo.application.LimitesDoCatalogo;
import com.synapse.crm.catalogo.application.foto.GeradorDeMiniaturas.Miniaturas;
import com.synapse.crm.catalogo.application.foto.ImagensDoProdutoRepositorio.Conclusao;
import com.synapse.crm.catalogo.domain.StatusDaImagem;

/** Cada desfecho do worker vira estado na linha, sem lancar: recusa, storage fora, descarte e erro inesperado. */
class ProcessarImagemDoProdutoTest {

    private static final Duration ESPERA = Duration.ofSeconds(10);

    private final ImagensDoProdutoRepositorio imagens = mock(ImagensDoProdutoRepositorio.class);
    private final ArmazenamentoDoCatalogo armazenamento = mock(ArmazenamentoDoCatalogo.class);
    private final GeradorDeMiniaturas gerador = mock(GeradorDeMiniaturas.class);
    private final ProcessarImagemDoProduto worker =
            new ProcessarImagemDoProduto(imagens, armazenamento, gerador, limites(), parametros());
    private final ImagemDoProduto imagem = new ImagemDoProduto(UUID.randomUUID(), UUID.randomUUID(), "orig",
            StatusDaImagem.PROCESSANDO, false, Map.of(), null, null, "image/png", null, 3, Instant.now());

    @Test
    @DisplayName("sucesso: grava p/m/g e conclui com as chaves gravadas")
    void sucesso() {
        original(new byte[] {1, 2, 3});
        when(gerador.gerar(any(), eq("image/png"))).thenReturn(miniaturas());
        when(imagens.concluir(eq(imagem.id()), anyMap(), eq(40), eq(30))).thenReturn(Conclusao.PRINCIPAL);

        worker.processar(imagem);

        verify(armazenamento).salvar(any(), eq(1L), eq(chave("p")), eq("image/webp"));
        verify(imagens).concluir(imagem.id(), Map.of("p", chave("p"), "g", chave("g")), 40, 30);
        verify(armazenamento, never()).remover(anyString());
    }

    @Test
    @DisplayName("descartada (outra imagem ja venceu): remove as variantes recem-gravadas")
    void descartada() {
        original(new byte[] {1});
        when(gerador.gerar(any(), any())).thenReturn(miniaturas());
        when(imagens.concluir(any(), anyMap(), anyInt(), anyInt())).thenReturn(Conclusao.DESCARTADA);

        worker.processar(imagem);

        verify(armazenamento).remover(chave("p"));
        verify(armazenamento).remover(chave("g"));
    }

    @Test
    @DisplayName("conteudo recusado: RECUSADA com o motivo e todos os objetos removidos")
    void recusada() {
        original(new byte[] {1});
        when(gerador.gerar(any(), any()))
                .thenThrow(new ImagemRecusadaException(ImagemRecusadaException.CONTEUDO_INVALIDO));
        when(imagens.recusar(imagem.id(), ImagemRecusadaException.CONTEUDO_INVALIDO)).thenReturn(true);

        worker.processar(imagem);

        verify(armazenamento).remover(ChavesDaImagem.original(imagem.produtoId(), imagem.id()));
        verify(armazenamento).remover(chave("g"));
        verify(armazenamento).remover(ChavesDaImagem.variante(imagem.produtoId(), imagem.id(), "p", "jpg"));
        verify(imagens, never()).adiar(any(), any(), anyBoolean());
    }

    @Test
    @DisplayName("original acima do limite: RECUSADA por tamanho, sem chamar o gerador")
    void originalGrandeDemais() {
        original(new byte[1025]);
        when(imagens.recusar(any(), any())).thenReturn(true);

        worker.processar(imagem);

        verify(imagens).recusar(imagem.id(), ImagemRecusadaException.GRANDE_DEMAIS);
        verify(gerador, never()).gerar(any(), any());
    }

    @Test
    @DisplayName("original sumiu do storage: RECUSADA pedindo novo envio")
    void originalSumiu() {
        when(armazenamento.abrir(any())).thenThrow(new FalhaDoCatalogo(Motivo.NAO_ENCONTRADO));

        worker.processar(imagem);

        verify(imagens).recusar(imagem.id(), ProcessarImagemDoProduto.ORIGINAL_SUMIU);
    }

    @Test
    @DisplayName("storage fora: adia sem gastar tentativa")
    void storageFora() {
        when(armazenamento.abrir(any())).thenThrow(new FalhaDoCatalogo(Motivo.STORAGE_INDISPONIVEL));

        worker.processar(imagem);

        verify(imagens).adiar(imagem.id(), ESPERA, true);
        verify(imagens, never()).recusar(any(), any());
    }

    @Test
    @DisplayName("erro inesperado: adia com espera crescente e a tentativa conta")
    void erroInesperado() {
        original(new byte[] {1});
        when(gerador.gerar(any(), any())).thenThrow(new IllegalStateException("codec"));

        worker.processar(imagem);

        verify(imagens).adiar(imagem.id(), ESPERA.multipliedBy(3), false);
        verify(armazenamento, never()).salvar(any(), anyLong(), anyString(), anyString());
    }

    private void original(byte[] bytes) {
        when(armazenamento.abrir("orig")).thenReturn(new ByteArrayInputStream(bytes));
    }

    private String chave(String variante) {
        return ChavesDaImagem.variante(imagem.produtoId(), imagem.id(), variante, "webp");
    }

    private static Miniaturas miniaturas() {
        return new Miniaturas(40, 30, "image/webp", "webp", Map.of("p", new byte[] {9}, "g", new byte[] {8, 7}));
    }

    private static ParametrosDasImagens parametros() {
        return new ParametrosDasImagens(4, Duration.ofMinutes(2), 5, ESPERA, Duration.ofHours(1), Duration.ofHours(1),
                Duration.ofDays(30), 50, Map.of("p", 96, "g", 1080), 0.85f, 2, 16);
    }

    private static LimitesDoCatalogo limites() {
        var faixa = new LimitesDoCatalogo.Faixa(10, 100);
        return new LimitesDoCatalogo(10, faixa, faixa, faixa, 10,
                new LimitesDoCatalogo.Importacao(DataSize.ofMegabytes(5), 10, 10, DataSize.ofMegabytes(50), 10),
                new LimitesDoCatalogo.Foto(DataSize.ofKilobytes(1), List.of("image/png"), 1000, 100),
                new LimitesDoCatalogo.UrlDeLeitura(Duration.ofMinutes(10), Duration.ofHours(1), Duration.ofMinutes(5)),
                Duration.ofMinutes(10));
    }
}
