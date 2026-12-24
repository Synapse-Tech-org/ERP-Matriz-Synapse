package com.synapse.crm.core.application.campocustomizado;

import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.synapse.crm.core.domain.campocustomizado.CampoCadastrado;
import com.synapse.crm.core.domain.campocustomizado.CampoCustomizado;
import com.synapse.crm.core.domain.campocustomizado.CampoCustomizadoRecusadoException;
import com.synapse.crm.core.domain.campocustomizado.CampoCustomizadoRecusadoException.Motivo;
import com.synapse.crm.sharedkernel.auditoria.Auditable;

/** Regrava a ordem dos campos ativos; a lista recebida precisa ser exatamente a deles. */
@Service
public class ReordenarCamposCustomizadosUseCase {

    private final GestaoDeCamposRepositorio campos;

    public ReordenarCamposCustomizadosUseCase(GestaoDeCamposRepositorio campos) {
        this.campos = campos;
    }

    @PreAuthorize(PermissoesDeGestaoDeCampos.EDITAR)
    @Auditable(acao = "REORDENAR_CAMPOS_DA_FICHA", entidadeTipo = "CAMPO_CUSTOMIZADO", capturarDados = false)
    @Transactional
    public void executar(List<String> chaves) {
        Map<String, CampoCadastrado> ativos = campos.listar().stream()
                .filter(CampoCadastrado::ativo)
                .collect(Collectors.toMap(item -> item.campo().chave(), Function.identity()));
        Set<String> pedidas = new HashSet<>(chaves);
        if (pedidas.size() != chaves.size() || !pedidas.equals(ativos.keySet())) {
            throw new CampoCustomizadoRecusadoException(
                    Motivo.ORDEM_DESATUALIZADA, "a lista de campos mudou; recarregue e ordene de novo");
        }
        for (int posicao = 0; posicao < chaves.size(); posicao++) {
            CampoCustomizado campo = ativos.get(chaves.get(posicao)).campo();
            campos.salvar(new CampoCadastrado(
                    new CampoCustomizado(
                            campo.chave(), campo.rotulo(), campo.tipo(), campo.opcoes(), campo.obrigatorio(),
                            campo.filtravel(), (short) (posicao + 1)),
                    true));
        }
    }
}
