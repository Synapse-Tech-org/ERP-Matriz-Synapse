package com.synapse.crm.core.application.campocustomizado;

import java.util.List;
import java.util.stream.Collectors;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.synapse.crm.core.domain.campocustomizado.CampoCadastrado;
import com.synapse.crm.core.domain.campocustomizado.CampoCustomizado;
import com.synapse.crm.core.domain.campocustomizado.CampoCustomizadoRecusadoException;
import com.synapse.crm.core.domain.campocustomizado.CampoCustomizadoRecusadoException.Motivo;
import com.synapse.crm.core.domain.campocustomizado.ChaveDeCampo;
import com.synapse.crm.core.domain.campocustomizado.DefinicaoDeCampo;
import com.synapse.crm.core.domain.campocustomizado.TipoCampoCustomizado;
import com.synapse.crm.sharedkernel.auditoria.Auditable;

/** Cadastra um campo da instancia no fim da lista, com chave gerada do rotulo. */
@Service
public class CriarCampoCustomizadoUseCase {

    private final GestaoDeCamposRepositorio campos;
    private final AniversarioAutomatico aniversario;

    public CriarCampoCustomizadoUseCase(GestaoDeCamposRepositorio campos, AniversarioAutomatico aniversario) {
        this.campos = campos;
        this.aniversario = aniversario;
    }

    @PreAuthorize(PermissoesDeGestaoDeCampos.EDITAR)
    @Auditable(acao = "CRIAR_CAMPO_DA_FICHA", entidadeTipo = "CAMPO_CUSTOMIZADO")
    @Transactional
    public CampoNaGestao executar(DefinicaoDeCampo definicao) {
        List<CampoCadastrado> existentes = campos.listar();
        CatalogoEmGestao.recusarRotuloRepetido(existentes, definicao.rotulo(), null);
        String chave = ChaveDeCampo.doRotulo(
                definicao.rotulo(),
                existentes.stream().map(item -> item.campo().chave()).collect(Collectors.toSet()));
        // So a chave reservada volta repetida: as demais ganham sufixo na geracao.
        existentes.stream()
                .filter(item -> item.campo().chave().equals(chave))
                .findFirst()
                .ifPresent(CatalogoEmGestao::recusarRepetido);
        if (ChaveDeCampo.DATA_NASCIMENTO.equals(chave) && definicao.tipo() != TipoCampoCustomizado.DATA) {
            throw new CampoCustomizadoRecusadoException(
                    Motivo.TIPO_RESERVADO, "a data de nascimento precisa ser do tipo DATA");
        }

        CampoCadastrado novo = new CampoCadastrado(
                new CampoCustomizado(
                        chave, definicao.rotulo(), definicao.tipo(), definicao.opcoes(), definicao.obrigatorio(),
                        definicao.filtravel(), CatalogoEmGestao.proximaOrdem(existentes)),
                true);
        campos.salvar(novo);
        return CampoNaGestao.de(novo, aniversario.habilitado());
    }
}
