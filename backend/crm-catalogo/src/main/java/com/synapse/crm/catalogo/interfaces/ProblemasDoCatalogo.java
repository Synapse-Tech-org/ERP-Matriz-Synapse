package com.synapse.crm.catalogo.interfaces;

import static org.springframework.http.HttpStatus.BAD_REQUEST;
import static org.springframework.http.HttpStatus.CONFLICT;
import static org.springframework.http.HttpStatus.NOT_FOUND;
import static org.springframework.http.HttpStatus.PAYLOAD_TOO_LARGE;
import static org.springframework.http.HttpStatus.SERVICE_UNAVAILABLE;
import static org.springframework.http.HttpStatus.UNPROCESSABLE_ENTITY;
import static org.springframework.http.HttpStatus.UNSUPPORTED_MEDIA_TYPE;

import java.net.URI;
import java.util.Locale;

import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

import com.synapse.crm.catalogo.application.FalhaDoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo.Motivo;

/**
 * RFC 7807 para o catalogo (desenho, secao 3.6). Restrito aos controllers do pacote do catalogo: nenhuma
 * outra rota muda de forma.
 *
 * <p>{@code type} = {@value #BASE}{@code <motivo-em-kebab>}, {@code codigo} = {@code CATALOGO_<MOTIVO>} (para
 * todos os motivos, sem excecao — inclusive {@code CATALOGO_CATALOGO_DESLIGADO}). As propriedades extras da
 * falha sao copiadas como vieram. 503 leva {@code Retry-After: 5}. O {@code detail} e texto para o usuario:
 * nunca nome de arquivo, celula, URL assinada ou pilha.
 */
@RestControllerAdvice(basePackages = "com.synapse.crm.catalogo")
class ProblemasDoCatalogo {

    static final String BASE = "https://synapse.crm/problemas/catalogo/";
    static final String PREFIXO_DO_CODIGO = "CATALOGO_";
    static final String SEGUNDOS_PARA_TENTAR_DE_NOVO = "5";

    @ExceptionHandler(FalhaDoCatalogo.class)
    ResponseEntity<ProblemDetail> tratar(FalhaDoCatalogo falha) {
        Descricao descricao = descrever(falha.motivo());
        ProblemDetail problema = ProblemDetail.forStatusAndDetail(
                descricao.status(), falha.detalhe().orElse(descricao.detalhe()));
        problema.setType(URI.create(BASE + falha.motivo().name().toLowerCase(Locale.ROOT).replace('_', '-')));
        problema.setTitle(descricao.titulo());
        falha.propriedades().forEach(problema::setProperty);
        problema.setProperty("codigo", PREFIXO_DO_CODIGO + falha.motivo().name());
        var resposta = ResponseEntity.status(descricao.status());
        if (descricao.status() == SERVICE_UNAVAILABLE) {
            resposta.header(HttpHeaders.RETRY_AFTER, SEGUNDOS_PARA_TENTAR_DE_NOVO);
        }
        return resposta.body(problema);
    }

    /**
     * JSON malformado ou de tipo errado num corpo do catalogo: 400 {@code ENTRADA_INVALIDA} sem repetir nada do corpo.
     * Sem este handler o {@code DefaultHandlerExceptionResolver} loga a mensagem do Jackson em WARN, e ela traz trechos
     * do que foi enviado (ex.: {@code from String "..."}).
     */
    @ExceptionHandler(HttpMessageNotReadableException.class)
    ResponseEntity<ProblemDetail> corpoIlegivel(HttpMessageNotReadableException ignorada) {
        return tratar(new FalhaDoCatalogo(Motivo.ENTRADA_INVALIDA));
    }

    record Descricao(HttpStatus status, String titulo, String detalhe) {}

