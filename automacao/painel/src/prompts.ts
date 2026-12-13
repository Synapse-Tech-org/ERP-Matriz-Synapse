import { Save } from "lucide";
import { camposPerfil } from "../../src/conversa/agente/perfil";
import { chavesPrompt } from "../../src/conversa/agente/prompts";
import { chaveResumoTransferencia } from "../../src/conversa/agente/configuracao-resumo-transferencia";
import { api } from "./api";
import { aoCarregar, comando, elemento, falhaDeGravacao, mensagem, rotular } from "./controles";
import { t } from "./textos";

const grupos = [
  { titulo: t.prompts.instrucoes, campos: Object.entries(chavesPrompt).map(([nome, chave]) =>
    [chave, t.prompts[nome as keyof typeof chavesPrompt]] as const) },
  { titulo: t.prompts.perfil, campos: Object.entries(camposPerfil).map(([chave, campo]) =>
    [chave, campo.rotulo] as const) },
];

function resumirTransferencia(valor: string, podeEditar: boolean) {
  const ajuste = elemento("div", "prompt-setting");
  const campo = elemento("input", "prompt-switch");
  campo.type = "checkbox";
  campo.setAttribute("role", "switch");
  campo.checked = valor === "true";
  campo.disabled = !podeEditar;
  const rotulo = elemento("label", "prompt-setting-label");
  rotulo.append(elemento("span", "", t.prompts.resumoTransferencia), campo);
  const aviso = elemento("p", "prompt-setting-status muted");
  aviso.setAttribute("role", "status");
  if (!podeEditar) mensagem(aviso,t.configuracao.somenteLeitura);
  ajuste.append(rotulo, aviso);
  campo.onchange = async () => {
    const nova = campo.checked;
    campo.disabled = true;
    mensagem(aviso,t.configuracao.salvando);
    try {
      await api.salvarPrompt(chaveResumoTransferencia,String(nova));
      mensagem(aviso,t.prompts.salvo);
    } catch (erro) {
      campo.checked = !nova;
      mensagem(aviso,falhaDeGravacao(erro),true);
    } finally {
      campo.disabled = false;
    }
  };
  return ajuste;
}

