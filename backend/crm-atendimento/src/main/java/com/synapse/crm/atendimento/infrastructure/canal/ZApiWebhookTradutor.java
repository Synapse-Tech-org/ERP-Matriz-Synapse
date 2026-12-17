package com.synapse.crm.atendimento.infrastructure.canal;

import java.net.URI;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.function.BiFunction;
import java.util.stream.Collectors;

import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;

import com.synapse.crm.atendimento.domain.canal.IdentidadeDeMensagemDoCanal;
import com.synapse.crm.atendimento.domain.canal.TradutorDeCanal;
import com.synapse.crm.atendimento.domain.mensagem.MotivosDeFalhaDeEntrega;
import com.synapse.crm.atendimento.domain.mensagem.StatusEntrega;

/**
 * ACL registrada por opt-in em ZApiEntradaConfig. Autenticacao fica antes do MVC/fila,
 * no filtro dedicado, nunca nos verificadores HMAC do endpoint Meta/Uzapi.
 */
public final class ZApiWebhookTradutor implements TradutorDeCanal {
    private static final List<String> CHAVES_DO_ID_DO_BOTAO = List.of("id", "buttonId", "selectedButtonId");
    private static final List<String> CHAVES_DO_ROTULO_DO_BOTAO = List.of("text", "message", "title", "selectedDisplayText");
    private static final List<String> CHAVES_INTERATIVAS =
            List.of("buttonsResponseMessage", "buttonReply", "listResponseMessage", "pollVote");
    /** Objetos de topo que nao sao escolha do cliente: descarta-los nao e clique perdido. */
    private static final List<String> OBJETOS_NAO_INTERATIVOS = List.of(
            "text", "image", "audio", "video", "document", "sticker", "reaction", "location", "contact", "adContext");
    private final ObjectMapper json;
    private final String instancia;
    private final String namespaceStatus;
    private final boolean repasseHabilitado;

    public ZApiWebhookTradutor(ObjectMapper json, String instancia) { this(json, instancia, null); }

    public ZApiWebhookTradutor(ObjectMapper json, String instancia, String namespaceStatus) {
        this(json, instancia, namespaceStatus, false);
    }

    public ZApiWebhookTradutor(ObjectMapper json, String instancia, String namespaceStatus, boolean repasseHabilitado) {
        this.json = json;
        if (instancia == null || instancia.isBlank()) throw new IllegalArgumentException("INSTANCIA_OBRIGATORIA");
        if (namespaceStatus != null && !List.of("WHATSAPP", "PROCESSAMENTO").contains(namespaceStatus)) {
            throw new IllegalArgumentException("NAMESPACE_NAO_CONFIRMADO");
        }
        this.instancia = instancia;
        this.namespaceStatus = namespaceStatus;
        this.repasseHabilitado = repasseHabilitado;
    }

    @Override public String provedor() { return "z-api"; }
    @Override public boolean tokenDeVerificacaoValido(String token) { return false; }
    @Override public boolean assinaturaValida(String payload, String assinatura, String segredo) { return false; }
    @Override public Optional<RepasseParaAutomacao> repasseSemGrupos(String payload, String assinatura) {
        // So mensagens suportadas de cliente. Nao encaminha status, eco, grupo ou LID-only.
        return repasseHabilitado && !traduzirComDescartes(payload).mensagens().isEmpty()
                ? Optional.of(new RepasseParaAutomacao(payload, null)) : Optional.empty();
    }
    @Override public List<StatusDeEntregaDoCanal> statusDeEntrega(String payload) { return List.of(); }

    @Override public DestinosDoWebhook destinos(String payload) {
        String destino = texto(raiz(payload), "instanceId");
        return new DestinosDoWebhook(1, destino == null ? List.of() : List.of(destino));
    }

    @Override public List<String> idsExternos(String payload) {
        JsonNode no = raiz(payload);
        String id = texto(no, "messageId");
        if (!daInstancia(no)) return List.of();
        // Status tambem entra na fila duravel; nao e aplicado pelo indice global do controller.
        String evento = id == null ? no.toString() : texto(no, "type") + ":" + id;
        if ("DeliveryCallback".equals(texto(no, "type"))) {
            evento += ":" + no.path("momment").asText() + ":" + temErro(no);
        }
        return List.of(new IdentidadeDeMensagemDoCanal(provedor(), instancia, "PROCESSAMENTO", evento).chaveInterna());
    }

