package com.synapse.crm.catalogo.domain;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.net.URI;
import java.net.URISyntaxException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.function.Function;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

import com.synapse.crm.catalogo.domain.ErroDeCampo.Motivo;

/**
 * O conteudo de {@code produto.valores} ja validado e normalizado contra as colunas do catalogo (desenho,
 * secao 2). So existe valido: a unica porta de entrada e {@link #validar}, que devolve tambem os erros por
 * campo — a API transforma em 422 {@code VALORES_INVALIDOS}; a importacao, em recusa da linha.
 *
 * <p>Entrada aceita tanto o que vem do JSON (texto, numero, booleano) quanto texto de celula: numero e dinheiro
 * pt-BR e sim/nao escritos por gente passam por {@link LeituraDeTexto}. Saida, por tipo: TEXTO, TEXTO_LONGO,
 * LISTA e URL como {@code String}; NUMERO e MOEDA como {@link BigDecimal} (MOEDA sempre com 2 casas,
 * arredondada meio-para-cima); SIM_NAO como {@link Boolean}. Valor vazio ({@code null} ou texto em branco)
 * significa "sem valor" e nao entra no mapa.
 *
 * <p>So as colunas <b>ativas</b> e que guardam valor ({@link ColunaDoProduto#guardaValor()}) sao aceitas.
 * Coluna desativada preserva o valor gravado, mas isso e responsabilidade de quem grava: mescle o que ja
 * existe para colunas inativas depois de validar a entrada, nunca antes.
 */
public final class ValoresDoProduto {

    public static final int MAXIMO_TEXTO = 500;
    public static final int MAXIMO_TEXTO_LONGO = 5_000;
    public static final int MAXIMO_URL = 2_000;
    public static final int MAXIMO_BYTES = 64 * 1024;
    public static final BigDecimal MOEDA_MAXIMA = new BigDecimal("999999999.99");
    /** 10^15: acima disso o {@code Number} do navegador perde unidades. */
    public static final BigDecimal NUMERO_LIMITE = BigDecimal.TEN.pow(15);

    private static final ValoresDoProduto VAZIOS = new ValoresDoProduto(Map.of());
    private static final Pattern URL_HTTP = Pattern.compile("^(?i:https?)://\\S+$");

    private final Map<String, Object> valores;

    private ValoresDoProduto(Map<String, Object> valores) {
        this.valores = Collections.unmodifiableMap(valores);
    }

    public static ValoresDoProduto vazios() {
        return VAZIOS;
    }

    /**
     * @param entrada chave da coluna → valor bruto; {@code null} vale como vazio
     * @param colunas todas as colunas do catalogo; so as ativas que guardam valor participam
     */
    public static Validacao validar(Map<String, ?> entrada, Collection<ColunaDoProduto> colunas) {
        Map<String, ColunaDoProduto> porChave = colunas.stream()
                .filter(ColunaDoProduto::guardaValor)
                .sorted(Comparator.comparingInt(ColunaDoProduto::ordem))
                .collect(Collectors.toMap(ColunaDoProduto::chave, Function.identity(), (a, b) -> a,
                        LinkedHashMap::new));
        Map<String, ?> bruto = entrada == null ? Map.of() : entrada;
        List<ErroDeCampo> erros = new ArrayList<>();
        bruto.keySet().stream()
                .filter(chave -> !porChave.containsKey(chave))
                .map(chave -> new ErroDeCampo(String.valueOf(chave), Motivo.COLUNA_INEXISTENTE))
                .forEach(erros::add);
        Map<String, Object> validos = new LinkedHashMap<>();
        porChave.values().forEach(coluna -> normalizar(coluna, bruto.get(coluna.chave()))
                .ifPresentOrElse(
                        resultado -> resultado.registrar(coluna.chave(), validos, erros),
                        () -> exigirSeObrigatoria(coluna, erros)));
        if (tamanhoEmJson(validos) > MAXIMO_BYTES) {
            erros.add(new ErroDeCampo(ErroDeCampo.CAMPO_VALORES, Motivo.VALORES_GRANDES_DEMAIS));
        }
        return new Validacao(new ValoresDoProduto(validos), List.copyOf(erros));
    }

    /** Somente leitura, na ordem das colunas. */
    public Map<String, Object> comoMapa() {
        return valores;
    }

    public Optional<Object> valor(String chave) {
        return Optional.ofNullable(valores.get(chave));
    }

    public boolean vazio() {
        return valores.isEmpty();
    }

    @Override
    public boolean equals(Object outro) {
        return outro instanceof ValoresDoProduto v && valores.equals(v.valores);
    }

    @Override
    public int hashCode() {
        return valores.hashCode();
    }

    @Override
    public String toString() {
        return "ValoresDoProduto" + valores.keySet();
    }

    /**
     * @param valores so os campos validos; com erro, a entrada inteira deve ser recusada
     */
    public record Validacao(ValoresDoProduto valores, List<ErroDeCampo> erros) {

        public Validacao {
            Objects.requireNonNull(valores, "valores");
            erros = List.copyOf(erros);
        }

        public boolean valida() {
            return erros.isEmpty();
        }
    }

    /** Valor normalizado ou motivo da recusa. Vazio (sem {@code Resultado}) quando nao ha valor. */
    private record Resultado(Object valor, Motivo erro) {

        static Optional<Resultado> ok(Object valor) {
            return Optional.of(new Resultado(valor, null));
        }

        static Optional<Resultado> recusa(Motivo motivo) {
            return Optional.of(new Resultado(null, motivo));
        }

        void registrar(String chave, Map<String, Object> validos, List<ErroDeCampo> erros) {
            if (erro == null) {
                validos.put(chave, valor);
            } else {
                erros.add(new ErroDeCampo(chave, erro));
            }
        }
    }

