package com.synapse.crm.atendimento.infrastructure.tempo_real;

import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.nio.charset.StandardCharsets;
import java.util.UUID;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.data.redis.connection.Message;
import org.springframework.messaging.simp.SimpMessagingTemplate;

import com.synapse.crm.sharedkernel.permissao.InformarRevisaoDePermissoes;

class SubscriberDeAcessoAlteradoTest {

    @Test
    void informaRevisaoDoNoAntesDeEntregarAvisoDeRevogacao() {
        var registro = mock(RegistroDeAssinaturas.class);
        var template = mock(SimpMessagingTemplate.class);
        var revisoes = mock(InformarRevisaoDePermissoes.class);
        var usuario = UUID.randomUUID();
        var mensagem = mock(Message.class);
        when(mensagem.getBody()).thenReturn("""
                {"usuarios":["%s"],"sessaoInvalidada":true,"revisao":12}
                """.formatted(usuario).getBytes(StandardCharsets.UTF_8));

        new SubscriberDeAcessoAlterado(registro, template, new ObjectMapper(), revisoes).onMessage(mensagem, null);

        var ordem = inOrder(revisoes, registro, template);
        ordem.verify(revisoes).informar(12L);
        ordem.verify(registro).removerDoUsuario(usuario);
        ordem.verify(template).convertAndSendToUser(eq(usuario.toString()),
                eq(RedisSubscriberDeAtendimento.DESTINO_NOTIFICACOES), contains("ACESSO_ALTERADO"));
    }
}
