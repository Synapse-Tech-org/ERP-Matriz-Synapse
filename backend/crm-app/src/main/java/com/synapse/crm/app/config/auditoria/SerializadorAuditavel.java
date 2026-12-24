package com.synapse.crm.app.config.auditoria;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.stereotype.Component;

/**
 * Serializa uma entidade para {@code dados_antes}/{@code dados_depois} de {@code audit_log},
 * filtrando por allowlist de campos.
 *
 * <p><b>Allowlist, nunca blocklist.</b> Uma blocklist esquece o campo novo que alguem acrescentar
 * amanha — {@code CanalCredencial} ganha um {@code token_ref}, {@code Usuario} tem hash de senha, e
 * ninguem lembra de adicionar o campo novo na lista de exclusao ate um segredo aparecer em
 * {@code audit_log}, que ninguem trata como dado sensivel. Com allowlist, um campo novo no record so
 * aparece na auditoria se alguem decidir explicitamente que ele pode.
 *
 * <p>Entidade sem allowlist declarada falha fechado: {@link #paraJson} devolve {@code null} em vez de
 * serializar todos os campos por padrao. E o mesmo principio de "falhar fechado" que a politica RLS
 * do projeto ja aplica a leitura — aqui protege escrita de auditoria.
 */
@Component
public class SerializadorAuditavel {

    /**
     * Campos permitidos por {@code entidadeTipo}. Adicione uma entrada aqui ao criar um novo caso de
     * uso {@code @Auditable} sobre uma entidade nova — e revise a lista de campos com cuidado: e
     * exatamente aqui que um segredo deixa de vazar.
     */
    private static final Map<String, Set<String>> ALLOWLIST = Map.ofEntries(
            Map.entry("CANCELAMENTO", Set.of("id", "recebidoEm", "repetido")),
            Map.entry("LEAD_DARWIN", Set.of("leadId", "origem", "camposAlterados")),
            Map.entry("TAG", Set.of("id", "nome", "cor", "icone")),
            // papel/ativo entram na Gestao (docs/47): mudanca de papel e desativacao precisam de antes/depois.
            Map.entry("USUARIO", Set.of("id", "nome", "email", "telefone", "cargo", "fotoReferencia", "papel", "ativo",
                    "usuarioTeste")),
            // Resumo da gravacao; o antes/depois completo vai atomicamente para permissao_historico.
            Map.entry("PERMISSAO", Set.of("papel", "usuarioId", "operacao", "revisaoAnterior", "revisao", "excecoes")),
            // Finalizacao em massa: filtros, escopo e resultado. Sem nome de lead, telefone nem mensagem.
            Map.entry("FINALIZACAO_EM_MASSA", Set.of("id", "solicitanteId", "atendenteIds", "periodoInicio",
                    "periodoFim", "fuso", "status", "encontrados", "finalizados", "ignorados", "falhas", "criadaEm",
                    "concluidaEm")),
            // Encaminhar do Chat Interno ao cliente (docs/61): so identificadores, tipo e efeito. Nunca o texto
            // da mensagem, o nome do cliente nem o telefone.
            Map.entry("CHAT_INTERNO_ENCAMINHAMENTO_CLIENTE", Set.of("id", "usuarioId", "conversaId",
                    "mensagemInternaId", "atendimentoId", "leadId", "mensagemExternaId", "tipo", "transferiuOLead",
                    "conviteCriado")),
            // Setores (D2 da Disbrel): estrutura da instancia e quem esta em qual. Sem dado de lead.
            Map.entry("SETOR", Set.of("id", "nome", "recebeDaTriagem", "ativo")),
            Map.entry("USUARIO_SETOR", Set.of("usuarioId", "setorId", "setorIds")),
            // Telefonia (E239): qual ramal ficou com quem. Nunca senha SIP, token da central nem nome do ramal.
            // O pedido de credencial (SOFTPHONE) audita com capturarDados=false e fica fora desta lista de proposito.
            Map.entry("RAMAL_DO_USUARIO", Set.of("usuarioId", "extensionUuid", "ramal")),
            // Catalogo de produtos (E258): a definicao da coluna e estrutura da instancia, sem dado de cliente.
            // Produto e acao em massa auditam com capturarDados=false; o historico do produto e produto_evento.
            Map.entry("COLUNA_DE_PRODUTO", Set.of("id", "chave", "rotulo", "tipo", "opcoes", "ordem", "obrigatoria",
                    "pesquisavel", "visivelParaIa", "largura", "ativa", "versao")));

    private final ObjectMapper mapper;

    public SerializadorAuditavel(ObjectMapper mapper) {
        this.mapper = mapper;
    }

    public String paraJson(String entidadeTipo, Object objeto) {
        if (objeto == null) {
            return null;
        }
        Set<String> permitidos = ALLOWLIST.get(entidadeTipo);
        if (permitidos == null || permitidos.isEmpty()) {
            return null;
        }

        Map<String, Object> campos = mapper.convertValue(objeto, new TypeReference<Map<String, Object>>() {});
        Map<String, Object> filtrados = new LinkedHashMap<>();
        for (String campo : permitidos) {
            if (campos.containsKey(campo)) {
                filtrados.put(campo, campos.get(campo));
            }
        }

        try {
            return mapper.writeValueAsString(filtrados);
        } catch (JsonProcessingException e) {
            return null;
        }
    }
}
