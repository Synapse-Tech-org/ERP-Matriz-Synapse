package com.synapse.crm.core.domain.campocustomizado;

/**
 * Um campo como a gestao o ve. Desativado some da ficha e do filtro, mas o valor que o cliente ja
 * tinha continua em {@code lead.dados_customizados}: por isso o campo nunca e apagado.
 */
public record CampoCadastrado(CampoCustomizado campo, boolean ativo) {}
