package com.synapse.crm.core.application.campocustomizado;

import java.util.List;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.synapse.crm.core.domain.campocustomizado.CampoCadastrado;
import com.synapse.crm.core.domain.campocustomizado.CampoCustomizado;
import com.synapse.crm.core.domain.campocustomizado.CampoCustomizadoRecusadoException;
import com.synapse.crm.core.domain.campocustomizado.CampoCustomizadoRecusadoException.Motivo;
import com.synapse.crm.sharedkernel.auditoria.Auditable;

/** Desativa ou reativa um campo. Desativar esconde; o valor gravado nos clientes fica. */
@Service
public class AlterarSituacaoDoCampoUseCase {

    private final GestaoDeCamposRepositorio campos;
    private final AniversarioAutomatico aniversario;

    public AlterarSituacaoDoCampoUseCase(GestaoDeCamposRepositorio campos, AniversarioAutomatico aniversario) {
        this.campos = campos;
        this.aniversario = aniversario;
    }

    @PreAuthorize(PermissoesDeGestaoDeCampos.EDITAR)
    @Auditable(acao = "ALTERAR_SITUACAO_DO_CAMPO_DA_FICHA", entidadeTipo = "CAMPO_CUSTOMIZADO")
    @Transactional
    public CampoNaGestao executar(String chave, boolean ativo) {
        List<CampoCadastrado> existentes = campos.listar();
        CampoCadastrado atual = CatalogoEmGestao.exigir(existentes, chave);
        boolean habilitado = aniversario.habilitado();
        if (!ativo && CampoNaGestao.de(atual, habilitado).desativacaoBloqueada()) {
            throw new CampoCustomizadoRecusadoException(
                    Motivo.ANIVERSARIO_LIGADO,
                    "desligue a mensagem de aniversario antes de desativar a data de nascimento");
        }
        if (ativo == atual.ativo()) {
            return CampoNaGestao.de(atual, habilitado);
        }

        CampoCustomizado campo = atual.campo();
        // Reativado volta ao fim da lista: a posicao antiga pode ter sido ocupada.
        short ordem = ativo ? CatalogoEmGestao.proximaOrdem(existentes) : campo.ordem();
        CampoCadastrado alterado = new CampoCadastrado(
                new CampoCustomizado(
                        campo.chave(), campo.rotulo(), campo.tipo(), campo.opcoes(), campo.obrigatorio(),
                        campo.filtravel(), ordem),
                ativo);
        campos.salvar(alterado);
        return CampoNaGestao.de(alterado, habilitado);
    }
}
