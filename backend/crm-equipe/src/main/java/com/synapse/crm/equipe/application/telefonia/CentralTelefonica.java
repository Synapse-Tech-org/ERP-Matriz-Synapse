package com.synapse.crm.equipe.application.telefonia;

import java.util.List;
import java.util.UUID;

import com.synapse.crm.equipe.domain.telefonia.CredencialSip;
import com.synapse.crm.equipe.domain.telefonia.RamalDaCentral;

/**
 * Porta para a central telefonica (hoje a FS PBX, API v1). Toda operacao lanca {@link FalhaDaTelefonia}
 * com motivo sanitizado; {@code TELEFONIA_NAO_CONFIGURADA} quando faltam as variaveis da central.
 */
public interface CentralTelefonica {

    /** URL, domain_uuid e token presentes e validos. Nao consulta a central. */
    boolean configurada();

    /** Ramais do dominio configurado, com paginacao por cursor e limite de paginas. */
    List<RamalDaCentral> listarRamais();

    /** Um ramal do dominio configurado; {@code RAMAL_NAO_ENCONTRADO_NA_CENTRAL} se nao existir. */
    RamalDaCentral ramal(UUID extensionUuid);

    /** Credencial SIP atual do ramal. Segredo: quem chama nao guarda nem registra. */
    CredencialSip credencialSip(UUID extensionUuid);
}
