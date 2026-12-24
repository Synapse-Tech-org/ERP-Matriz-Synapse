package com.synapse.crm.catalogo.application.produto;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.Base64;
import java.util.Objects;
import java.util.UUID;

import com.synapse.crm.catalogo.application.FalhaDoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo.Motivo;

/**
 * Posicao da lista keyset: o valor da ordenacao e o {@code id} do ultimo item entregue. Opaco para quem chama
 * (base64url de {@code <ordem>:<id>:<valor>}); a ordem vai junto para um cursor de "-nome" nao ser aplicado a
 * uma lista por "atualizado". Cursor adulterado ou de outra ordem → 400 {@code ENTRADA_INVALIDA}.
 *
 * @param valor {@code nome_ordem} ou {@code atualizado_em} (ISO-8601, com microssegundos)
 */
public record CursorDaLista(OrdemDaLista ordem, UUID id, String valor) {

    private static final String SEPARADOR = ":";

    public CursorDaLista {
        Objects.requireNonNull(ordem, "ordem");
        Objects.requireNonNull(id, "id");
        Objects.requireNonNull(valor, "valor");
    }

    public static CursorDaLista apos(OrdemDaLista ordem, ProdutoGravado ultimo) {
        String valor = ordem.porNome() ? ultimo.nomeOrdem() : ultimo.atualizadoEm().toString();
        return new CursorDaLista(ordem, ultimo.id(), valor);
    }

    public String codificar() {
        String texto = ordem.parametro() + SEPARADOR + id + SEPARADOR + valor;
        return Base64.getUrlEncoder().withoutPadding().encodeToString(texto.getBytes(StandardCharsets.UTF_8));
    }

    public static CursorDaLista decodificar(String cursor, OrdemDaLista ordemPedida) {
        try {
            String texto = new String(Base64.getUrlDecoder().decode(cursor), StandardCharsets.UTF_8);
            String[] partes = texto.split(SEPARADOR, 3);
            if (partes.length != 3 || OrdemDaLista.de(partes[0]) != ordemPedida) {
                throw new FalhaDoCatalogo(Motivo.ENTRADA_INVALIDA);
            }
            CursorDaLista lido = new CursorDaLista(ordemPedida, UUID.fromString(partes[1]), partes[2]);
            lido.instante();
            return lido;
        } catch (IllegalArgumentException | DateTimeParseException e) {
            throw new FalhaDoCatalogo(Motivo.ENTRADA_INVALIDA);
        }
    }

    /** O valor como instante, nas ordens por atualizacao; {@code null} nas ordens por nome. */
    public Instant instante() {
        return ordem.porNome() ? null : Instant.parse(valor);
    }
}
