package com.synapse.crm.equipe.application.telefonia;

import java.util.List;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;

import com.synapse.crm.equipe.application.telefonia.ConfiguracaoDoSoftphone.MetodoDtmf;
import com.synapse.crm.equipe.application.telefonia.ConfiguracaoDoSoftphone.Parametros;
import com.synapse.crm.equipe.application.telefonia.ConfiguracaoDoSoftphone.ServidorIce;
import com.synapse.crm.equipe.application.telefonia.FalhaDaTelefonia.Motivo;
import com.synapse.crm.equipe.domain.telefonia.CredencialSip;
import com.synapse.crm.equipe.domain.telefonia.VinculoDeRamal;
import com.synapse.crm.sharedkernel.auditoria.Auditable;
import com.synapse.crm.sharedkernel.identidade.UsuarioAutenticado;
import com.synapse.crm.sharedkernel.identidade.UsuarioContext;

/**
 * Entrega ao navegador o que ele precisa para registrar o ramal do <b>proprio</b> usuario: o ramal sai so do
 * vinculo do usuario autenticado, nunca de um id vindo do cliente. A credencial e buscada na central a cada
 * pedido e nao e guardada em banco, cache nem log; a auditoria registra so quem pediu, quando e de onde.
 *
 * <p>Ponto de aplicacao de {@code telefonia.ligar}: sem a credencial o navegador nao registra, entao nao liga
 * nem recebe ligacao.
 */
@Service
public class ObterSoftphoneUseCase {

    /** Gravacao e da fase 5; nesta fase a janela sempre recebe "desligada". */
    static final String GRAVACAO_DESLIGADA = "desligada";

    private final FlagDaTelefonia flag;
    private final UsuarioContext usuarios;
    private final ConfiguracaoDoSoftphone configuracao;
    private final CentralTelefonica central;
    private final RamalDoUsuarioRepositorio vinculos;
    private final LimiteDeCredencialDoSoftphone limite;

    public ObterSoftphoneUseCase(
            FlagDaTelefonia flag,
            UsuarioContext usuarios,
            ConfiguracaoDoSoftphone configuracao,
            CentralTelefonica central,
            RamalDoUsuarioRepositorio vinculos,
            LimiteDeCredencialDoSoftphone limite) {
        this.flag = flag;
        this.usuarios = usuarios;
        this.configuracao = configuracao;
        this.central = central;
        this.vinculos = vinculos;
        this.limite = limite;
    }

    @PreAuthorize("isAuthenticated() and @capacidades.permite('telefonia.ligar')")
    // capturarDados=false: o retorno carrega a senha SIP e nao deve nem passar pelo serializador de auditoria.
    // O registro guarda quem pediu, quando e de onde; o ramal sai de ramal_do_usuario.
    @Auditable(acao = "OBTER_CREDENCIAL_DO_SOFTPHONE", entidadeTipo = "SOFTPHONE", capturarDados = false)
    public Softphone executar() {
        flag.exigir();
        UsuarioAutenticado eu = usuarios.atual();
        Parametros parametros = configuracao.parametros();
        if (!central.configurada()) {
            throw new FalhaDaTelefonia(Motivo.TELEFONIA_NAO_CONFIGURADA);
        }
        VinculoDeRamal vinculo = vinculos.doUsuario(eu.id())
                .orElseThrow(() -> new FalhaDaTelefonia(Motivo.SEM_RAMAL));
        limite.consumir(eu.id());
        CredencialSip credencial = central.credencialSip(vinculo.extensionUuid());
        String dominio = credencial.dominioParaRegistro(parametros.dominioDaConta())
                .orElseThrow(() -> new FalhaDaTelefonia(Motivo.TELEFONIA_NAO_CONFIGURADA));
        return new Softphone(vinculo.ramal(), credencial.usuario(), credencial.senha(), dominio,
                parametros.wssUrl(), parametros.iceServers(), parametros.metodoDtmf(), parametros.prefixoDeSaida(),
                GRAVACAO_DESLIGADA);
    }

    /** Resposta do softphone. Segredo em {@code senhaSip}: o {@link #toString()} nao o revela. */
    public record Softphone(
            String ramal,
            String usuarioSip,
            String senhaSip,
            String dominioSip,
            String wssUrl,
            List<ServidorIce> iceServers,
            MetodoDtmf metodoDtmf,
            String prefixoDeSaida,
            String modoDeGravacao) {

        @Override
        public String toString() {
            return "Softphone[ramal=" + ramal + ", credencial=redigida]";
        }
    }
}
