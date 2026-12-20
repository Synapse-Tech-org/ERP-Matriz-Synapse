package com.synapse.crm.catalogo.application.foto;

import java.util.UUID;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;

import com.synapse.crm.catalogo.application.FalhaDoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo.Motivo;
import com.synapse.crm.sharedkernel.identidade.UsuarioContext;

/**
 * Passo 5 da foto (desenho, secao 3.4): tira a foto do produto. Toda imagem dele — a principal e qualquer envio em
 * andamento — vai para {@code REMOVENDO}, {@code imagem_principal_id} vira nulo na mesma transacao e a limpeza
 * remove os objetos depois. Idempotente: produto sem foto tambem responde 204.
 */
@Service
public class RemoverFotoDoProdutoUseCase {

    private final ImagensDoProdutoRepositorio imagens;
    private final UsuarioContext usuario;

    public RemoverFotoDoProdutoUseCase(ImagensDoProdutoRepositorio imagens, UsuarioContext usuario) {
        this.imagens = imagens;
        this.usuario = usuario;
    }

    @PreAuthorize("hasAnyRole('GESTOR', 'SUBGESTOR', 'ADMINISTRADOR') and @capacidades.permite('automacao.produtos')")
    public void executar(UUID produtoId) {
        if (!imagens.produtoDisponivel(produtoId)) {
            throw new FalhaDoCatalogo(Motivo.NAO_ENCONTRADO);
        }
        imagens.removerTodas(produtoId, usuario.atual().id());
    }
}
