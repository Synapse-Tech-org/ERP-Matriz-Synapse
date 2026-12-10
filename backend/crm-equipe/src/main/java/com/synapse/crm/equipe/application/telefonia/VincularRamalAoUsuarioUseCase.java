package com.synapse.crm.equipe.application.telefonia;

import java.util.UUID;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;

import com.synapse.crm.equipe.application.permissao.AlvoDePermissaoNaoEncontradoException;
import com.synapse.crm.equipe.application.telefonia.FalhaDaTelefonia.Motivo;
import com.synapse.crm.equipe.application.usuario.AlcadaSobreIntegrantes;
import com.synapse.crm.equipe.application.usuario.EquipeRepositorio;
import com.synapse.crm.equipe.domain.telefonia.RamalDaCentral;
import com.synapse.crm.equipe.domain.telefonia.VinculoDeRamal;
import com.synapse.crm.equipe.domain.usuario.Usuario;
import com.synapse.crm.sharedkernel.auditoria.Auditable;

/**
 * Da um ramal da central a um integrante. E editar um integrante: mesma capacidade e mesma alcada das demais
 * operacoes sobre a equipe (o SUBGESTOR delegado so alcanca ATENDENTE).
 *
 * <p>Sem {@code @Transactional} de proposito: a consulta a central e externa e nao pode segurar conexao nem
 * lock do banco. A gravacao e um unico upsert, atomico por si.
 */
@Service
public class VincularRamalAoUsuarioUseCase {

    private final FlagDaTelefonia flag;
    private final CentralTelefonica central;
    private final RamalDoUsuarioRepositorio vinculos;
    private final EquipeRepositorio equipe;
    private final AlcadaSobreIntegrantes alcada;

    public VincularRamalAoUsuarioUseCase(
            FlagDaTelefonia flag,
            CentralTelefonica central,
            RamalDoUsuarioRepositorio vinculos,
            EquipeRepositorio equipe,
            AlcadaSobreIntegrantes alcada) {
        this.flag = flag;
        this.central = central;
        this.vinculos = vinculos;
        this.equipe = equipe;
        this.alcada = alcada;
    }

    @PreAuthorize("hasAnyRole('SUBGESTOR','GESTOR','ADMINISTRADOR') and @capacidades.permite('equipe.editar')")
    @Auditable(acao = "VINCULAR_RAMAL_AO_USUARIO", entidadeTipo = "RAMAL_DO_USUARIO")
    public VinculoDeRamal executar(UUID usuarioId, UUID extensionUuid) {
        flag.exigir();
        Usuario alvo = equipe.porId(usuarioId).orElseThrow(AlvoDePermissaoNaoEncontradoException::new);
        alcada.exigirAlvo(usuarioId, alvo.papel());
        RamalDaCentral ramal = central.ramal(extensionUuid);
        if (!ramal.disponivel()) {
            throw new FalhaDaTelefonia(Motivo.RAMAL_INDISPONIVEL);
        }
        VinculoDeRamal vinculo = new VinculoDeRamal(usuarioId, ramal.extensionUuid(), ramal.ramal());
        vinculos.vincular(vinculo, alcada.atual().id());
        return vinculo;
    }
}