    @Override public Optional<IdentidadeDeMensagemDoCanal> identidadeDaMensagem(String payload, String idInterno) {
        JsonNode no = raiz(payload);
        String id = texto(no, "messageId");
        if (!daInstancia(no) || id == null) return Optional.empty();
        var identidade = identidade("WHATSAPP", id);
        return identidade.chaveInterna().equals(idInterno) ? Optional.of(identidade) : Optional.empty();
    }

    @Override public List<StatusComIdentidade> statusComIdentidade(String payload) {
        return statusComIdentidade(payload, null);
    }

    @Override public List<StatusComIdentidade> statusComIdentidade(String payload, Instant recebidoEm) {
        JsonNode no = raiz(payload);
        Instant horario = horario(no);
        // O exemplo do repositorio oficial de DeliveryCallback omite momment. Nao inventar
        // horario do fornecedor nem usar o momento de retry: reutilizar o ingresso persistido.
        if (!no.has("momment") && "DeliveryCallback".equals(texto(no, "type"))) horario = recebidoEm;
        if (!daInstancia(no) || horario == null || !flagsValidas(no) || flag(no, "isGroup") || flag(no, "isNewsletter")) return List.of();
        if ("DeliveryCallback".equals(texto(no, "type"))) {
            String id = texto(no, "messageId");
            if (!deliveryValido(no)) return List.of();
            boolean falhou = temErro(no);
            StatusEntrega estado = falhou ? StatusEntrega.FALHOU : StatusEntrega.ENVIADO;
            return List.of(new StatusComIdentidade(identidade("WHATSAPP", id), estado, horario,
                    falhou ? codigoDoMotivoDaFalha(no) : null));
        }
        if (!"MessageStatusCallback".equals(texto(no, "type")) || namespaceStatus == null) return List.of();
        StatusEntrega estado = switch (no.path("status").asText()) {
            case "SENT" -> StatusEntrega.ENVIADO;
            case "RECEIVED" -> StatusEntrega.ENTREGUE;
            case "READ" -> StatusEntrega.LIDO;
            default -> null;
        };
        if (estado == null || !no.path("ids").isArray()) return List.of();
        List<StatusComIdentidade> saida = new ArrayList<>();
        for (JsonNode item : no.path("ids")) {
            if (!item.isTextual() || !valido(item.asText())) return List.of();
            saida.add(new StatusComIdentidade(identidade(namespaceStatus, item.asText()), estado, horario));
        }
        return List.copyOf(saida);
    }

    @Override public List<String> diagnosticos(String payload) {
        JsonNode no = raiz(payload);
        if (!daInstancia(no) || !"ReceivedCallback".equals(texto(no, "type")) || !temObjetoInterativo(no)) return List.of();
        Traducao traducao = traduzirComDescartes(payload);
        if (traducao.mensagens().isEmpty()) {
            return traducao.descartes().stream().findFirst()
                    .map(item -> List.of("[ZAPI_INTERATIVA_DESCARTADA] motivo=" + item.motivo() + " chaves=" + nomesDasChaves(no)))
                    .orElse(List.of());
        }
        String noTopo = texto(no, "referenceMessageId");
        String noBotao = texto(no.path("buttonReply"), "referenceMessageId");
        return noTopo != null && noBotao != null && !noTopo.equals(noBotao)
                ? List.of("[ZAPI_INTERATIVA_REFERENCIA_DIVERGENTE] chaves=" + nomesDasChaves(no)) : List.of();
    }

