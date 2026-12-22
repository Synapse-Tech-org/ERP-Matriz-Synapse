package com.synapse.crm.catalogo.application.foto;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import com.synapse.crm.catalogo.application.ArmazenamentoDoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo.Motivo;
import com.synapse.crm.catalogo.application.LimitesDoCatalogo;
import com.synapse.crm.catalogo.application.foto.GeradorDeMiniaturas.Miniaturas;
import com.synapse.crm.catalogo.application.foto.ImagensDoProdutoRepositorio.Conclusao;

/**
 * Uma imagem reivindicada, do original as miniaturas, dentro do {@code catalogoImagensExecutor}. Nunca lanca: todo
 * desfecho vira estado na linha.
 *
 * <ul>
 *   <li>conteudo invalido → {@code RECUSADA} com motivo legivel e objetos removidos;
 *   <li>storage fora → adia sem gastar tentativa (a culpa nao e da imagem);
 *   <li>qualquer outro erro → adia com espera crescente; a tentativa ja foi gasta na reivindicacao e, esgotadas, a
 *       limpeza recusa.
 * </ul>
 *
 * <p>Logs so com ids e o tipo do erro: nunca chave assinada, nome de arquivo ou conteudo.
 */
@Component
public class ProcessarImagemDoProduto {

    static final String ORIGINAL_SUMIU = "O arquivo enviado não foi encontrado. Envie a foto de novo.";
    private static final Logger log = LoggerFactory.getLogger(ProcessarImagemDoProduto.class);

    private final ImagensDoProdutoRepositorio imagens;
    private final ArmazenamentoDoCatalogo armazenamento;
    private final GeradorDeMiniaturas gerador;
    private final LimitesDoCatalogo limites;
    private final ParametrosDasImagens parametros;

    public ProcessarImagemDoProduto(
            ImagensDoProdutoRepositorio imagens,
            ArmazenamentoDoCatalogo armazenamento,
            GeradorDeMiniaturas gerador,
            LimitesDoCatalogo limites,
            ParametrosDasImagens parametros) {
        this.imagens = imagens;
        this.armazenamento = armazenamento;
        this.gerador = gerador;
        this.limites = limites;
        this.parametros = parametros;
    }

    public void processar(ImagemDoProduto imagem) {
        try {
            Miniaturas miniaturas = gerador.gerar(lerOriginal(imagem), imagem.tipo());
            Map<String, String> chaves = gravar(imagem, miniaturas);
            Conclusao conclusao = imagens.concluir(imagem.id(), chaves, miniaturas.largura(), miniaturas.altura());
            if (conclusao == Conclusao.DESCARTADA) {
                removerEmSilencio(List.copyOf(chaves.values()));
            }
            log.info("foto do catalogo processada: imagemId={}, conclusao={}", imagem.id(), conclusao);
        } catch (ImagemRecusadaException recusa) {
            recusar(imagem, recusa.motivo());
        } catch (FalhaDoCatalogo falha) {
            tratarFalhaDoStorage(imagem, falha);
        } catch (RuntimeException erro) {
            log.warn("foto do catalogo falhou e sera tentada de novo: imagemId={}, tentativa={}, tipoErro={}",
                    imagem.id(), imagem.tentativas(), erro.getClass().getSimpleName());
            imagens.adiar(imagem.id(), parametros.esperaDoStorage().multipliedBy(imagem.tentativas()), false);
        }
    }

    private byte[] lerOriginal(ImagemDoProduto imagem) {
        int maximo = Math.toIntExact(limites.foto().tamanhoMaximo().toBytes());
        try (InputStream entrada = armazenamento.abrir(imagem.objeto())) {
            byte[] bytes = entrada.readNBytes(maximo + 1);
            if (bytes.length > maximo) {
                throw new ImagemRecusadaException(ImagemRecusadaException.GRANDE_DEMAIS);
            }
            return bytes;
        } catch (IOException erro) {
            throw new UncheckedIOException(erro);
        }
    }

    private Map<String, String> gravar(ImagemDoProduto imagem, Miniaturas miniaturas) {
        Map<String, String> chaves = new LinkedHashMap<>();
        miniaturas.variantes().forEach((variante, bytes) -> {
            String chave = ChavesDaImagem.variante(imagem.produtoId(), imagem.id(), variante, miniaturas.extensao());
            armazenamento.salvar(new ByteArrayInputStream(bytes), bytes.length, chave, miniaturas.contentType());
            chaves.put(variante, chave);
        });
        return chaves;
    }

    private void tratarFalhaDoStorage(ImagemDoProduto imagem, FalhaDoCatalogo falha) {
        if (falha.motivo() == Motivo.NAO_ENCONTRADO) {
            recusar(imagem, ORIGINAL_SUMIU);
            return;
        }
        log.warn("storage do catalogo indisponivel; foto adiada: imagemId={}, motivo={}", imagem.id(), falha.motivo());
        imagens.adiar(imagem.id(), parametros.esperaDoStorage(), true);
    }

    private void recusar(ImagemDoProduto imagem, String motivo) {
        log.info("foto do catalogo recusada: imagemId={}", imagem.id());
        if (imagens.recusar(imagem.id(), motivo)) {
            removerEmSilencio(ChavesDaImagem.todas(imagem.produtoId(), imagem.id(), parametros.variantes().keySet()));
        }
    }

    /** A limpeza remove de novo ao apagar a linha recusada; aqui so adianta. */
    private void removerEmSilencio(List<String> chaves) {
        try {
            chaves.forEach(armazenamento::remover);
        } catch (FalhaDoCatalogo falha) {
            log.warn("remocao adiada para a limpeza do catalogo: motivo={}", falha.motivo());
        }
    }
}
