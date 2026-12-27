import { Save } from "lucide";
import { camposPerfil } from "../../src/conversa/agente/perfil";
import { chavesPrompt } from "../../src/conversa/agente/prompts";
import { chaveResumoTransferencia } from "../../src/conversa/agente/configuracao-resumo-transferencia";
import { chaveLimpezaFollowup } from "../../src/followup/configuracao-limpeza";
import { chaveAlertasDiscord } from "../../src/operacao/configuracao-alertas";
import { chaveMenuSetores } from "../../src/conversa/agente/configuracao-menu-setores";
import { chaveEscopoMemoria, escoposMemoria, escopoMemoriaValido } from "../../src/conversa/agente/configuracao-memoria";
import { limiteRegraPrompt } from "../../src/conversa/agente/regras-prompt";
import { api } from "./api";
import { aoCarregar, comando, elemento, falhaDeGravacao, mensagem, rotular } from "./controles";
import { t } from "./textos";
import { gruposRegras } from "./regras-prompt";
import { editorSetorDoVinculo } from "./setor-do-vinculo";
import { editorMenu } from "./menu-setores";

type CampoEditor = readonly [chave: string, rotulo: string, condicao?: string];
const { imagem: _imagem, ...chavesEditor } = chavesPrompt;
const grupos = [
  { titulo: t.prompts.instrucoes, campos: Object.entries(chavesEditor).map(([nome, chave]) =>
    [chave, t.prompts[nome as keyof typeof chavesEditor]] as const) },
  { titulo: t.prompts.perfil, campos: Object.entries(camposPerfil).map(([chave, campo]) =>
    [chave, campo.rotulo] as const) },
];

