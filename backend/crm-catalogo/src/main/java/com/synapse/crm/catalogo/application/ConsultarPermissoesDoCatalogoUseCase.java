package com.synapse.crm.catalogo.application;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;

import com.synapse.crm.sharedkernel.permissao.VerificadorDeCapacidades;

/**
 * O que o usuario da requisicao pode fazer na aba Produtos. Ler exige {@code automacao.ver} (anotacao);
 * editar — produtos, colunas, fotos, importar, exportar — exige {@value #CAPACIDADE_EDITAR}, que aqui e so
 * consultada: sem ela a tela abre em modo leitura. Os casos de uso de escrita declaram
 * {@value #CAPACIDADE_EDITAR} no proprio {@code @PreAuthorize}; esta resposta so evita controle fantasma.
 */
@Service
public class ConsultarPermissoesDoCatalogoUseCase {

    public static final String CAPACIDADE_EDITAR = "automacao.produtos";

    private final VerificadorDeCapacidades capacidades;

    public ConsultarPermissoesDoCatalogoUseCase(VerificadorDeCapacidades capacidades) {
        this.capacidades = capacidades;
    }

    @PreAuthorize("hasAnyRole('GESTOR', 'SUBGESTOR', 'ADMINISTRADOR') and @capacidades.permite('automacao.ver')")
    public PermissoesDoCatalogo executar() {
        return new PermissoesDoCatalogo(capacidades.permite(CAPACIDADE_EDITAR));
    }
}
