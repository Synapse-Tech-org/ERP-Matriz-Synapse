package com.synapse.crm.core.application.lead;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.synapse.crm.core.application.campocustomizado.CampoCustomizadoRepositorio;
import com.synapse.crm.core.domain.campocustomizado.CampoCustomizado;
import com.synapse.crm.core.domain.campocustomizado.DadosCustomizadosInvalidosException;
import com.synapse.crm.core.domain.campocustomizado.TipoCampoCustomizado;
import com.synapse.crm.core.domain.campocustomizado.ValidadorDeDadosCustomizados;
import com.synapse.crm.core.domain.lead.Lead;

/**
 * Grava um unico campo da instancia na ficha, preservando os demais.
 *
 * <p>Diferente do PUT da ficha, que troca o mapa inteiro e exige todos os obrigatorios: quem edita
 * um campo de cada vez nao pode ser barrado por outro que ainda esta vazio, nem apagar o que nao
 * esta vendo.
 */
@Service
public class DefinirCampoDoLeadUseCase {

    private static final String CHAVE_DATA_NASCIMENTO = "data_nascimento";

    private final LeadRepositorio leads;
    private final CampoCustomizadoRepositorio camposCustomizados;
    private final Clock relogio;

    public DefinirCampoDoLeadUseCase(
            LeadRepositorio leads, CampoCustomizadoRepositorio camposCustomizados, Clock relogio) {
        this.leads = leads;
        this.camposCustomizados = camposCustomizados;
        this.relogio = relogio;
    }

    @PreAuthorize("isAuthenticated() and @capacidades.permite('contatos.editar')")
    @Transactional
    public Optional<Lead> executar(UUID id, String chave, Object valor) {
        // A visibilidade vem antes do catalogo: lead de colega responde 404 qualquer que seja a chave.
        return leads.porIdParaAtualizacao(id).flatMap(atual -> {
            CampoCustomizado campo = camposCustomizados.porChave(chave)
                    .orElseThrow(() -> new DadosCustomizadosInvalidosException(
                            "campo customizado nao cadastrado: '" + chave + "'"));
            Object validado = validar(campo, valor);
            Map<String, Object> dados = new LinkedHashMap<>(atual.dadosCustomizados());
            if (validado == null) {
                dados.remove(chave);
            } else {
                dados.put(chave, validado);
            }
            return leads.salvar(atual.comDadosCustomizados(dados));
        });
    }

    private Object validar(CampoCustomizado campo, Object valor) {
        if (valor != null && !(valor instanceof String || valor instanceof Number || valor instanceof Boolean)) {
            throw new DadosCustomizadosInvalidosException(
                    "campo customizado '" + campo.chave() + "' exige um valor simples");
        }
        Object preenchido = valor instanceof String texto && texto.isBlank() ? null : valor;
        Object validado = ValidadorDeDadosCustomizados
                .validar(Collections.singletonMap(campo.chave(), preenchido), List.of(campo))
                .get(campo.chave());
        recusarNascimentoNoFuturo(campo, validado);
        return validado;
    }

    private void recusarNascimentoNoFuturo(CampoCustomizado campo, Object validado) {
        if (validado == null
                || campo.tipo() != TipoCampoCustomizado.DATA
                || !CHAVE_DATA_NASCIMENTO.equals(campo.chave())) {
            return;
        }
        LocalDate informada = LocalDate.ofInstant(Instant.parse(validado.toString()), ZoneOffset.UTC);
        if (informada.isAfter(LocalDate.now(relogio.withZone(ZoneOffset.UTC)))) {
            throw new DadosCustomizadosInvalidosException("data de nascimento nao pode ser no futuro");
        }
    }
}
