package com.synapse.crm.catalogo.application;

import org.springframework.stereotype.Component;

import com.synapse.crm.catalogo.application.FalhaDoCatalogo.Motivo;
import com.synapse.crm.sharedkernel.permissao.ConsultaDeFuncionalidades;

/**
 * O catalogo so existe nas instancias que ligaram a feature flag {@value #CHAVE} (nasce desligada na V150).
 * Desligada: as rotas publicas e internas respondem 404 (como se nao existissem) e os jobs nao rodam.
 */
@Component
public class FlagDoCatalogo {

    public static final String CHAVE = "automacao_produtos";

    private final ConsultaDeFuncionalidades funcionalidades;

    public FlagDoCatalogo(ConsultaDeFuncionalidades funcionalidades) {
        this.funcionalidades = funcionalidades;
    }

    public boolean ligada() {
        return funcionalidades.habilitadas().contains(CHAVE);
    }

    /** @throws FalhaDoCatalogo {@code CATALOGO_DESLIGADO} com a flag desligada */
    public void exigir() {
        if (!ligada()) {
            throw new FalhaDoCatalogo(Motivo.CATALOGO_DESLIGADO);
        }
    }
}
