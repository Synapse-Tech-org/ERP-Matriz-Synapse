package com.synapse.crm.catalogo.interfaces;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.synapse.crm.catalogo.application.ConsultarPermissoesDoCatalogoUseCase;
import com.synapse.crm.catalogo.application.PermissoesDoCatalogo;

/** {@code GET /api/v1/automacao/produtos/permissoes} → {@code {"podeEditar": true|false}}. */
@RestController
@RequestMapping("/api/v1/automacao/produtos")
class PermissoesDoCatalogoController {

    private final ConsultarPermissoesDoCatalogoUseCase consultar;

    PermissoesDoCatalogoController(ConsultarPermissoesDoCatalogoUseCase consultar) {
        this.consultar = consultar;
    }

    @GetMapping("/permissoes")
    PermissoesDoCatalogo permissoes() {
        return consultar.executar();
    }
}
