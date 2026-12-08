package com.synapse.crm.equipe.application.telefonia;

import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;

import com.synapse.crm.equipe.domain.telefonia.RamalDaCentral;

/**
 * Ramais da central para o seletor de Equipe, com quem ja usa cada um. Sem nenhum campo de credencial: a
 * credencial so sai pelo softphone, para o proprio dono do ramal.
 */
@Service
public class ListarRamaisDaCentralUseCase {

    private final FlagDaTelefonia flag;
    private final CentralTelefonica central;
    private final RamalDoUsuarioRepositorio vinculos;

    public ListarRamaisDaCentralUseCase(
            FlagDaTelefonia flag, CentralTelefonica central, RamalDoUsuarioRepositorio vinculos) {
        this.flag = flag;
        this.central = central;
        this.vinculos = vinculos;
    }

    @PreAuthorize("hasAnyRole('SUBGESTOR','GESTOR','ADMINISTRADOR') and @capacidades.permite('equipe.editar')")
    public List<RamalParaSelecao> executar() {
        flag.exigir();
        List<RamalDaCentral> ramais = central.listarRamais();
        Map<UUID, UUID> donos = vinculos.donosPorRamal();
        return ramais.stream()
                .map(r -> new RamalParaSelecao(r.extensionUuid(), r.ramal(), r.nome(), r.habilitado(), r.suspenso(),
                        donos.get(r.extensionUuid())))
                .sorted(Comparator.comparing(RamalParaSelecao::ramal))
                .toList();
    }

    /** {@code vinculadoA}: usuario que ja tem este ramal, ou {@code null}. */
    public record RamalParaSelecao(
            UUID extensionUuid, String ramal, String nome, boolean habilitado, boolean suspenso, UUID vinculadoA) {}
}