export function editorPrompts(podeEditar: boolean): HTMLElement {
  const secao = elemento("section", "config-page");
  const titulo = elemento("h1", "", t.prompts.titulo);
  const cabecalho = elemento("header", "prompt-heading");
  const conteudo = elemento("div");
  cabecalho.append(titulo);
  secao.append(cabecalho, conteudo);
  aoCarregar(conteudo, async () => {
    const salvos = new Map((await api.prompts()).map(item => [item.chave, item.valor]));
    const resumo = salvos.get(chaveResumoTransferencia);
    if (resumo !== undefined) cabecalho.replaceChildren(titulo,resumirTransferencia(resumo,podeEditar));
    const rascunhos = new Map<string, string>();
    const workspace = elemento("div", "prompt-layout");
    const navegacao = elemento("nav", "prompt-nav");
    navegacao.setAttribute("aria-label", t.prompts.titulo);
    const seletor = elemento("select");
    const seletorMobile = rotular(t.prompts.selecionarCampo, seletor);
    seletorMobile.classList.add("prompt-mobile-choice");
    const rotulos = new Map<string, string>();
    const editor = elemento("div", "prompt-editor");
    const botoes = new Map<string, HTMLButtonElement>();
    workspace.append(navegacao, seletorMobile, editor);
    conteudo.replaceChildren(workspace);

    function abrir(chave: string, rotulo: string) {
      seletor.value = chave;
      for (const [id, botao] of botoes)
        botao.setAttribute("aria-pressed", String(id === chave));

      const perfil = camposPerfil[chave];
      const campo = perfil?.opcoes ? elemento("select") :
        perfil?.limite === 100 ? elemento("input") : elemento("textarea", "prompt-textarea");
      const limite = perfil?.limite ?? 32000;
      if (campo instanceof HTMLSelectElement) {
        campo.add(new Option(t.prompts.padrao, ""));
        for (const opcao of perfil?.opcoes ?? []) campo.add(new Option(opcao, opcao));
      } else {
        campo.maxLength = limite;
        campo.readOnly = !podeEditar;
        campo.required = !perfil;
        if (campo instanceof HTMLTextAreaElement) campo.rows = perfil ? 7 : 12;
      }
      campo.disabled = !podeEditar && campo instanceof HTMLSelectElement;
      campo.value = rascunhos.get(chave) ?? salvos.get(chave) ?? "";
      const form = elemento("form", "config-form");
      const titulo = elemento("h2", "", rotulo);
      const tecnico = elemento("code", "prompt-key muted", chave);
      const contador = elemento("span", "muted");
      const estado = elemento("p", "config-feedback muted");
      estado.setAttribute("role", "status");
      const gravar = comando(t.configuracao.salvar, Save, "config-button primary");
      gravar.type = "submit";
      const rodape = elemento("div", "config-actions");
      rodape.append(estado, contador);
      if (podeEditar) rodape.append(gravar);
      const label = rotular(rotulo, campo);
      label.firstElementChild?.classList.add("sr-only");
      const identificacao = elemento("header", "prompt-editor-header");
      identificacao.append(titulo, tecnico);
      form.append(identificacao, label, rodape);
      editor.replaceChildren(form);
      let ocupada = false;
      const mudar = (aviso?: string, erro = false) => {
        const alterado = campo.value !== (salvos.get(chave) ?? "");
        gravar.disabled = ocupada || !alterado || (!perfil && !campo.value.trim());
        botoes.get(chave)?.classList.toggle("unsaved", alterado);
        contador.textContent = perfil?.opcoes ? "" : campo.value.length + " / " + limite + " " + t.prompts.caracteres;
        mensagem(estado, aviso ?? (alterado ? t.prompts.naoSalvo :
          !podeEditar ? t.configuracao.somenteLeitura :
          !campo.value && !perfil ? t.prompts.naoPreenchido : ""), erro);
      };
      mudar();
      campo.oninput = () => {
        if (campo.value === (salvos.get(chave) ?? "")) rascunhos.delete(chave);
        else rascunhos.set(chave, campo.value);
        mudar();
      };
      form.onsubmit = async evento => {
        evento.preventDefault();
        if (!podeEditar || gravar.disabled) return;
        ocupada = true;
        campo.disabled = true;
        seletor.disabled = true;
        for (const botao of botoes.values()) botao.disabled = true;
        mudar(t.configuracao.salvando);
        let aviso = t.prompts.salvo;
        let erro = false;
        try {
          await api.salvarPrompt(chave, campo.value);
          salvos.set(chave, campo.value);
          rascunhos.delete(chave);
        } catch (falha) {
          aviso = falhaDeGravacao(falha);
          erro = true;
        } finally {
          ocupada = false;
          campo.disabled = false;
          seletor.disabled = false;
          for (const botao of botoes.values()) botao.disabled = false;
          mudar(aviso, erro);
        }
      };
    }

    for (const grupo of grupos) {
      const lista = elemento("div", "prompt-nav-group");
      const opcoes = elemento("optgroup");
      opcoes.label = grupo.titulo;
      lista.append(elemento("h3", "eyebrow", grupo.titulo));
      for (const [chave, rotulo] of grupo.campos) {
        const botao = comando(rotulo, undefined, "prompt-choice");
        botao.onclick = () => abrir(chave, rotulo);
        botoes.set(chave, botao);
        rotulos.set(chave, rotulo);
        opcoes.append(new Option(rotulo, chave));
        lista.append(botao);
      }
      navegacao.append(lista);
      seletor.append(opcoes);
    }
    seletor.onchange = () => abrir(seletor.value, rotulos.get(seletor.value)!);
    abrir(chavesPrompt.global, t.prompts.global);
  });
  return secao;
}
