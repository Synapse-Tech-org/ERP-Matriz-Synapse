import { Pencil, Plus, RefreshCw, Save, Trash2 } from "lucide";
import {
  limitesEtapa, resultadosEtapa, type DadosEtapa, type EtapaFunil, type ResultadoEtapa,
} from "../../src/operacao/funil-contrato";
import { api } from "./api";
import { aoCarregar, comando, elemento, falhaDeGravacao, mensagem, rotular } from "./controles";
import { t } from "./textos";

const texto = t.funil;
const acao = t.configuracao;
const aparencia: Record<ResultadoEtapa, string> = {
  EM_ANDAMENTO: "neutral", GANHO: "success", PERDIDO: "error",
};

export function editorFunil(podeEditar: boolean): HTMLElement {
  const secao = elemento("section", "config-page");
  const cabecalho = elemento("header", "config-heading");
  const status = elemento("p", "config-feedback muted");
  status.setAttribute("role", "status");
  const conteudo = elemento("div");
  const acoes = elemento("div", "config-actions");
  const atualizar = comando(t.atualizar, RefreshCw, "icon-button");
  const nova = comando(texto.nova, Plus, "config-button primary");
  const dialogo = elemento("dialog", "config-dialog");
  dialogo.setAttribute("aria-labelledby", "titulo-dialogo-funil");
  cabecalho.append(elemento("h1", "", texto.titulo), acoes);
  if (!podeEditar) acoes.append(elemento("span", "muted", acao.somenteLeitura));
  acoes.append(atualizar);
  if (podeEditar) acoes.append(nova);
  secao.append(cabecalho, status, conteudo, dialogo);
  let etapas: EtapaFunil[] = [];

  function exibirLista() {
    conteudo.replaceChildren();
    if (!etapas.length) {
      conteudo.append(elemento("p", "config-state muted", texto.vazio));
      return;
    }
    const lista = elemento("ol", "funil-list");
    for (const etapa of [...etapas].sort((a, b) => a.ordem - b.ordem)) {
      const linha = elemento("li", "funil-row");
      const ordem = elemento("span", "funil-order", String(etapa.ordem));
      ordem.title = texto.ordem;
      const detalhes = elemento("div");
      detalhes.append(elemento("h2", "", etapa.nome),
        elemento("p", "muted", etapa.descricao || texto.semDescricao));
      const resultado = elemento("span", "badge " + aparencia[etapa.resultado], texto.resultados[etapa.resultado]);
      const operacoes = elemento("div", "config-actions");
      if (podeEditar) {
        const editar = comando(texto.editar + ": " + etapa.nome, Pencil, "icon-button");
        editar.onclick = () => abrirFormulario(etapa);
        const excluir = comando(texto.excluir + ": " + etapa.nome, Trash2, "icon-button danger-icon");
        excluir.onclick = () => abrirExclusao(etapa);
        operacoes.append(editar, excluir);
      }
      linha.append(ordem, detalhes, resultado, operacoes);
      lista.append(linha);
    }
    conteudo.append(lista);
  }

  function carregar() {
    nova.disabled = true;
    atualizar.disabled = true;
    mensagem(status, "");
    aoCarregar(conteudo, async () => {
      try {
        etapas = await api.etapas();
        exibirLista();
        nova.disabled = false;
      } finally {
        atualizar.disabled = false;
      }
    });
  }

  function abrirFormulario(etapa?: EtapaFunil) {
    const nome = elemento("input");
    nome.required = true;
    nome.maxLength = limitesEtapa.nome;
    nome.value = etapa?.nome ?? "";
    const ordem = elemento("input");
    ordem.type = "number";
    ordem.required = true;
    ordem.min = "1";
    ordem.max = String(limitesEtapa.ordem);
    const usadas = new Set(etapas.map(item => item.ordem));
    let sugestao = etapas.reduce((maior, item) => Math.max(maior, item.ordem), 0) + 1;
    if (sugestao > limitesEtapa.ordem) {
      sugestao = 1;
      while (usadas.has(sugestao)) sugestao++;
    }
    if (!etapa && sugestao > limitesEtapa.ordem) {
      mensagem(status, texto.limiteOrdem, true);
      return;
    }
    ordem.value = String(etapa?.ordem ?? sugestao);
    const resultado = elemento("select");
    for (const valor of resultadosEtapa) resultado.add(new Option(texto.resultados[valor], valor));
    resultado.value = etapa?.resultado ?? "EM_ANDAMENTO";
    const cor = elemento("input");
    cor.maxLength = limitesEtapa.corVisual;
    cor.placeholder = texto.desmarcarCor;
    cor.value = etapa?.corVisual ?? "";
    const descricao = elemento("textarea");
    descricao.rows = 5;
    descricao.maxLength = limitesEtapa.descricao;
    descricao.value = etapa?.descricao ?? "";
    const campos = elemento("div", "funil-fields");
    campos.append(rotular(texto.ordem, ordem), rotular(texto.resultado, resultado), rotular(texto.cor, cor));

    abrirDialogo(etapa ? texto.editar : texto.nova, etapa ? acao.salvar : texto.criar, false,
      [rotular(texto.nome, nome), campos, rotular(texto.descricao, descricao)],
      async () => {
        const dados: DadosEtapa = {
          nome: nome.value.trim(), ordem: ordem.valueAsNumber, resultado: resultado.value as ResultadoEtapa,
          corVisual: cor.value.trim() || null, descricao: descricao.value.trim(),
        };
        if (!dados.nome) return texto.erros.ETAPA_INVALIDA;
        const outras = etapas.filter(item => item.id !== etapa?.id);
        if (outras.some(item => item.ordem === dados.ordem)) return texto.ordemOcupada;
        if (dados.resultado === "GANHO" && outras.some(item => item.resultado === "GANHO"))
          return texto.ganhoOcupado;
        const salva = etapa ? await api.atualizarEtapa(etapa.id, dados) : await api.criarEtapa(dados);
        const indice = etapas.findIndex(item => item.id === salva.id);
        if (indice < 0) etapas.push(salva);
        else etapas[indice] = salva;
        mensagem(status, etapa ? texto.atualizada : texto.criada);
      });
    if (dialogo.open) nome.focus();
  }

  function abrirExclusao(etapa: EtapaFunil) {
    abrirDialogo(texto.excluir, texto.excluir, true,
      [elemento("p", "", texto.excluirConfirmacao + ' "' + etapa.nome + '"?')],
      async () => {
        await api.excluirEtapa(etapa.id);
        etapas = etapas.filter(item => item.id !== etapa.id);
        mensagem(status, texto.excluida);
      });
  }

  function abrirDialogo(titulo: string, confirmar: string, exclusao: boolean,
    campos: HTMLElement[], executar: () => Promise<string | undefined | void>) {
    const form = elemento("form", "config-form");
    const heading = elemento("h2", "", titulo);
    heading.id = "titulo-dialogo-funil";
    const fields = elemento("fieldset", "config-form");
    fields.append(...campos);
    const acoes = elemento("div", "config-actions");
    const aviso = elemento("p", "config-feedback muted");
    aviso.setAttribute("role", "status");
    const cancelar = comando(acao.cancelar);
    const aplicar = comando(confirmar, exclusao ? Trash2 : Save, "config-button " + (exclusao ? "danger" : "primary"));
    aplicar.type = "submit";
    let ocupada = false;
    cancelar.onclick = () => dialogo.close();
    dialogo.oncancel = evento => { if (ocupada) evento.preventDefault(); };
    acoes.append(cancelar, aplicar);
    form.append(heading, fields, aviso, acoes);
    form.onsubmit = async evento => {
      evento.preventDefault();
      if (ocupada) return;
      ocupada = fields.disabled = cancelar.disabled = aplicar.disabled = true;
      mensagem(aviso, exclusao ? texto.excluindo : acao.salvando);
      try {
        const erro = await executar();
        if (erro) mensagem(aviso, erro, true);
        else {
          dialogo.close();
          exibirLista();
          nova.focus();
        }
      } catch (erro) {
        mensagem(aviso, falhaDeGravacao(erro), true);
      } finally {
        ocupada = fields.disabled = cancelar.disabled = aplicar.disabled = false;
      }
    };
    dialogo.replaceChildren(form);
    dialogo.showModal();
    if (exclusao) cancelar.focus();
  }

  nova.onclick = () => abrirFormulario();
  atualizar.onclick = carregar;
  carregar();
  return secao;
}
