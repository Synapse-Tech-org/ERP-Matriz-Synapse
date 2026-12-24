package com.synapse.crm.catalogo.domain.planilha;

/**
 * Motivos de recusa que so existem na importacao (os de valor vem de
 * {@link com.synapse.crm.catalogo.domain.ErroDeCampo.Motivo}).
 */
public enum MotivoDaLinha {
    /** ADICIONAR: ja existe produto com este codigo. */
    CODIGO_EM_USO,
    /** O mesmo codigo aparece numa linha anterior do arquivo: vale a primeira. */
    CODIGO_REPETIDO
}
