package com.synapse.crm.automacaoconfig.interfaces.internal;

import java.util.List;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.synapse.crm.automacaoconfig.application.ConteudoDoAgente;
import com.synapse.crm.automacaoconfig.application.ObterConfiguracaoAutomacaoUseCase;
import com.synapse.crm.automacaoconfig.domain.ConfiguracaoAutomacao;
import com.synapse.crm.automacaoconfig.domain.ConfiguracaoAutomacaoInvalidaException;

@RestController
@RequestMapping("/internal/v1")
@SecurityRequirement(name = "synapseToken")
class ConteudoDoAgenteInternalController {

    private final ObterConfiguracaoAutomacaoUseCase obterConfiguracao;
    private final ConteudoDoAgente conteudo;

    ConteudoDoAgenteInternalController(
            ObterConfiguracaoAutomacaoUseCase obterConfiguracao, ConteudoDoAgente conteudo) {
        this.obterConfiguracao = obterConfiguracao;
        this.conteudo = conteudo;
    }

    @GetMapping("/faq/ativas")
    @Operation(
            summary = "Listar perguntas e respostas ativas da base de conhecimento",
            description = "Retorna os itens ativos da FAQ da instância. Sem itens ativos, retorna uma lista vazia.")
    List<ConteudoDoAgente.ItemFaq> faqAtiva() {
        return conteudo.faqAtiva(valor(ConteudoDoAgente.FAQ));
    }

    @GetMapping("/mensagens-sistema")
    @Operation(
            summary = "Listar mensagens de sistema ativas por chave de evento",
            description = "Retorna as mensagens ativas com suas chaves e textos cadastrados, incluindo os marcadores.")
    List<ConteudoDoAgente.Mensagem> mensagensAtivas() {
        return conteudo.mensagensAtivas(valor(ConteudoDoAgente.MENSAGENS));
    }

    @ExceptionHandler(ConfiguracaoAutomacaoInvalidaException.class)
    ProblemDetail configuracaoInvalida(ConfiguracaoAutomacaoInvalidaException erro) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.SERVICE_UNAVAILABLE, erro.getMessage());
    }

    private String valor(String chave) {
        return obterConfiguracao.executar(chave).map(ConfiguracaoAutomacao::valor).orElse("[]");
    }
}
