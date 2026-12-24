package com.synapse.crm.equipe.application.setor;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import com.synapse.crm.equipe.domain.setor.AtribuicaoDeSetor;
import com.synapse.crm.equipe.domain.setor.Setor;

public interface SetorRepositorio {

    List<Setor> listar();

    Optional<Setor> porId(UUID id);

    /** Lança {@code NomeDeSetorEmUsoException} se o nome (sem caixa nem espaços nas pontas) já existe. */
    Setor criar(String nome, boolean recebeDaTriagem);

    /** Vazio = setor inexistente. Lança {@code NomeDeSetorEmUsoException} em nome duplicado. */
    Optional<Setor> atualizar(UUID id, String nome, boolean recebeDaTriagem, boolean ativo);

    List<AtribuicaoDeSetor> listarAtribuicoes();

    /** Setores do usuário, ordenados pelo nome do setor (vazio = sem setor). */
    List<UUID> setoresDoUsuario(UUID usuarioId);

    /**
     * Troca o conjunto de setores do usuário na mesma transação (E255). Quem já estava num setor que continua no
     * conjunto mantém {@code atribuido_em} e {@code atribuido_por_id}; só os setores novos gravam data e autor.
     * Lista vazia tira o usuário de todos os setores.
     */
    void substituir(UUID usuarioId, List<UUID> setorIds, UUID atribuidoPorId);
}