    /** Exaustivo e sem {@code default} de proposito: motivo novo nao compila ate ganhar status e texto. */
    static Descricao descrever(Motivo motivo) {
        return switch (motivo) {
            case CATALOGO_DESLIGADO -> new Descricao(NOT_FOUND, "Catálogo indisponível",
                    "O catálogo de produtos não está habilitado nesta instância.");
            case NAO_ENCONTRADO -> new Descricao(NOT_FOUND, "Não encontrado",
                    "O item pedido não existe ou foi removido.");
            case ENTRADA_INVALIDA -> new Descricao(BAD_REQUEST, "Requisição inválida",
                    "Os dados enviados não puderam ser aceitos.");
            case FILTRO_INVALIDO -> new Descricao(BAD_REQUEST, "Filtro inválido",
                    "O filtro usa uma coluna que não existe ou não pode ser filtrada.");
            case CONFLITO_DE_VERSAO -> new Descricao(CONFLICT, "Alterado por outra pessoa",
                    "Alguém alterou este item depois que você o abriu.");
            case CODIGO_EM_USO -> new Descricao(CONFLICT, "Código em uso", "Já existe outro produto com este código.");
            case IMPORTACAO_EM_ANDAMENTO -> new Descricao(CONFLICT, "Importação em andamento",
                    "Já existe uma importação em andamento. Aguarde terminar para enviar outra.");
            case EXPORTACAO_EM_ANDAMENTO -> new Descricao(CONFLICT, "Exportação em andamento",
                    "Você já tem uma exportação sendo gerada. Aguarde terminar para pedir outra.");
            case ENVIOS_DE_FOTO_PENDENTES -> new Descricao(CONFLICT, "Envios de foto pendentes",
                    "Este produto já tem envios de foto aguardando. Conclua um deles ou tente de novo mais tarde.");
            case IMPORTACOES_ABERTAS -> new Descricao(CONFLICT, "Importações em aberto",
                    "Você já tem importações enviadas e não processadas. Processe ou cancele uma delas antes de "
                            + "enviar outra.");
            case ARQUIVO_GRANDE_DEMAIS -> new Descricao(PAYLOAD_TOO_LARGE, "Arquivo grande demais",
                    "O arquivo passa do tamanho máximo permitido.");
            case TIPO_DE_ARQUIVO -> new Descricao(UNSUPPORTED_MEDIA_TYPE, "Tipo de arquivo não aceito",
                    "Este tipo de arquivo não é aceito aqui.");
            case VALORES_INVALIDOS -> recusa("Valores inválidos",
                    "Alguns valores não foram aceitos. Confira os campos indicados.");
            case LIMITE_DE_COLUNAS -> recusa("Limite de colunas", "O catálogo já tem o número máximo de colunas ativas.");
            case COLUNA_FIXA -> recusa("Coluna fixa",
                    "Esta coluna é fixa: só o rótulo, a largura e a visibilidade para a IA podem mudar.");
            case TIPO_INCOMPATIVEL -> recusa("Tipo incompatível", "Há produtos com valores que não cabem no novo tipo.");
            case OPCAO_EM_USO -> recusa("Opção em uso", "Há produtos usando a opção que você quer remover.");
            case OBRIGATORIA_COM_VAZIOS -> recusa("Coluna com produtos vazios",
                    "Há produtos sem valor nesta coluna. Preencha antes de torná-la obrigatória.");
            case CAMPO_DO_ERP -> recusa("Campo do ERP", "Este campo vem do ERP e não pode ser alterado aqui.");
            case PLANILHA_INVALIDA -> recusa("Planilha inválida", "Não foi possível ler esta planilha.");
            case PLANILHA_NAO_PUBLICA -> recusa("Planilha não pública",
                    "Esta planilha não está pública. No Google Sheets, clique em Compartilhar → Acesso geral → "
                            + "Qualquer pessoa com o link (Leitor) e tente de novo.");
            case LINK_INVALIDO -> recusa("Link inválido",
                    "Use o link de uma planilha do Google Sheets (docs.google.com/spreadsheets/d/...).");
            case STORAGE_INDISPONIVEL -> new Descricao(SERVICE_UNAVAILABLE, "Armazenamento indisponível",
                    "O armazenamento de arquivos está indisponível. Tente de novo em instantes.");
            case GOOGLE_INDISPONIVEL -> new Descricao(SERVICE_UNAVAILABLE, "Google Sheets indisponível",
                    "Não foi possível falar com o Google Sheets agora. Tente de novo em instantes.");
            case LEITURA_DE_PLANILHA_OCUPADA -> new Descricao(SERVICE_UNAVAILABLE, "Leitura de planilhas ocupada",
                    "Outras planilhas estão sendo lidas agora. Tente de novo em instantes.");
        };
    }

    private static Descricao recusa(String titulo, String detalhe) {
        return new Descricao(UNPROCESSABLE_ENTITY, titulo, detalhe);
    }
}