    @Override public Traducao traduzirComDescartes(String payload) {
        JsonNode no = raiz(payload);
        if (!daInstancia(no)) return descarte("outro", MotivoDeDescarte.OUTRO_CANAL);
        if (!flagsValidas(no)) return descarte("outro", MotivoDeDescarte.ITEM_MALFORMADO);
        String evento = texto(no, "type");
        if ("MessageStatusCallback".equals(evento)) {
            return namespaceStatus == null ? descarte("status", MotivoDeDescarte.NAMESPACE_NAO_CONFIRMADO)
                    : statusComIdentidade(payload).isEmpty() ? descarte("status", MotivoDeDescarte.TIPO_NAO_SUPORTADO)
                    : Traducao.semDescartes(List.of());
        }
        if ("DeliveryCallback".equals(evento)
                && (!deliveryValido(no) || (no.has("momment") && horario(no) == null)))
            return descarte("delivery", MotivoDeDescarte.ITEM_MALFORMADO);
        if ("DeliveryCallback".equals(evento)) return Traducao.semDescartes(List.of());
        if (!"ReceivedCallback".equals(evento)) return descarte("evento", MotivoDeDescarte.TIPO_NAO_SUPORTADO);
        if (!no.path("fromMe").isBoolean()) return descarte("outro", MotivoDeDescarte.ITEM_MALFORMADO);
        if (flag(no, "fromMe")) return Traducao.semDescartes(List.of());
        if (flag(no, "isGroup")) return descarte("outro", MotivoDeDescarte.GRUPO_NAO_SUPORTADO);
        if (flag(no, "isNewsletter") || flag(no, "isStatusReply") || flag(no, "waitingMessage") || flag(no, "isEdit")) {
            return descarte("outro", MotivoDeDescarte.TIPO_NAO_SUPORTADO);
        }
        String telefone = texto(no, "phone");
        if (telefone == null || !telefone.matches("[1-9][0-9]{7,14}")) return descarte("outro", MotivoDeDescarte.IDENTIDADE_NAO_SUPORTADA);
        String id = texto(no, "messageId");
        Instant horario = horario(no);
        if (id == null || horario == null) return descarte("outro", MotivoDeDescarte.SEM_IDENTIFICADOR);
        String nome = texto(no, "senderName");
        // Resposta interativa tem prioridade sobre text.message, ausente em callbacks oficiais.
        // messageId identifica o voto/clique; pollMessageId/referenceMessageId mantem os papeis distintos.
        List<String> interacoes = CHAVES_INTERATIVAS.stream().filter(no::has).toList();
        if (interacoes.size() > 1) return descarte("resposta_interativa", MotivoDeDescarte.ITEM_MALFORMADO);
        if (!interacoes.isEmpty()) {
            String campo = interacoes.getFirst();
            JsonNode resposta = no.path(campo);
            if ("pollVote".equals(campo)) {
                String pollMessageId = texto(resposta, "pollMessageId");
                JsonNode opcoes = resposta.path("options");
                if (!resposta.isObject() || pollMessageId == null || pollMessageId.isBlank()
                        || !opcoes.isArray() || opcoes.isEmpty())
                    return descarte(campo, MotivoDeDescarte.ITEM_MALFORMADO);
                List<String> rotulos = new ArrayList<>();
                for (JsonNode opcao : opcoes) {
                    String rotulo = texto(opcao, "name");
                    if (!opcao.isObject() || rotulo == null || rotulo.isBlank())
                        return descarte(campo, MotivoDeDescarte.ITEM_MALFORMADO);
                    rotulos.add(rotulo);
                }
                var metadados = json.createObjectNode();
                var interativa = metadados.putObject("respostaInterativa");
                interativa.put("tipo", "ENQUETE").put("pollMessageId", pollMessageId);
                var opcoesPersistidas = interativa.putArray("opcoes");
                rotulos.forEach(opcoesPersistidas::add);
                return comDadosDoEvento(MensagemRecebidaDoCanal.texto(
                        identidade("WHATSAPP", id).chaveInterna(), instancia, telefone, nome,
                        String.join(", ", rotulos), horario), no, metadados);
            }
            boolean respostaDeBotao = !"listResponseMessage".equals(campo);
            String escolha = "buttonReply".equals(campo) ? campoDoBotao(resposta, CHAVES_DO_ID_DO_BOTAO, ZApiWebhookTradutor::texto)
                    : texto(resposta, "buttonsResponseMessage".equals(campo) ? "buttonId" : "selectedRowId");
            String titulo = texto(resposta, "title");
            String rotulo = "buttonReply".equals(campo)
                    ? campoDoBotao(resposta, CHAVES_DO_ROTULO_DO_BOTAO, ZApiWebhookTradutor::conteudo)
                    : conteudo(resposta, "message");
            // No buttonReply a escolha vale mesmo sem rotulo: o identificador vira o texto, marcado nos metadados.
            boolean rotuloAusente = "buttonReply".equals(campo) && escolha != null
                    && CHAVES_DO_ROTULO_DO_BOTAO.stream().allMatch(chave -> vazio(resposta.path(chave)));
            if (rotuloAusente) rotulo = escolha;
            // Em callbacks de lista, o provedor pode deixar message vazio e ainda enviar
            // title com o rótulo selecionado. Não aplicar esse fallback a buttonsResponseMessage.
            if (rotulo == null && "listResponseMessage".equals(campo)) rotulo = titulo;
            if (!resposta.isObject() || escolha == null || rotulo == null
                    || (resposta.hasNonNull("title") && !resposta.path("title").isTextual()))
                return descarte(campo, MotivoDeDescarte.ITEM_MALFORMADO);
            var metadados = json.createObjectNode();
            var interativa = metadados.putObject("respostaInterativa");
            interativa.put("tipo", respostaDeBotao ? "BOTAO" : "LISTA");
            interativa.put("identificador", escolha);
            if (titulo != null) interativa.put("titulo", titulo);
            if (rotuloAusente) metadados.put("rotuloAusente", true);
            return comDadosDoEvento(MensagemRecebidaDoCanal.texto(
                    identidade("WHATSAPP", id).chaveInterna(), instancia, telefone, nome, rotulo, horario), no, metadados);
        }
        String mensagem = conteudo(no.path("text"), "message");
        if (mensagem != null) {
            return comDadosDoEvento(MensagemRecebidaDoCanal.texto(
                    identidade("WHATSAPP", id).chaveInterna(), instancia, telefone, nome, mensagem, horario), no, json.createObjectNode());
        }
        for (String tipo : List.of("document", "image", "audio", "video")) {
            JsonNode midia = no.path(tipo);
            if (!midia.isObject()) continue;
            String url = texto(midia, tipo + "Url");
            if (!urlHttps(url) || (midia.hasNonNull("downloadError")
                    && (!midia.path("downloadError").isTextual() || !midia.path("downloadError").asText().isBlank())))
                return descarte(tipo, MotivoDeDescarte.CONTEUDO_INVALIDO);
            String tipoCrm = switch (tipo) { case "document" -> "DOCUMENTO"; case "image" -> "IMAGEM"; case "audio" -> "AUDIO"; default -> "VIDEO"; };
            return comDadosDoEvento(new MensagemRecebidaDoCanal(
                    identidade("WHATSAPP", id).chaveInterna(), telefone, nome, null, tipoCrm, url,
                    texto(midia, "mimeType"), texto(midia, "fileName"), conteudo(midia, "caption"), horario, instancia),
                    no, json.createObjectNode());
        }
        return descarte("outro", MotivoDeDescarte.TIPO_NAO_SUPORTADO);
    }

