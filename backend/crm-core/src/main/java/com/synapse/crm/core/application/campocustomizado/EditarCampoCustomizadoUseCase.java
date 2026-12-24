package com.synapse.crm.core.application.campocustomizado;

import java.util.List;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.synapse.crm.core.application.lead.LeadRepositorio;
import com.synapse.crm.core.domain.campocustomizado.CampoCadastrado;
import com.synapse.crm.core.domain.campocustomizado.CampoCustomizado;
import com.synapse.crm.core.domain.campocustomizado.CampoCustomizadoRecusadoException;
import com.synapse.crm.core.domain.campocustomizado.CampoCustomizadoRecusadoException.Motivo;
import com.synapse.crm.core.domain.campocustomizado.ChaveDeCampo;
import com.synapse.crm.core.domain.campocustomizado.DefinicaoDeCampo;
import com.synapse.crm.sharedkernel.auditoria.Auditable;
import com.synapse.crm.sharedkernel.identidade.ContextoDeServico;

/** Edita rotulo, opcoes, obrigatoriedade e filtro. A chave nunca muda; o tipo so sem dado gravado. */
@Service
public class EditarCampoCustomizadoUseCase {

    private final GestaoDeCamposRepositorio campos;
    private final AniversarioAutomatico aniversario;
    private final LeadRepositorio leads;

    public EditarCampoCustomizadoUseCase(
            GestaoDeCamposRepositorio campos, AniversarioAutomatico aniversario, LeadRepositorio leads) {
        this.campos = campos;
        this.aniversario = aniversario;
        this.leads = leads;
    }

    @PreAuthorize(PermissoesDeGestaoDeCampos.EDITAR)
    @Auditable(acao = "EDITAR_CAMPO_DA_FICHA", entidadeTipo = "CAMPO_CUSTOMIZADO")
    @Transactional
    public CampoNaGestao executar(String chave, DefinicaoDeCampo definicao) {
        List<CampoCadastrado> existentes = campos.listar();
        CampoCadastrado atual = CatalogoEmGestao.exigir(existentes, chave);
        CatalogoEmGestao.recusarRotuloRepetido(existentes, definicao.rotulo(), chave);
        if (definicao.tipo() != atual.campo().tipo()) {
            exigirTipoLivre(chave);
        }

        CampoCadastrado editado = new CampoCadastrado(
                new CampoCustomizado(
                        chave, definicao.rotulo(), definicao.tipo(), definicao.opcoes(), definicao.obrigatorio(),
                        definicao.filtravel(), atual.campo().ordem()),
                atual.ativo());
        campos.salvar(editado);
        return CampoNaGestao.de(editado, aniversario.habilitado());
    }

    private void exigirTipoLivre(String chave) {
        if (ChaveDeCampo.DATA_NASCIMENTO.equals(chave)) {
            throw new CampoCustomizadoRecusadoException(
                    Motivo.TIPO_RESERVADO, "o tipo da data de nascimento nao pode mudar");
        }
        // Pergunta sobre a base inteira, nao sobre os leads de quem edita: contexto de servico,
        // e a resposta e so um booleano.
        if (ContextoDeServico.buscarComo("campos-da-ficha", () -> leads.existeComDadoCustomizado(chave))) {
            throw new CampoCustomizadoRecusadoException(
                    Motivo.TIPO_COM_DADOS, "o tipo nao pode mudar: ja ha clientes com este campo preenchido");
        }
    }
}