    private static void exigirSeObrigatoria(ColunaDoProduto coluna, List<ErroDeCampo> erros) {
        if (coluna.obrigatoria()) {
            erros.add(new ErroDeCampo(coluna.chave(), Motivo.OBRIGATORIO));
        }
    }

    private static Optional<Resultado> normalizar(ColunaDoProduto coluna, Object bruto) {
        if (bruto == null || (bruto instanceof String s && s.isBlank())) {
            return Optional.empty();
        }
        return switch (coluna.tipo()) {
            case TEXTO -> texto(bruto, MAXIMO_TEXTO);
            case TEXTO_LONGO -> texto(bruto, MAXIMO_TEXTO_LONGO);
            case NUMERO -> numero(bruto);
            case MOEDA -> moeda(bruto);
            case SIM_NAO -> simNao(bruto);
            case LISTA -> opcao(bruto, coluna.opcoes());
            case URL -> url(bruto);
        };
    }

    private static Optional<Resultado> texto(Object bruto, int maximo) {
        return comoTexto(bruto)
                .map(texto -> texto.length() > maximo
                        ? Resultado.recusa(Motivo.TEXTO_GRANDE_DEMAIS)
                        : Resultado.ok(texto))
                .orElseGet(() -> Resultado.recusa(Motivo.TEXTO_INVALIDO));
    }

    private static Optional<Resultado> numero(Object bruto) {
        return decimal(bruto)
                .map(n -> n.abs().compareTo(NUMERO_LIMITE) >= 0
                        ? Resultado.recusa(Motivo.NUMERO_FORA_DA_FAIXA)
                        : Resultado.ok(semZerosInuteis(n)))
                .orElseGet(() -> Resultado.recusa(Motivo.NUMERO_INVALIDO));
    }

    private static Optional<Resultado> moeda(Object bruto) {
        return decimal(bruto)
                .map(n -> n.setScale(2, RoundingMode.HALF_UP))
                .map(n -> n.signum() < 0 || n.compareTo(MOEDA_MAXIMA) > 0
                        ? Resultado.recusa(Motivo.MOEDA_FORA_DA_FAIXA)
                        : Resultado.ok(n))
                .orElseGet(() -> Resultado.recusa(Motivo.NUMERO_INVALIDO));
    }

    private static Optional<Resultado> simNao(Object bruto) {
        Optional<Boolean> lido = switch (bruto) {
            case Boolean b -> Optional.of(b);
            case Number n -> decimal(n).flatMap(d -> LeituraDeTexto.simNao(d.stripTrailingZeros().toPlainString()));
            case String s -> LeituraDeTexto.simNao(s);
            default -> Optional.empty();
        };
        return lido.map(Resultado::ok).orElseGet(() -> Resultado.recusa(Motivo.SIM_NAO_INVALIDO));
    }

    private static Optional<Resultado> opcao(Object bruto, List<String> opcoes) {
        Optional<String> texto = comoTexto(bruto);
        Optional<String> exata = texto.filter(opcoes::contains);
        Optional<String> equivalente = exata.isPresent() ? exata : texto.flatMap(t -> opcoes.stream()
                .filter(o -> TextoDeBusca.normalizar(o).equals(TextoDeBusca.normalizar(t)))
                .findFirst());
        return equivalente.map(Resultado::ok).orElseGet(() -> Resultado.recusa(Motivo.OPCAO_INVALIDA));
    }

    private static Optional<Resultado> url(Object bruto) {
        return comoTexto(bruto)
                .filter(u -> u.length() <= MAXIMO_URL && URL_HTTP.matcher(u).matches() && temHost(u))
                .map(Resultado::ok)
                .orElseGet(() -> Resultado.recusa(Motivo.URL_INVALIDA));
    }

    private static boolean temHost(String url) {
        try {
            String host = new URI(url).getHost();
            return host != null && !host.isBlank();
        } catch (URISyntaxException e) {
            return false;
        }
    }

    /** Texto aparado; numero e booleano viram texto; lista e objeto nao. */
    private static Optional<String> comoTexto(Object bruto) {
        return switch (bruto) {
            case String s -> Optional.of(s.strip());
            case Number n -> decimal(n).map(d -> semZerosInuteis(d).toPlainString());
            case Boolean b -> Optional.of(b.toString());
            default -> Optional.empty();
        };
    }

    private static Optional<BigDecimal> decimal(Object bruto) {
        return switch (bruto) {
            case BigDecimal d -> Optional.of(d);
            case Double d when d.isNaN() || d.isInfinite() -> Optional.empty();
            case Float f when f.isNaN() || f.isInfinite() -> Optional.empty();
            case Number n -> Optional.of(new BigDecimal(n.toString()));
            case String s -> LeituraDeTexto.numero(s);
            default -> Optional.empty();
        };
    }

    /** {@code 12.500} vira {@code 12.5}; {@code 1E+3} vira {@code 1000}. */
    private static BigDecimal semZerosInuteis(BigDecimal numero) {
        BigDecimal sem = numero.stripTrailingZeros();
        return sem.scale() < 0 ? sem.setScale(0) : sem;
    }

    /** Estimativa por cima do JSON em UTF-8: chaves e textos entre aspas, separadores, chaves do objeto. */
    private static int tamanhoEmJson(Map<String, Object> valores) {
        int total = 2;
        for (Map.Entry<String, Object> entrada : valores.entrySet()) {
            total += bytes(entrada.getKey()) + 4;
            Object valor = entrada.getValue();
            total += valor instanceof String s ? bytes(s) + 2 : String.valueOf(valor).length();
        }
        return total;
    }

    private static int bytes(String texto) {
        return texto.getBytes(StandardCharsets.UTF_8).length;
    }
}
