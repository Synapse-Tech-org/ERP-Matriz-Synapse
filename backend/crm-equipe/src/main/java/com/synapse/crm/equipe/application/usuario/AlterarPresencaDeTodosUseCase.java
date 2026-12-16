package com.synapse.crm.equipe.application.usuario;

import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.synapse.crm.equipe.domain.usuario.MudancaDePresenca;
import com.synapse.crm.equipe.domain.usuario.PresencaAlteradaEmMassa;
import com.synapse.crm.equipe.domain.usuario.PresencaDoUsuarioAlterada;
import com.synapse.crm.equipe.domain.usuario.StatusPresenca;
import com.synapse.crm.sharedkernel.identidade.UsuarioContext;

/**
 * E254: o administrador coloca todos os usuarios ativos num mesmo estado, para testar a distribuicao. Contas de
 * teste ficam de fora; o proprio administrador entra. Uma transacao so; quem ja esta no estado nao ganha historico.
 *
 * <p>Em ONLINE os ajustes PAUSA/OFFLINE vigentes da gestao sao removidos, senao a pessoa continuaria fora do
 * rodizio. Em AUSENTE e OFFLINE os ajustes ficam como estao.
 */
@Service
public class AlterarPresencaDeTodosUseCase {

    static final String MARCADOR = "[PRESENCA_EM_MASSA]";

    private static final Logger log = LoggerFactory.getLogger(AlterarPresencaDeTodosUseCase.class);

    private final FlagDoStatusEmMassa flag;
    private final EquipeRepositorio equipe;
    private final RegistradorDePresenca registrador;
    private final PresencaOperacionalRepositorio ajustes;
    private final UsuarioContext usuario;
    private final ApplicationEventPublisher eventos;
    private final Clock relogio;

    public AlterarPresencaDeTodosUseCase(
            FlagDoStatusEmMassa flag,
            EquipeRepositorio equipe,
            RegistradorDePresenca registrador,
            PresencaOperacionalRepositorio ajustes,
            UsuarioContext usuario,
            ApplicationEventPublisher eventos,
            Clock relogio) {
        this.flag = flag;
        this.equipe = equipe;
        this.registrador = registrador;
        this.ajustes = ajustes;
        this.usuario = usuario;
        this.eventos = eventos;
        this.relogio = relogio;
    }

    /** Somente o papel ADMINISTRADOR: nenhuma permissao delegada alcanca esta operacao. */
    @PreAuthorize("hasRole('ADMINISTRADOR')")
    @Transactional
    public Resultado executar(StatusPresenca status) {
        flag.exigir();
        UUID autor = usuario.atual().id();
        List<UUID> alvos = equipe.travarAtivosOperacionais();

        List<UUID> alterados = alvos.stream()
                .filter(id -> registrador
                        .registrarPorAdministrador(id, status, autor)
                        .filter(MudancaDePresenca::mudou)
                        .isPresent())
                .toList();
        int ajustesLimpos = status == StatusPresenca.ONLINE ? liberarBloqueios(alvos, alterados, autor) : 0;

        if (!alterados.isEmpty()) {
            eventos.publishEvent(new PresencaAlteradaEmMassa(status, alterados));
        }
        Resultado resultado = new Resultado(alterados.size(), alvos.size() - alterados.size(), ajustesLimpos);
        log.info(
                "{} autor={} status={} alterados={} jaEstavam={} ajustesLimpos={}",
                MARCADOR,
                autor,
                status,
                resultado.alterados(),
                resultado.jaEstavam(),
                resultado.ajustesLimpos());
        return resultado;
    }

    private int liberarBloqueios(List<UUID> alvos, List<UUID> alterados, UUID autor) {
        Instant agora = relogio.instant();
        var bloqueios = ajustes.bloqueiosVigentes(alvos, agora);
        bloqueios.forEach((id, ajuste) -> {
            ajustes.remover(id, autor, ajuste, agora);
            // Quem ja estava Online voltou a ser elegivel sem mudar de presenca: a fila e o painel precisam saber.
            if (!alterados.contains(id)) {
                eventos.publishEvent(new PresencaDoUsuarioAlterada(id));
            }
        });
        return bloqueios.size();
    }

    public record Resultado(int alterados, int jaEstavam, int ajustesLimpos) {}
}
