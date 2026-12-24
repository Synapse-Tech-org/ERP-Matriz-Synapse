package com.synapse.crm.catalogo.application.produto;

import java.util.List;
import java.util.UUID;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.synapse.crm.catalogo.application.AcessoAoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo.Motivo;
import com.synapse.crm.sharedkernel.auditoria.Auditable;
import com.synapse.crm.sharedkernel.identidade.UsuarioContext;

/**
 * {@code DELETE /produtos/{id}}: exclusao logica ({@code excluido_em}); o produto vira lapide na sincronizacao
 * da IA e pode ser restaurado. Excluir de novo e idempotente (204, sem evento).
 */
@Service
public class ExcluirProdutoUseCase {

    private final ProdutoRepositorio produtos;
    private final ContagemEmCache contagem;
    private final UsuarioContext usuario;

    public ExcluirProdutoUseCase(ProdutoRepositorio produtos, ContagemEmCache contagem, UsuarioContext usuario) {
        this.produtos = produtos;
        this.contagem = contagem;
        this.usuario = usuario;
    }

    @PreAuthorize(AcessoAoCatalogo.ESCREVER)
    @Transactional
    @Auditable(acao = "EXCLUIR_PRODUTO", entidadeTipo = "PRODUTO", capturarDados = false)
    public void executar(UUID id) {
        UUID ator = usuario.atual().id();
        produtos.buscar(id).orElseThrow(() -> new FalhaDoCatalogo(Motivo.NAO_ENCONTRADO));
        if (produtos.excluir(id, ator)) {
            produtos.registrar(List.of(EventoDoProduto.manual(id, TipoDeEvento.EXCLUIDO, ator, null)));
            contagem.invalidar();
        }
    }
}
