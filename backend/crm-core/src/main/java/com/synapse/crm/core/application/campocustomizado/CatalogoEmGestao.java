package com.synapse.crm.core.application.campocustomizado;

import java.util.List;

import com.synapse.crm.core.domain.campocustomizado.CampoCadastrado;
import com.synapse.crm.core.domain.campocustomizado.CampoCustomizadoRecusadoException;
import com.synapse.crm.core.domain.campocustomizado.CampoCustomizadoRecusadoException.Motivo;
import com.synapse.crm.core.domain.campocustomizado.ChaveDeCampo;

/** Regras sobre o catalogo inteiro, compartilhadas pelos casos de uso de gestao. */
final class CatalogoEmGestao {

    private CatalogoEmGestao() {}

    static CampoCadastrado exigir(List<CampoCadastrado> campos, String chave) {
        return campos.stream()
                .filter(item -> item.campo().chave().equals(chave))
                .findFirst()
                .orElseThrow(() -> new CampoCustomizadoRecusadoException(
                        Motivo.CAMPO_NAO_ENCONTRADO, "campo nao cadastrado: " + chave));
    }

    /** Dois campos com o mesmo nome na ficha nao se distinguem. {@code propria} e a chave editada. */
    static void recusarRotuloRepetido(List<CampoCadastrado> campos, String rotulo, String propria) {
        String normalizado = ChaveDeCampo.normalizar(rotulo);
        campos.stream()
                .filter(item -> !item.campo().chave().equals(propria))
                .filter(item -> ChaveDeCampo.normalizar(item.campo().rotulo()).equals(normalizado))
                .findFirst()
                .ifPresent(CatalogoEmGestao::recusarRepetido);
    }

    static void recusarRepetido(CampoCadastrado existente) {
        throw existente.ativo()
                ? new CampoCustomizadoRecusadoException(
                        Motivo.CAMPO_JA_EXISTE, "ja existe um campo com este nome")
                : new CampoCustomizadoRecusadoException(
                        Motivo.CAMPO_DESATIVADO_JA_EXISTE, "ja existe um campo desativado com este nome; reative-o");
    }

    static short proximaOrdem(List<CampoCadastrado> campos) {
        int maior = campos.stream().mapToInt(item -> item.campo().ordem()).max().orElse(0);
        return (short) Math.min(maior + 1, Short.MAX_VALUE);
    }
}
