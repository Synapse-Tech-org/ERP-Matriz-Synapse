package com.synapse.crm.equipe.application.setor;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.util.Arrays;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;

import com.synapse.crm.equipe.application.permissao.AlvoDePermissaoNaoEncontradoException;
import com.synapse.crm.equipe.application.usuario.AlcadaSobreIntegrantes;
import com.synapse.crm.equipe.application.usuario.EquipeRepositorio;
import com.synapse.crm.equipe.domain.permissao.ConcessaoNegadaException;
import com.synapse.crm.equipe.domain.permissao.ConcessaoNegadaException.Codigo;
import com.synapse.crm.equipe.domain.setor.AtribuicaoDeSetor;
import com.synapse.crm.equipe.domain.setor.NomeDeSetorInvalidoException;
import com.synapse.crm.equipe.domain.setor.PedidoDeSetoresInvalidoException;
import com.synapse.crm.equipe.domain.setor.Setor;
import com.synapse.crm.equipe.domain.setor.SetorInativoException;
import com.synapse.crm.equipe.domain.setor.SetorNaoEncontradoException;
import com.synapse.crm.equipe.domain.setor.SetoresDoUsuario;
import com.synapse.crm.equipe.domain.usuario.StatusPresenca;
import com.synapse.crm.equipe.domain.usuario.Usuario;
import com.synapse.crm.sharedkernel.identidade.PapelUsuario;
import com.synapse.crm.sharedkernel.identidade.UsuarioAutenticado;

class SetorUseCasesTest {

    private final HabilitacaoDeSetores habilitacao = Mockito.mock(HabilitacaoDeSetores.class);
    private final SetorRepositorio setores = Mockito.mock(SetorRepositorio.class);
    private final EquipeRepositorio equipe = Mockito.mock(EquipeRepositorio.class);
    private final AlcadaSobreIntegrantes alcada = Mockito.mock(AlcadaSobreIntegrantes.class);

    private final UUID gestor = UUID.randomUUID();
    private final UUID ana = UUID.randomUUID();
    private final UUID vendas = UUID.randomUUID();
    private final UUID suporte = UUID.randomUUID();

    private final ListarSetoresUseCase listar = new ListarSetoresUseCase(habilitacao, setores);
    private final CriarSetorUseCase criar = new CriarSetorUseCase(habilitacao, setores);
    private final AtualizarSetorUseCase atualizar = new AtualizarSetorUseCase(habilitacao, setores);
    private final AtribuirSetorAoUsuarioUseCase atribuir =
            new AtribuirSetorAoUsuarioUseCase(habilitacao, setores, equipe, alcada);

    @BeforeEach
    void ligarCapacidade() {
        // Cada use case chama exigir(); com o mock puro o default do interface nao roda, entao o encaminhamos.
        Mockito.doCallRealMethod().when(habilitacao).exigir();
        when(habilitacao.habilitada()).thenReturn(true);
        when(alcada.atual()).thenReturn(new UsuarioAutenticado(gestor, PapelUsuario.GESTOR, false));
    }

    private Usuario atendente(UUID id) {
        return new Usuario(
                id, "Ana", "ana@example.invalid", "hash", PapelUsuario.ATENDENTE,
                StatusPresenca.ONLINE, true, true, null, null, null, null);
    }

    private void anaExiste() {
        when(equipe.travarParaAlteracao(ana)).thenReturn(Optional.of(atendente(ana)));
    }

    private void setorAtivo(UUID id, String nome) {
        when(setores.porId(id)).thenReturn(Optional.of(new Setor(id, nome, true, true, 0)));
    }

    // --- capacidade desligada: nada acontece, nada e lido -------------------------------------------------

    @Test
    void comACapacidadeDesligadaNenhumUseCaseTocaOBanco() {
        when(habilitacao.habilitada()).thenReturn(false);

        assertThatThrownBy(listar::executar).isInstanceOf(SetoresDesligadosException.class);
        assertThatThrownBy(() -> criar.executar("Vendas", true)).isInstanceOf(SetoresDesligadosException.class);
        assertThatThrownBy(() -> atualizar.executar(vendas, "Vendas", true, true))
                .isInstanceOf(SetoresDesligadosException.class);
        assertThatThrownBy(() -> atribuir.executar(ana, vendas)).isInstanceOf(SetoresDesligadosException.class);
        assertThatThrownBy(() -> atribuir.executarVarios(ana, List.of(vendas)))
                .isInstanceOf(SetoresDesligadosException.class);

        verifyNoInteractions(setores, equipe);
    }

