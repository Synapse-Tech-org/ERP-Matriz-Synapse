package com.synapse.crm.catalogo.application.coluna;

import java.util.List;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.synapse.crm.catalogo.application.AcessoAoCatalogo;
import com.synapse.crm.catalogo.domain.ColunaDoProduto;

/** {@code GET /colunas}: todas, ativas primeiro, por ordem. */
@Service
public class ListarColunasUseCase {

    private final ColunaRepositorio colunas;

    public ListarColunasUseCase(ColunaRepositorio colunas) {
        this.colunas = colunas;
    }

    @PreAuthorize(AcessoAoCatalogo.LER)
    @Transactional(readOnly = true)
    public List<ColunaDoProduto> executar() {
        return colunas.todas();
    }
}
