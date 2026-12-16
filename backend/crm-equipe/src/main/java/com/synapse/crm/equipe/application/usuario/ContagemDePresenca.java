package com.synapse.crm.equipe.application.usuario;

/** Quantos usuarios ativos, sem contas de teste, estao em cada estado de presenca. */
public record ContagemDePresenca(int online, int ausente, int offline) {

    public int total() {
        return online + ausente + offline;
    }
}
