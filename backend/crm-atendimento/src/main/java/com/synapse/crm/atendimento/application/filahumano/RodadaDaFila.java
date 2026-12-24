package com.synapse.crm.atendimento.application.filahumano;

import java.util.HashSet;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

/**
 * Memoria de uma rodada de distribuicao. Vive fora das transacoes de proposito: cada item tem a sua, e o que se
 * aprendeu (itens vistos, setores sem destino) precisa sobreviver ate a um rollback. Uso de uma thread so.
 */
public final class RodadaDaFila {

    private final Set<UUID> itensVistos = new HashSet<>();
    private final Set<UUID> setoresSemDestino = new HashSet<>();
    private boolean semSetorSemDestino;
    private FilaAguardandoHumanoRepositorio.ItemDaFila itemAtual;

    void comecarItem(FilaAguardandoHumanoRepositorio.ItemDaFila item) {
        itemAtual = item;
        itensVistos.add(item.id());
    }

    /** Antes de buscar o proximo: um erro na busca nao pode ser atribuido ao item anterior. */
    void esquecerItemAtual() {
        itemAtual = null;
    }

    public Optional<FilaAguardandoHumanoRepositorio.ItemDaFila> itemAtual() {
        return Optional.ofNullable(itemAtual);
    }

    /** O setor do item atual nao tem destino agora: os proximos do mesmo setor esperam a rodada seguinte. */
    public void pularSetorDoItemAtual() {
        if (itemAtual == null) {
            return;
        }
        if (itemAtual.setorId() == null) {
            semSetorSemDestino = true;
        } else {
            setoresSemDestino.add(itemAtual.setorId());
        }
    }

    Set<UUID> itensVistos() {
        return Set.copyOf(itensVistos);
    }

    Set<UUID> setoresSemDestino() {
        return Set.copyOf(setoresSemDestino);
    }

    boolean semSetorSemDestino() {
        return semSetorSemDestino;
    }
}
