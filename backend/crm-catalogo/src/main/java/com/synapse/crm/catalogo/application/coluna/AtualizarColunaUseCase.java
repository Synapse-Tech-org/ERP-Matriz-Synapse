package com.synapse.crm.catalogo.application.coluna;

import java.util.HashSet;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.synapse.crm.catalogo.application.AcessoAoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo.Motivo;
import com.synapse.crm.catalogo.application.busca.EstadoDaBusca;
import com.synapse.crm.catalogo.application.produto.ContagemEmCache;
import com.synapse.crm.catalogo.domain.ColunaDoProduto;
import com.synapse.crm.catalogo.domain.TipoDeColuna;
import com.synapse.crm.sharedkernel.auditoria.Auditable;

/**
 * {@code PUT /colunas/{id}} (desenho, secao 3.3). Toda recusa que depende dos produtos vem com
 * {@code produtosQueImpedem}: trocar para um tipo em que algum valor nao cabe, remover opcao em uso, tornar
 * obrigatoria com produtos vazios. Para TEXTO/TEXTO_LONGO, numero e booleano sao convertidos na mesma
 * transacao. Mudou o que entra na busca → {@code versao_busca + 1} e o job reindexa.
 */
@Service
public class AtualizarColunaUseCase {

    private final ColunaExistente existente;
    private final ValoresPorColuna valores;
    private final EstadoDaBusca busca;
    private final ContagemEmCache contagem;

    AtualizarColunaUseCase(ColunaExistente existente, ValoresPorColuna valores, EstadoDaBusca busca,
            ContagemEmCache contagem) {
        this.existente = existente;
        this.valores = valores;
        this.busca = busca;
        this.contagem = contagem;
    }

    @PreAuthorize(AcessoAoCatalogo.ESCREVER)
    @Transactional
    @Auditable(acao = "ATUALIZAR_COLUNA_DE_PRODUTO", entidadeTipo = "COLUNA_DE_PRODUTO")
    public ColunaDoProduto executar(UUID id, EdicaoDeColuna edicao) {
        ColunaDoProduto atual = existente.exigir(id);
        if (edicao.versao() == null) {
            throw new FalhaDoCatalogo(Motivo.ENTRADA_INVALIDA);
        }
        if (edicao.versao() != atual.versao()) {
            throw existente.conflito(id);
        }
        ColunaDoProduto nova = edicao.aplicarEm(atual);
        if (atual.fixa()) {
            exigirSoOQueAFixaPermite(atual, nova);
        }
        conferirValores(atual, nova);
        ColunaDoProduto gravada = existente.gravar(nova, atual.versao());
        if (mudouABusca(atual, nova)) {
            busca.avancar();
        }
        contagem.invalidar();
        return gravada;
    }

    private void conferirValores(ColunaDoProduto atual, ColunaDoProduto nova) {
        if (nova.tipo() != atual.tipo()) {
            ColunaExistente.recusarSeHa(valores.contarIncompativeis(nova.chave(), nova.tipo(), nova.opcoes()),
                    Motivo.TIPO_INCOMPATIVEL);
            if (nova.tipo() == TipoDeColuna.TEXTO || nova.tipo() == TipoDeColuna.TEXTO_LONGO) {
                valores.converterParaTexto(nova.chave());
            }
        } else if (nova.tipo() == TipoDeColuna.LISTA) {
            Set<String> removidas = new HashSet<>(atual.opcoes());
            removidas.removeAll(nova.opcoes());
            if (!removidas.isEmpty()) {
                ColunaExistente.recusarSeHa(valores.contarComOpcoes(nova.chave(), removidas), Motivo.OPCAO_EM_USO);
            }
        }
        if (nova.obrigatoria() && !atual.obrigatoria() && !nova.ehColunaReal()) {
            ColunaExistente.recusarSeHa(valores.contarSemValor(nova.chave()), Motivo.OBRIGATORIA_COM_VAZIOS);
        }
    }

    /** Fixa: so rotulo, largura e visibilidade para a IA (e {@code pesquisavel} do codigo). */
    private static void exigirSoOQueAFixaPermite(ColunaDoProduto atual, ColunaDoProduto nova) {
        boolean pesquisavelPermitido = ColunaDoProduto.CHAVE_CODIGO.equals(atual.chave());
        boolean mudouOProibido = nova.tipo() != atual.tipo()
                || !nova.opcoes().equals(atual.opcoes())
                || nova.obrigatoria() != atual.obrigatoria()
                || (!pesquisavelPermitido && nova.pesquisavel() != atual.pesquisavel());
        if (mudouOProibido) {
            throw new FalhaDoCatalogo(Motivo.COLUNA_FIXA);
        }
    }

    private static boolean mudouABusca(ColunaDoProduto atual, ColunaDoProduto nova) {
        return nova.pesquisavel() != atual.pesquisavel()
                || (nova.pesquisavel() && !Objects.equals(nova.tipo(), atual.tipo()));
    }
}
