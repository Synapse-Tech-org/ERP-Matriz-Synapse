package com.synapse.crm.core.application.campocustomizado;

import com.synapse.crm.core.domain.campocustomizado.CampoCadastrado;
import com.synapse.crm.core.domain.campocustomizado.ChaveDeCampo;

/** Campo com o que a tela de gestao precisa saber para nao oferecer o que sera recusado. */
public record CampoNaGestao(CampoCadastrado cadastrado, boolean desativacaoBloqueada) {

    static CampoNaGestao de(CampoCadastrado cadastrado, boolean aniversarioHabilitado) {
        return new CampoNaGestao(
                cadastrado,
                aniversarioHabilitado
                        && cadastrado.ativo()
                        && ChaveDeCampo.DATA_NASCIMENTO.equals(cadastrado.campo().chave()));
    }
}
