package com.synapse.crm.equipe.application.setor;

import java.util.HashSet;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.synapse.crm.equipe.application.permissao.AlvoDePermissaoNaoEncontradoException;
import com.synapse.crm.equipe.application.usuario.AlcadaSobreIntegrantes;
import com.synapse.crm.equipe.application.usuario.EquipeRepositorio;
import com.synapse.crm.equipe.domain.setor.PedidoDeSetoresInvalidoException;
import com.synapse.crm.equipe.domain.setor.Setor;
import com.synapse.crm.equipe.domain.setor.SetorInativoException;
import com.synapse.crm.equipe.domain.setor.SetorNaoEncontradoException;
import com.synapse.crm.equipe.domain.setor.SetoresDoUsuario;
import com.synapse.crm.equipe.domain.usuario.Usuario;
import com.synapse.crm.sharedkernel.auditoria.Auditable;

/**
 * Define os setores de um integrante: nenhum, um ou vários (E255).
 *
 * <p>É editar um integrante: vale a mesma alçada das demais operações sobre a equipe (o SUBGESTOR delegado só
 * alcança ATENDENTE, nunca a si mesmo). Nenhuma permissão, papel ou acesso a lead muda por isso.
 */
@Service
public class AtribuirSetorAoUsuarioUseCase {

    private final HabilitacaoDeSetores habilitacao;
    private final SetorRepositorio setores;
    private final EquipeRepositorio equipe;
    private final AlcadaSobreIntegrantes alcada;

    public AtribuirSetorAoUsuarioUseCase(
            HabilitacaoDeSetores habilitacao,
            SetorRepositorio setores,
            EquipeRepositorio equipe,
            AlcadaSobreIntegrantes alcada) {
        this.habilitacao = habilitacao;
        this.setores = setores;
        this.equipe = equipe;
        this.alcada = alcada;
    }

    /**
     * Rota antiga ({@code PUT /usuarios/{id}/setor}), <b>obsoleta</b>: {@code setorId} vira o conjunto de um setor;
     * nulo, conjunto vazio.
     */
    @PreAuthorize("hasAnyRole('SUBGESTOR','GESTOR','ADMINISTRADOR') and @capacidades.permite('equipe.editar')")
    @Transactional
    @Auditable(acao = "ATRIBUIR_SETOR_AO_USUARIO", entidadeTipo = "USUARIO_SETOR")
    public SetoresDoUsuario executar(UUID usuarioId, UUID setorId) {
        habilitacao.exigir();
        List<UUID> conjunto = setorId == null ? List.of() : List.of(setorId);
        return aplicar(usuarioId, conjunto);
    }

    /**
     * Troca o conjunto de setores do integrante (E255). Lista vazia = sem setor. Setor inativo só fica se o
     * integrante já estava nele; todo setor novo precisa existir e estar ativo, senão nada é gravado.
     */
    @PreAuthorize("hasAnyRole('SUBGESTOR','GESTOR','ADMINISTRADOR') and @capacidades.permite('equipe.editar')")
    @Transactional
    @Auditable(acao = "ATRIBUIR_SETOR_AO_USUARIO", entidadeTipo = "USUARIO_SETOR")
    public SetoresDoUsuario executarVarios(UUID usuarioId, List<UUID> setorIds) {
        habilitacao.exigir();
        exigirPedidoValido(setorIds);
        return aplicar(usuarioId, setorIds);
    }

    private SetoresDoUsuario aplicar(UUID usuarioId, List<UUID> setorIds) {
        Usuario alvo = equipe.travarParaAlteracao(usuarioId)
                .orElseThrow(() -> new AlvoDePermissaoNaoEncontradoException());
        alcada.exigirAlvo(usuarioId, alvo.papel());
        Set<UUID> atuais = Set.copyOf(setores.setoresDoUsuario(usuarioId));
        for (UUID setorId : setorIds) {
            if (!atuais.contains(setorId)) {
                exigirSetorQueAceitaNovos(setorId);
            }
        }
        setores.substituir(usuarioId, setorIds, alcada.atual().id());
        return new SetoresDoUsuario(usuarioId, setores.setoresDoUsuario(usuarioId));
    }

    private void exigirSetorQueAceitaNovos(UUID setorId) {
        Setor setor = setores.porId(setorId)
                .orElseThrow(() -> new SetorNaoEncontradoException("Setor não encontrado."));
        if (!setor.ativo()) {
            throw new SetorInativoException("O setor está inativo e não aceita novos integrantes.");
        }
    }

    private static void exigirPedidoValido(List<UUID> setorIds) {
        // Não usa contains(null): ele lança NPE em List.of(...).
        if (setorIds == null || setorIds.stream().anyMatch(Objects::isNull)) {
            throw new PedidoDeSetoresInvalidoException("A lista de setores é inválida.");
        }
        if (new HashSet<>(setorIds).size() != setorIds.size()) {
            throw new PedidoDeSetoresInvalidoException("A lista de setores tem setor repetido.");
        }
    }
}
