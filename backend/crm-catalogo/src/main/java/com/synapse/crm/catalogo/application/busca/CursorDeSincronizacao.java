package com.synapse.crm.catalogo.application.busca;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.Base64;
import java.util.UUID;

import com.synapse.crm.catalogo.application.FalhaDoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo.Motivo;

/**
 * Posicao da sincronizacao ({@code desde}/{@code proximo}), opaca para a Automacao. Dois modos:
 * <ul>
 *   <li><b>retrato</b> (sem {@code desde}): so ativos, paginado por {@code (atualizado_em, id)};
 *   <li><b>incremental</b>: tudo que mudou depois da posicao, inclusive desativados e excluidos (lapides).
 * </ul>
 * Ao fim de uma rodada o cursor recua {@value #FOLGA_SEGUNDOS} s (transacao que comecou antes e confirmou
 * depois, relogios de replicas): repetir a fronteira e esperado, a copia faz upsert por {@code id}. Entre
 * paginas da mesma rodada nao ha folga, entao a paginacao sempre avanca.
 */
public record CursorDeSincronizacao(boolean incremental, Instant instante, UUID apos) {

    public static final long FOLGA_SEGUNDOS = 1;
    private static final UUID INICIO = new UUID(0, 0);

    public static CursorDeSincronizacao retrato() {
        return new CursorDeSincronizacao(false, Instant.EPOCH, INICIO);
    }

    /** Fim de rodada: incremental a partir de {@code instante} menos a folga. */
    public static CursorDeSincronizacao incrementalComFolga(Instant instante) {
        return new CursorDeSincronizacao(true, instante.minus(Duration.ofSeconds(FOLGA_SEGUNDOS)), INICIO);
    }

    public CursorDeSincronizacao seguinte(Instant instante, UUID id) {
        return new CursorDeSincronizacao(incremental, instante, id);
    }

    public String codificar() {
        String texto = (incremental ? "I" : "R") + "|" + instante + "|" + apos;
        return Base64.getUrlEncoder().withoutPadding().encodeToString(texto.getBytes(StandardCharsets.UTF_8));
    }

    /** @throws FalhaDoCatalogo {@code ENTRADA_INVALIDA} para cursor adulterado */
    public static CursorDeSincronizacao decodificar(String cursor) {
        try {
            String[] partes = new String(Base64.getUrlDecoder().decode(cursor), StandardCharsets.UTF_8).split("\\|");
            if (partes.length != 3 || !(partes[0].equals("I") || partes[0].equals("R"))) {
                throw new FalhaDoCatalogo(Motivo.ENTRADA_INVALIDA);
            }
            return new CursorDeSincronizacao(partes[0].equals("I"), Instant.parse(partes[1]), UUID.fromString(partes[2]));
        } catch (IllegalArgumentException | DateTimeParseException e) {
            throw new FalhaDoCatalogo(Motivo.ENTRADA_INVALIDA);
        }
    }
}
