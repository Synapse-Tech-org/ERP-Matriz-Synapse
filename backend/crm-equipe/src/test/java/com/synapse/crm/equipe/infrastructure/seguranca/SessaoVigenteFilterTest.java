package com.synapse.crm.equipe.infrastructure.seguranca;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;

import com.synapse.crm.equipe.application.permissao.PermissaoRepositorio;
import com.synapse.crm.equipe.application.permissao.ResolvedorDePermissoesEfetivas;
import com.synapse.crm.equipe.domain.permissao.ConfiguracaoDePermissoes;
import com.synapse.crm.sharedkernel.identidade.ClaimsJwt;
import com.synapse.crm.sharedkernel.identidade.PapelUsuario;

class SessaoVigenteFilterTest {

    @AfterEach
    void limparSessao() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void minhasRecuperaTrocaDePapelMesmoSemAvisoEComCacheDentroDoTtl() throws Exception {
        var repositorio = mock(PermissaoRepositorio.class);
        var clock = Clock.fixed(Instant.parse("2026-11-30T10:00:00Z"), ZoneOffset.UTC);
        var resolvedor = new ResolvedorDePermissoesEfetivas(repositorio, Set::of, () -> Duration.ofMinutes(1), clock);
        var id = UUID.randomUUID();
        when(repositorio.revisaoGlobal()).thenReturn(1L);
        when(repositorio.contextoDe(id)).thenReturn(Optional.of(contexto(id, PapelUsuario.ATENDENTE)));
        resolvedor.de(id);

        // O outro nó confirmou a troca no banco, mas este não viu o evento Redis.
        when(repositorio.revisaoGlobal()).thenReturn(2L);
        when(repositorio.contextoDe(id)).thenReturn(Optional.of(contexto(id, PapelUsuario.OPERADOR)));
        var jwt = Jwt.withTokenValue("jwt-sintetico").header("alg", "none").subject(id.toString())
                .claim(ClaimsJwt.PAPEL, PapelUsuario.ATENDENTE.name()).build();
        SecurityContextHolder.getContext().setAuthentication(new JwtAuthenticationToken(jwt, List.of()));
        var resposta = new MockHttpServletResponse();
        var cadeia = new MockFilterChain();

        new SessaoVigenteFilter(resolvedor, new ObjectMapper()).doFilter(
                new MockHttpServletRequest("GET", "/api/v1/gestao/permissoes/minhas"), resposta, cadeia);

        assertThat(resposta.getStatus()).isEqualTo(401);
        assertThat(resposta.getContentAsString()).contains("sessao-desatualizada");
        assertThat(cadeia.getRequest()).isNull();
    }

    private PermissaoRepositorio.ContextoDeAcesso contexto(UUID id, PapelUsuario papel) {
        return new PermissaoRepositorio.ContextoDeAcesso(id, papel, true,
                ConfiguracaoDePermissoes.vazia(), ConfiguracaoDePermissoes.vazia());
    }
}