    // --- nome ---------------------------------------------------------------------------------------------

    @Test
    void nomeVazioOuSoComEspacosERecusadoAntesDoBanco() {
        assertThatThrownBy(() -> criar.executar("   ", true)).isInstanceOf(NomeDeSetorInvalidoException.class);
        assertThatThrownBy(() -> criar.executar(null, true)).isInstanceOf(NomeDeSetorInvalidoException.class);
        verify(setores, never()).criar(anyString(), anyBoolean());
    }

    @Test
    void nomeLongoDemaisERecusado() {
        assertThatThrownBy(() -> criar.executar("x".repeat(Setor.TAMANHO_MAXIMO_DO_NOME + 1), true))
                .isInstanceOf(NomeDeSetorInvalidoException.class);
    }

    @Test
    void criaComONomeSemEspacosNasPontas() {
        Setor criado = new Setor(vendas, "Vendas", false, true, 0);
        when(setores.criar("Vendas", false)).thenReturn(criado);

        assertThat(criar.executar("  Vendas ", false)).isEqualTo(criado);
    }

    @Test
    void atualizarSetorInexistenteViraNaoEncontrado() {
        when(setores.atualizar(vendas, "Vendas", true, true)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> atualizar.executar(vendas, "Vendas", true, true))
                .isInstanceOf(SetorNaoEncontradoException.class);
    }

    @Test
    void listarDevolveSetoresEAtribuicoes() {
        Setor setor = new Setor(vendas, "Vendas", true, true, 1);
        AtribuicaoDeSetor atribuicao = new AtribuicaoDeSetor(ana, vendas);
        when(setores.listar()).thenReturn(List.of(setor));
        when(setores.listarAtribuicoes()).thenReturn(List.of(atribuicao));

        VisaoDeSetores visao = listar.executar();

        assertThat(visao.setores()).containsExactly(setor);
        assertThat(visao.atribuicoes()).containsExactly(atribuicao);
    }

    // --- atribuicao pela rota antiga: um setor, ou nenhum -------------------------------------------------

    @Test
    void atribuiRespeitandoAAlcadaSobreOAlvo() {
        anaExiste();
        setorAtivo(vendas, "Vendas");
        when(setores.setoresDoUsuario(ana)).thenReturn(List.of(), List.of(vendas));

        SetoresDoUsuario resultado = atribuir.executar(ana, vendas);

        assertThat(resultado).isEqualTo(new SetoresDoUsuario(ana, List.of(vendas)));
        verify(alcada).exigirAlvo(ana, PapelUsuario.ATENDENTE);
        verify(setores).substituir(ana, List.of(vendas), gestor);
    }

    @Test
    void foraDaAlcadaNaoGravaNada() {
        anaExiste();
        doThrow(new ConcessaoNegadaException(Codigo.ALVO_FORA_DA_ALCADA)).when(alcada).exigirAlvo(any(), any());

        assertThatThrownBy(() -> atribuir.executar(ana, vendas)).isInstanceOf(ConcessaoNegadaException.class);
        assertThatThrownBy(() -> atribuir.executarVarios(ana, List.of(vendas)))
                .isInstanceOf(ConcessaoNegadaException.class);

        verify(setores, never()).substituir(any(), anyList(), any());
    }

    @Test
    void usuarioInexistenteViraNaoEncontrado() {
        when(equipe.travarParaAlteracao(ana)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> atribuir.executar(ana, vendas))
                .isInstanceOf(AlvoDePermissaoNaoEncontradoException.class);
        assertThatThrownBy(() -> atribuir.executarVarios(ana, List.of(vendas)))
                .isInstanceOf(AlvoDePermissaoNaoEncontradoException.class);
        verify(setores, never()).substituir(any(), anyList(), any());
    }

    @Test
    void setorInexistenteNaoAtribui() {
        anaExiste();
        when(setores.setoresDoUsuario(ana)).thenReturn(List.of());
        when(setores.porId(vendas)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> atribuir.executar(ana, vendas)).isInstanceOf(SetorNaoEncontradoException.class);
        verify(setores, never()).substituir(any(), anyList(), any());
    }

    @Test
    void setorInativoNaoAceitaNovosIntegrantes() {
        anaExiste();
        when(setores.setoresDoUsuario(ana)).thenReturn(List.of());
        when(setores.porId(vendas)).thenReturn(Optional.of(new Setor(vendas, "Vendas", true, false, 0)));

        assertThatThrownBy(() -> atribuir.executar(ana, vendas)).isInstanceOf(SetorInativoException.class);
        verify(setores, never()).substituir(any(), anyList(), any());
    }

