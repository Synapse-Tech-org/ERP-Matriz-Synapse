package com.synapse.crm.equipe.application.disponibilidade;

import java.util.UUID;

/**
 * Recorte do rodízio da IA por setor (D3a da Disbrel). {@link #GLOBAL} é o rodízio de sempre: nenhum filtro de
 * setor, nenhuma consulta nova — é o único escopo usado quando a capacidade "setores" está desligada.
 *
 * @param setorId setor pedido pelo chamador (já validado: existe, está ativo e recebe da triagem); {@code null} =
 *     qualquer setor
 * @param excluirSetoresQueNaoRecebem a capacidade "setores" está ligada: quem está num setor que não recebe da
 *     triagem (ou inativo) nunca é destino do rodízio, com ou sem {@code setorId}
 */
public record EscopoDoRodizio(UUID setorId, boolean excluirSetoresQueNaoRecebem) {

    public static final EscopoDoRodizio GLOBAL = new EscopoDoRodizio(null, false);

    public boolean eGlobal() {
        return setorId == null && !excluirSetoresQueNaoRecebem;
    }

    /**
     * Rodízio geral (sem setor pedido) com setores ligados (E255): participa quem não tem setor ou tem ao menos um
     * setor ativo que recebe da triagem; só fica de fora quem tem setores e <b>todos</b> são "não recebe" ou inativos.
     * Com setor pedido o filtro não vale: o setor já foi validado (ativo e recebe) e só importa estar nele, os demais
     * setores da pessoa são irrelevantes.
     */
    public boolean aplicaFiltroDoRodizioGeral() {
        return excluirSetoresQueNaoRecebem && setorId == null;
    }
}