    private IdentidadeDeMensagemDoCanal identidade(String namespace, String id) {
        return new IdentidadeDeMensagemDoCanal(provedor(), instancia, namespace, id);
    }

    private Traducao comDadosDoEvento(MensagemRecebidaDoCanal item, JsonNode evento, ObjectNode metadados) {
        // O buttonReply repete a citacao dentro do objeto; o topo prevalece.
        JsonNode citada = evento.hasNonNull("referenceMessageId") ? evento.path("referenceMessageId")
                : evento.path("buttonReply").path("referenceMessageId");
        String referencia = citada.isTextual() && valido(citada.asText()) ? citada.asText() : null;
        if (referencia != null) {
            metadados.putObject("referenciaExterna").put("provedor", provedor()).put("instancia", instancia)
                    .put("namespace", "WHATSAPP").put("valor", referencia);
        }
        var completa = new MensagemRecebidaDoCanal(item.idExterno(), item.telefoneRemetente(), item.nomeExibicao(),
                item.texto(), item.tipo(), item.midiaIdExterno(), item.mimetype(), item.nomeArquivo(), item.legenda(),
                item.enviadoEm(), item.identificadorDestino(), referencia, metadados.isEmpty() ? null : metadados.toString());
        // Uma referencia malformada nao apaga uma resposta valida; o descarte e somente do campo.
        var descartes = !citada.isMissingNode() && !citada.isNull() && referencia == null
                ? List.of(new ItemDescartado("reference", MotivoDeDescarte.CONTEUDO_INVALIDO)) : List.<ItemDescartado>of();
        return new Traducao(List.of(completa), descartes);
    }

    private boolean daInstancia(JsonNode no) { return instancia.equals(texto(no, "instanceId")); }
    private static boolean deliveryValido(JsonNode no) {
        return texto(no, "messageId") != null && texto(no, "zaapId") != null
                && (!no.hasNonNull("error") || no.path("error").isTextual())
                && (!no.hasNonNull("errorCode") || no.path("errorCode").isTextual());
    }
    private static boolean temErro(JsonNode no) {
        return (no.path("error").isTextual() && !no.path("error").asText().isBlank())
                || (no.path("errorCode").isTextual() && !no.path("errorCode").asText().isBlank());
    }
    /** Trecho (em minusculas) do erro que a Z-API manda em DeliveryCallback quando o WhatsApp nao acha o numero. */
    private static final String TEXTO_NUMERO_NAO_ENCONTRADO = "phone number does not exist";
    /**
     * Texto do fornecedor -> codigo estavel do CRM. O texto bruto nunca sai daqui: pode carregar telefone ou
     * conteudo, entao so o codigo segue para a mensagem e para o log. Desconhecido e o codigo generico.
     */
    private static String codigoDoMotivoDaFalha(JsonNode no) {
        String erro = no.path("error").isTextual() ? no.path("error").asText().toLowerCase(java.util.Locale.ROOT) : "";
        return erro.contains(TEXTO_NUMERO_NAO_ENCONTRADO)
                ? MotivosDeFalhaDeEntrega.NUMERO_NAO_ENCONTRADO_NO_WHATSAPP
                : MotivosDeFalhaDeEntrega.ENVIO_RECUSADO_PELO_CANAL;
    }

