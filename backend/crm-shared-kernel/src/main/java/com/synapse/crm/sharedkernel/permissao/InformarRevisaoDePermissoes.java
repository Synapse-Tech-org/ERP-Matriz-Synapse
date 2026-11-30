package com.synapse.crm.sharedkernel.permissao;

/** Informa ao nó uma revisão de acesso já confirmada, sem ler o banco na thread do evento. */
@FunctionalInterface
public interface InformarRevisaoDePermissoes {
    void informar(long revisao);
}
