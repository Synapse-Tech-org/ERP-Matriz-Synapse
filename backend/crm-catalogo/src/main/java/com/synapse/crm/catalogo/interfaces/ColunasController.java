package com.synapse.crm.catalogo.interfaces;

import java.util.List;
import java.util.UUID;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import com.synapse.crm.catalogo.application.coluna.AtualizarColunaUseCase;
import com.synapse.crm.catalogo.application.coluna.CriarColunaUseCase;
import com.synapse.crm.catalogo.application.coluna.DesativarColunaUseCase;
import com.synapse.crm.catalogo.application.coluna.EdicaoDeColuna;
import com.synapse.crm.catalogo.application.coluna.ListarColunasUseCase;
import com.synapse.crm.catalogo.application.coluna.ReativarColunaUseCase;
import com.synapse.crm.catalogo.application.coluna.ReordenarColunasUseCase;
import com.synapse.crm.catalogo.domain.ColunaDoProduto;

/** Colunas do catalogo (desenho, secao 3.3). */
@RestController
@RequestMapping("/api/v1/automacao/produtos/colunas")
class ColunasController {

    private final ListarColunasUseCase listar;
    private final CriarColunaUseCase criar;
    private final AtualizarColunaUseCase atualizar;
    private final ReordenarColunasUseCase reordenar;
    private final DesativarColunaUseCase desativar;
    private final ReativarColunaUseCase reativar;

    ColunasController(ListarColunasUseCase listar, CriarColunaUseCase criar, AtualizarColunaUseCase atualizar,
            ReordenarColunasUseCase reordenar, DesativarColunaUseCase desativar, ReativarColunaUseCase reativar) {
        this.listar = listar;
        this.criar = criar;
        this.atualizar = atualizar;
        this.reordenar = reordenar;
        this.desativar = desativar;
        this.reativar = reativar;
    }

    record NovaOrdemDasColunas(List<UUID> ids) {}

    @GetMapping
    List<ColunaDoProduto> listar() {
        return listar.executar();
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    ColunaDoProduto criar(@RequestBody EdicaoDeColuna edicao) {
        return criar.executar(edicao);
    }

    @PutMapping("/ordem")
    List<ColunaDoProduto> reordenar(@RequestBody NovaOrdemDasColunas ordem) {
        return reordenar.executar(ordem.ids());
    }

    @PutMapping("/{id}")
    ColunaDoProduto atualizar(@PathVariable UUID id, @RequestBody EdicaoDeColuna edicao) {
        return atualizar.executar(id, edicao);
    }

    @PostMapping("/{id}/desativar")
    ColunaDoProduto desativar(@PathVariable UUID id) {
        return desativar.executar(id);
    }

    @PostMapping("/{id}/reativar")
    ColunaDoProduto reativar(@PathVariable UUID id) {
        return reativar.executar(id);
    }
}