function toggleConfiguracao(chave: string, titulo: string, valor: string, podeEditar: boolean) {
  const ajuste = elemento("div", "prompt-setting");
  const campo = elemento("input", "prompt-switch");
  campo.type = "checkbox";
  campo.setAttribute("role", "switch");
  campo.checked = valor === "true";
  campo.disabled = !podeEditar;
  const rotulo = elemento("label", "prompt-setting-label");
  rotulo.append(elemento("span", "", titulo), campo);
  const aviso = elemento("p", "prompt-setting-status muted");
  aviso.setAttribute("role", "status");
  if (!podeEditar) mensagem(aviso,t.configuracao.somenteLeitura);
  ajuste.append(rotulo, aviso);
  campo.onchange = async () => {
    const nova = campo.checked;
    campo.disabled = true;
    mensagem(aviso,t.configuracao.salvando);
    try {
      await api.salvarPrompt(chave,String(nova));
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

function editorMemoria(valor:string, podeEditar:boolean) {
  const form = elemento("form","prompt-memory-form");
  const grupo = elemento("fieldset","prompt-memory-options");
  grupo.append(elemento("legend","",t.prompts.memoria));
  const campos = escoposMemoria.map(escopo=>{
    const radio = elemento("input");
    radio.type = "radio";
    radio.name = chaveEscopoMemoria;
    radio.value = escopo;
    radio.checked = escopo===valor;
    const label = elemento("label","prompt-memory-option");
    label.append(radio,elemento("span","",escopo==="LEAD" ? t.prompts.memoriaLead : t.prompts.memoriaAtendimento));
    grupo.append(label);
    return radio;
  });
  const gravar = comando(t.configuracao.salvar,Save,"config-button primary");
  gravar.type = "submit";
  const aviso = elemento("p","prompt-setting-status muted");
  aviso.setAttribute("role","status");
  let salvo = valor, ocupada = false;
  const escolhido = () => campos.find(c=>c.checked)?.value;
  function atualizar() {
    grupo.disabled = !podeEditar || ocupada;
    gravar.disabled = !podeEditar || ocupada || escolhido()===salvo || !escopoMemoriaValido(escolhido());
  }
  form.onchange = () => { atualizar(); mensagem(aviso,escolhido()===salvo ? "" : t.prompts.naoSalvo); };
  form.onsubmit = async evento => {
    evento.preventDefault();
    const nova = escolhido();
    if (gravar.disabled || !escopoMemoriaValido(nova)) return;
    ocupada = true;
    atualizar();
    mensagem(aviso,t.configuracao.salvando);
    try {
      await api.salvarPrompt(chaveEscopoMemoria,nova);
      salvo = nova;
      mensagem(aviso,t.prompts.salvo);
    } catch (erro) { mensagem(aviso,falhaDeGravacao(erro),true); }
    finally { ocupada = false; atualizar(); }
  };
  atualizar();
  form.append(grupo);
  if (podeEditar) form.append(gravar);
  else mensagem(aviso,t.configuracao.somenteLeitura);
  form.append(aviso);
  return form;
}

export function editorPrompts(podeEditar: boolean, modo: "prompts" | "regras" = "prompts"): HTMLElement {
  const regras = modo === "regras";
  const gruposEditor = regras ? gruposRegras : grupos;
  const nomeAba = regras ? t.regrasPrompt.titulo : t.prompts.titulo;
  const secao = elemento("section", "config-page");
  const titulo = elemento("h1", "", nomeAba);
  const cabecalho = elemento("header", "prompt-heading");
  const conteudo = elemento("div");
  cabecalho.append(titulo);
  if (!regras && podeEditar) cabecalho.append(editorSetorDoVinculo());
  secao.append(cabecalho, conteudo);
  aoCarregar(conteudo, async () => {
    const salvos = new Map((await api.prompts()).map(item => [item.chave, item.valor]));
    if (!regras) {
      const toggles = elemento("div", "prompt-settings");
      for (const [chave, rotulo] of [
        [chaveResumoTransferencia, t.prompts.resumoTransferencia],
        [chaveLimpezaFollowup, t.prompts.limpezaFollowup],
        [chaveAlertasDiscord, t.prompts.alertasDiscord],
      ] as const) {
        const valor = salvos.get(chave);
        if (valor !== undefined) toggles.append(toggleConfiguracao(chave,rotulo,valor,podeEditar));
      }
      if (toggles.childElementCount) cabecalho.append(toggles);
      const menu = salvos.get(chaveMenuSetores);
      if (menu !== undefined) cabecalho.append(editorMenu(menu,podeEditar));
      const escopo = salvos.get(chaveEscopoMemoria);
      if (escopo !== undefined) cabecalho.append(editorMemoria(escopo,podeEditar));
    }
    const rascunhos = new Map<string, string>();
    const workspace = elemento("div", "prompt-layout");
    const navegacao = elemento("nav", "prompt-nav");
    navegacao.setAttribute("aria-label", nomeAba);
    const seletor = elemento("select");
    const seletorMobile = rotular(t.prompts.selecionarCampo, seletor);
    seletorMobile.classList.add("prompt-mobile-choice");
    const campos = new Map<string, CampoEditor>();
    const editor = elemento("div", "prompt-editor");
    const botoes = new Map<string, HTMLButtonElement>();
    workspace.append(navegacao, seletorMobile, editor);
    conteudo.replaceChildren(workspace);

    function abrir([chave, rotulo, condicao]: CampoEditor) {
      seletor.value = chave;
      for (const [id, botao] of botoes)
        botao.setAttribute("aria-pressed", String(id === chave));

      const perfil = camposPerfil[chave];
      const campo = perfil?.opcoes ? elemento("select") :
        perfil?.limite === 100 ? elemento("input") : elemento("textarea", "prompt-textarea");
      const limite = perfil?.limite ?? limiteRegraPrompt;
      const aceitaVazio = regras || !!perfil;
      if (campo instanceof HTMLSelectElement) {
        campo.add(new Option(t.prompts.padrao, ""));
        for (const opcao of perfil?.opcoes ?? []) campo.add(new Option(opcao, opcao));
      } else {
        campo.maxLength = limite;
        campo.readOnly = !podeEditar;
        campo.required = !aceitaVazio;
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
      form.append(identificacao);
      if (condicao) {
        const uso = elemento("dl", "prompt-condition");
        uso.append(elemento("dt", "", t.regrasPrompt.condicao), elemento("dd", "", condicao));
        form.append(uso);
        if (campo instanceof HTMLTextAreaElement) campo.placeholder = t.regrasPrompt.semTexto;
      }
      form.append(label, rodape);
      editor.replaceChildren(form);
      let ocupada = false;
      const mudar = (aviso?: string, erro = false) => {
        const alterado = campo.value !== (salvos.get(chave) ?? "");
        gravar.disabled = ocupada || !alterado || (!aceitaVazio && !campo.value.trim());
        botoes.get(chave)?.classList.toggle("unsaved", alterado);
        contador.textContent = perfil?.opcoes ? "" : campo.value.length + " / " + limite + " " + t.prompts.caracteres;
        mensagem(estado, aviso ?? (alterado ? t.prompts.naoSalvo :
          !podeEditar ? t.configuracao.somenteLeitura :
          !campo.value && !perfil ? regras ? t.regrasPrompt.semTexto : t.prompts.naoPreenchido : ""), erro);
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
          const valor = regras && !campo.value.trim() ? "" : campo.value;
          await api.salvarPrompt(chave, valor);
          campo.value = valor;
          salvos.set(chave, valor);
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

    for (const grupo of gruposEditor) {
      const lista = elemento("div", "prompt-nav-group");
      const opcoes = elemento("optgroup");
      opcoes.label = grupo.titulo;
      lista.append(elemento("h3", "eyebrow", grupo.titulo));
      for (const entrada of grupo.campos) {
        const [chave, rotulo] = entrada;
        const botao = comando(rotulo, undefined, "prompt-choice");
        botao.onclick = () => abrir(entrada);
        botoes.set(chave, botao);
        campos.set(chave, entrada);
        opcoes.append(new Option(rotulo, chave));
        lista.append(botao);
      }
      navegacao.append(lista);
      seletor.append(opcoes);
    }
    seletor.onchange = () => {
      const escolhido = campos.get(seletor.value);
      if (escolhido) abrir(escolhido);
    };
    const primeiro = campos.values().next().value;
    if (primeiro) abrir(primeiro);
  });
  return secao;
}
