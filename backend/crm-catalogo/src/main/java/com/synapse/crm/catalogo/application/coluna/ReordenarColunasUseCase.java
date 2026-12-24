package com.synapse.crm.catalogo.application.coluna;

import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.synapse.crm.catalogo.application.AcessoAoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo.Motivo;
import com.synapse.crm.catalogo.domain.ColunaDoProduto;
import com.synapse.crm.sharedkernel.auditoria.Auditable;

/**
 * {@code PUT /colunas/ordem} {@code {"ids":[...]}}: a lista traz cada coluna <b>ativa</b> exatamente uma vez,
 * na ordem nova (de 10 em 10). As inativas ficam onde estao — a tela as mostra depois das ativas.
 */
@Service
public class ReordenarColunasUseCase {

    static final int PASSO = 10;

    private final ColunaRepositorio colunas;
    private final ColunaExistente existente;

    ReordenarColunasUseCase(ColunaRepositorio colunas, ColunaExistente existente) {
        this.colunas = colunas;
        this.existente = existente;
    }

    @PreAuthorize(AcessoAoCatalogo.ESCREVER)
    @Transactional
    @Auditable(acao = "REORDENAR_COLUNAS_DE_PRODUTO", entidadeTipo = "COLUNA_DE_PRODUTO", capturarDados = false)
    public List<ColunaDoProduto> executar(List<UUID> ids) {
        Map<UUID, ColunaDoProduto> ativas = colunas.todas().stream()
                .filter(ColunaDoProduto::ativa)
                .collect(Collectors.toMap(ColunaDoProduto::id, Function.identity()));
        Set<UUID> pedidas = ids == null ? Set.of() : new HashSet<>(ids);
        if (ids == null || pedidas.size() != ids.size() || !pedidas.equals(ativas.keySet())) {
            throw new FalhaDoCatalogo(Motivo.ENTRADA_INVALIDA);
        }
        for (int i = 0; i < ids.size(); i++) {
            ColunaDoProduto coluna = ativas.get(ids.get(i));
            int ordem = (i + 1) * PASSO;
            if (coluna.ordem() != ordem) {
                existente.gravar(EdicaoDeColuna.comOrdem(coluna, ordem), coluna.versao());
            }
        }
        return colunas.todas();
    }
}