    private static boolean flagsValidas(JsonNode no) {
        return List.of("isGroup", "isNewsletter", "isStatusReply", "waitingMessage", "isEdit", "fromMe").stream()
                .allMatch(campo -> !no.has(campo) || no.path(campo).isBoolean());
    }
    private static boolean flag(JsonNode no, String campo) { return no.path(campo).isBoolean() && no.path(campo).booleanValue(); }
    /**
     * Valor unico de um {@code buttonReply}, aceitando os nomes alternativos que a Automacao aceita. As chaves
     * preenchidas precisam ser validas e concordar; sem chave preenchida, ou com conflito, devolve nulo.
     */
    private static String campoDoBotao(JsonNode botao, List<String> chaves, BiFunction<JsonNode, String, String> leitura) {
        String valor = null;
        for (String chave : chaves) {
            if (vazio(botao.path(chave))) continue;
            String atual = leitura.apply(botao, chave);
            if (atual == null || (valor != null && !valor.equals(atual))) return null;
            valor = atual;
        }
        return valor;
    }
    private static boolean vazio(JsonNode valor) {
        return valor.isMissingNode() || valor.isNull() || (valor.isTextual() && valor.asText().isBlank());
    }
    private static boolean temObjetoInterativo(JsonNode no) {
        return no.properties().stream().anyMatch(campo -> CHAVES_INTERATIVAS.contains(campo.getKey())
                || (campo.getValue().isObject() && !OBJETOS_NAO_INTERATIVOS.contains(campo.getKey())));
    }
    /** So nomes de campos, um nivel dentro dos objetos. */
    private static String nomesDasChaves(JsonNode no) {
        return no.properties().stream()
                .map(campo -> nomeSeguro(campo.getKey()) + (campo.getValue().isObject()
                        ? campo.getValue().properties().stream().map(interno -> nomeSeguro(interno.getKey()))
                                .sorted().collect(Collectors.joining(",", "{", "}"))
                        : ""))
                .sorted().collect(Collectors.joining(","));
    }
    /** Nome fora do padrao e mascarado: um fornecedor pode usar telefone ou id como chave. */
    private static String nomeSeguro(String nome) { return nome.matches("[A-Za-z_]{1,40}") ? nome : "CAMPO_NAO_PADRONIZADO"; }
    private static boolean valido(String texto) { return texto != null && !texto.isBlank() && texto.chars().noneMatch(Character::isISOControl); }
    private static String texto(JsonNode no, String campo) { JsonNode valor = no.path(campo); return valor.isTextual() && valido(valor.asText()) ? valor.asText() : null; }
    private static String conteudo(JsonNode no, String campo) { JsonNode valor = no.path(campo); return valor.isTextual() && !valor.asText().isBlank() ? valor.asText() : null; }
    private static Instant horario(JsonNode no) {
        JsonNode valor = no.path("momment");
        if (!valor.isIntegralNumber() || !valor.canConvertToLong() || valor.longValue() <= 0) return null;
        try { return Instant.ofEpochMilli(valor.longValue()); } catch (RuntimeException e) { return null; }
    }
    private static boolean urlHttps(String url) {
        if (url == null) return false;
        try { URI uri = URI.create(url); return "https".equals(uri.getScheme()) && uri.getHost() != null && uri.getUserInfo() == null && uri.getFragment() == null; }
        catch (RuntimeException e) { return false; }
    }
    private Traducao descarte(String tipo, MotivoDeDescarte motivo) { return new Traducao(List.of(), List.of(new ItemDescartado(tipo, motivo))); }
    private JsonNode raiz(String payload) {
        try {
            JsonNode no = json.reader().with(DeserializationFeature.FAIL_ON_TRAILING_TOKENS).readTree(payload);
            return no != null && no.isObject() ? no : json.createObjectNode();
        } catch (Exception e) { return json.createObjectNode(); }
    }
}
