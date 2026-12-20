package com.synapse.crm.catalogo.application.coluna;

import org.springframework.dao.DuplicateKeyException;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.synapse.crm.catalogo.application.AcessoAoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo.Motivo;
import com.synapse.crm.catalogo.domain.ColunaDoProduto;
import com.synapse.crm.catalogo.domain.GeradorDeChaveDeColuna;
import com.synapse.crm.sharedkernel.auditoria.Auditable;

/**
 * {@code POST /colunas}: a chave sai do rotulo e nunca mais muda. 51a ativa → 422 {@code LIMITE_DE_COLUNAS};
 * obrigatoria com produtos ja cadastrados → 422 {@code OBRIGATORIA_COM_VAZIOS} (nenhum tem valor ainda).
 */
@Service
public class CriarColunaUseCase {

    private final ColunaRepositorio colunas;
    private final ColunaExistente existente;
    private final ValoresPorColuna valores;

    CriarColunaUseCase(ColunaRepositorio colunas, ColunaExistente existente, ValoresPorColuna valores) {
        this.colunas = colunas;
        this.existente = existente;
        this.valores = valores;
    }

    @PreAuthorize(AcessoAoCatalogo.ESCREVER)
    @Transactional
    @Auditable(acao = "CRIAR_COLUNA_DE_PRODUTO", entidadeTipo = "COLUNA_DE_PRODUTO")
    public ColunaDoProduto executar(EdicaoDeColuna edicao) {
        existente.exigirVagaParaMaisUma();
        String chave = GeradorDeChaveDeColuna.gerar(edicao.rotulo() == null ? "" : edicao.rotulo(), colunas.chaves());
        ColunaDoProduto nova = edicao.criar(chave, colunas.proximaOrdem());
        if (nova.obrigatoria()) {
            ColunaExistente.recusarSeHa(valores.contarSemValor(chave), Motivo.OBRIGATORIA_COM_VAZIOS);
        }
        try {
            return colunas.inserir(nova);
        } catch (DuplicateKeyException corrida) {
            throw new FalhaDoCatalogo(Motivo.CONFLITO_DE_VERSAO);
        }
    }
}
