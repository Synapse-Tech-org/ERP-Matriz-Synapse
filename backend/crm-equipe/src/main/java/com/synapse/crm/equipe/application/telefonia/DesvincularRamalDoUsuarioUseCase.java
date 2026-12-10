package com.synapse.crm.equipe.application.telefonia;

import java.util.UUID;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;

import com.synapse.crm.equipe.application.permissao.AlvoDePermissaoNaoEncontradoException;
import com.synapse.crm.equipe.application.usuario.AlcadaSobreIntegrantes;
import com.synapse.crm.equipe.application.usuario.EquipeRepositorio;
import com.synapse.crm.equipe.domain.usuario.Usuario;
import com.synapse.crm.sharedkernel.auditoria.Auditable;

/** Tira o ramal de um integrante. Nao consulta a central: funciona mesmo com ela fora do ar ou sem configuracao. */
@Service
public class DesvincularRamalDoUsuarioUseCase {

    private final FlagDaTelefonia flag;
    private final RamalDoUsuarioRepositorio vinculos;
    private final EquipeRepositorio equipe;
    private final AlcadaSobreIntegrantes alcada;

    public DesvincularRamalDoUsuarioUseCase(
            FlagDaTelefonia flag,
            RamalDoUsuarioRepositorio vinculos,
            EquipeRepositorio equipe,
            AlcadaSobreIntegrantes alcada) {
        this.flag = flag;
        this.vinculos = vinculos;
        this.equipe = equipe;
        this.alcada = alcada;
    }

    @PreAuthorize("hasAnyRole('SUBGESTOR','GESTOR','ADMINISTRADOR') and @capacidades.permite('equipe.editar')")
    @Auditable(acao = "DESVINCULAR_RAMAL_DO_USUARIO", entidadeTipo = "RAMAL_DO_USUARIO", capturarDados = false)
    public void executar(UUID usuarioId) {
        flag.exigir();
        Usuario alvo = equipe.porId(usuarioId).orElseThrow(AlvoDePermissaoNaoEncontradoException::new);
        alcada.exigirAlvo(usuarioId, alvo.papel());
        vinculos.desvincular(usuarioId);
    }
}
