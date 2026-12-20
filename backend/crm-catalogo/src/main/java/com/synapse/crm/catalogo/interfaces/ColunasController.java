package com.synapse.crm.catalogo.interfaces;

import java.util.List;
import java.util.UUID;

import io.swagger.v3.oas.annotations.Operation;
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

    @Operation(summary = "Lista as colunas do catálogo", description = "Colunas padrão e personalizadas, ativas e desativadas, na ordem de exibição.")
    @GetMapping
    List<ColunaDoProduto> listar() {
        return listar.executar();
    }

    @Operation(summary = "Cria uma coluna personalizada", description = "Nova coluna do catálogo (tipo, rótulo, opções da lista, se é filtrável e se vai para a IA). A chave é gerada a partir do rótulo.")
    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    ColunaDoProduto criar(@RequestBody EdicaoDeColuna edicao) {
        return criar.executar(edicao);
    }

    @Operation(summary = "Reordena as colunas", description = "Recebe a nova ordem completa das colunas e devolve a lista reordenada.")
    @PutMapping("/ordem")
    List<ColunaDoProduto> reordenar(@RequestBody NovaOrdemDasColunas ordem) {
        return reordenar.executar(ordem.ids());
    }

    @Operation(summary = "Edita uma coluna", description = "Altera rótulo, opções e marcações de uma coluna. Tipo e chave não mudam depois de criada.")
    @PutMapping("/{id}")
    ColunaDoProduto atualizar(@PathVariable UUID id, @RequestBody EdicaoDeColuna edicao) {
        return atualizar.executar(id, edicao);
    }

    @Operation(summary = "Desativa uma coluna", description = "A coluna some da tela, da importação e da IA; os valores gravados nos produtos são mantidos.")
    @PostMapping("/{id}/desativar")
    ColunaDoProduto desativar(@PathVariable UUID id) {
        return desativar.executar(id);
    }

    @Operation(summary = "Reativa uma coluna", description = "A coluna volta a aparecer com os valores que os produtos já tinham.")
    @PostMapping("/{id}/reativar")
    ColunaDoProduto reativar(@PathVariable UUID id) {
        return reativar.executar(id);
    }
}