    @Test
    void setorNuloTiraOIntegranteDeQualquerSetor() {
        anaExiste();
        when(setores.setoresDoUsuario(ana)).thenReturn(List.of(vendas, suporte), List.of());

        SetoresDoUsuario resultado = atribuir.executar(ana, null);

        assertThat(resultado).isEqualTo(new SetoresDoUsuario(ana, List.of()));
        verify(setores).substituir(ana, List.of(), gestor);
    }

    // --- atribuicao de varios setores (E255) --------------------------------------------------------------

    @Test
    void atribuiVariosSetoresDeUmaVezRespeitandoAAlcada() {
        anaExiste();
        setorAtivo(vendas, "Vendas");
        setorAtivo(suporte, "Suporte");
        when(setores.setoresDoUsuario(ana)).thenReturn(List.of(), List.of(vendas, suporte));

        SetoresDoUsuario resultado = atribuir.executarVarios(ana, List.of(vendas, suporte));

        assertThat(resultado.setorIds()).containsExactly(vendas, suporte);
        verify(alcada).exigirAlvo(ana, PapelUsuario.ATENDENTE);
        verify(setores).substituir(ana, List.of(vendas, suporte), gestor);
    }

    @Test
    void listaVaziaTiraOIntegranteDeTodosOsSetores() {
        anaExiste();
        when(setores.setoresDoUsuario(ana)).thenReturn(List.of(vendas, suporte), List.of());

        SetoresDoUsuario resultado = atribuir.executarVarios(ana, List.of());

        assertThat(resultado.setorIds()).isEmpty();
        verify(setores).substituir(ana, List.of(), gestor);
    }

    @Test
    void setorRepetidoNoPedidoERecusadoAntesDoBanco() {
        assertThatThrownBy(() -> atribuir.executarVarios(ana, List.of(vendas, suporte, vendas)))
                .isInstanceOf(PedidoDeSetoresInvalidoException.class);

        verifyNoInteractions(setores, equipe);
    }

    @Test
    void elementoNuloNoPedidoERecusadoAntesDoBanco() {
        assertThatThrownBy(() -> atribuir.executarVarios(ana, Arrays.asList(vendas, null)))
                .isInstanceOf(PedidoDeSetoresInvalidoException.class);

        verifyNoInteractions(setores, equipe);
    }

    @Test
    void setorInativoSoEntraSeOIntegranteJaEstavaNele() {
        anaExiste();
        setorAtivo(suporte, "Suporte");
        // Vendas foi inativado depois de Ana entrar: ela continua; ninguem mais pode entrar.
        when(setores.setoresDoUsuario(ana)).thenReturn(List.of(vendas), List.of(vendas, suporte));

        SetoresDoUsuario resultado = atribuir.executarVarios(ana, List.of(vendas, suporte));

        assertThat(resultado.setorIds()).containsExactly(vendas, suporte);
        verify(setores, never()).porId(vendas);
        verify(setores).substituir(ana, List.of(vendas, suporte), gestor);
    }

    @Test
    void setorInativoNovoNoConjuntoRecusaTudoENaoGravaNada() {
        anaExiste();
        setorAtivo(suporte, "Suporte");
        when(setores.setoresDoUsuario(ana)).thenReturn(List.of());
        when(setores.porId(vendas)).thenReturn(Optional.of(new Setor(vendas, "Vendas", true, false, 0)));

        assertThatThrownBy(() -> atribuir.executarVarios(ana, List.of(suporte, vendas)))
                .isInstanceOf(SetorInativoException.class);

        verify(setores, never()).substituir(any(), anyList(), any());
    }

    @Test
    void setorInexistenteNoConjuntoRecusaTudoENaoGravaNada() {
        anaExiste();
        setorAtivo(suporte, "Suporte");
        when(setores.setoresDoUsuario(ana)).thenReturn(List.of());
        when(setores.porId(vendas)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> atribuir.executarVarios(ana, List.of(suporte, vendas)))
                .isInstanceOf(SetorNaoEncontradoException.class);

        verify(setores, never()).substituir(any(), anyList(), any());
    }

    @Test
    void respostaTrazOPrimeiroSetorDaListaNoCampoObsoleto() {
        SetoresDoUsuario resultado = new SetoresDoUsuario(ana, List.of(suporte, vendas));

        assertThat(resultado.setorId()).isEqualTo(suporte);
        assertThat(new SetoresDoUsuario(ana, List.of()).setorId()).isNull();
    }
}
