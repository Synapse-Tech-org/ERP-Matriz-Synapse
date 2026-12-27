import { Save } from "lucide";
import { chaveMenuSetores, lerMenu } from "../../src/conversa/agente/configuracao-menu-setores";
import { api } from "./api";
import { comando, elemento, falhaDeGravacao, mensagem, rotular } from "./controles";
import { t } from "./textos";

export function editorMenu(valor:string, editavel:boolean) {
  const atual = lerMenu(valor) ?? lerMenu("false")!;
  const form = elemento("form","prompt-memory-form");
  const grupo = elemento("fieldset","prompt-memory-options");
  grupo.append(elemento("legend","",t.prompts.menuSetores));
  for (const [modo,nome] of Object.entries(t.prompts.modosSetor)) {
    const radio = elemento("input");
    radio.type = "radio";
    radio.name = chaveMenuSetores;
    radio.value = modo;
    radio.checked = atual.modo===modo;
    const label = elemento("label","prompt-memory-option");
    label.append(radio,elemento("span","",nome));
    grupo.append(label);
  }
  const textos = elemento("div","menu-setores-textos");
  const abertura = elemento("textarea"), invalida = elemento("textarea");
  abertura.value = atual.abertura;
  invalida.value = atual.invalida;
  for (const campo of [abertura,invalida]) {
    campo.maxLength = 1000;
    campo.rows = 3;
    campo.required = true;
  }
  textos.append(rotular(t.prompts.aberturaMenu,abertura),rotular(t.prompts.invalidaMenu,invalida));
  const salvar = comando(t.configuracao.salvar,Save,"config-button primary");
  salvar.type = "submit";
  const aviso = elemento("p","prompt-setting-status muted");
  aviso.setAttribute("role","status");
  form.append(grupo);
  if (editavel) form.append(salvar);
  form.append(textos,aviso);
  let salvo = JSON.stringify(atual);
  const modo = () => grupo.querySelector<HTMLInputElement>("input:checked")!.value;
  const dados = () => JSON.stringify({modo:modo(),abertura:abertura.value,invalida:invalida.value});
  function atualizar(ocupado=false) {
    grupo.disabled = ocupado || !editavel;
    textos.hidden = modo()!=="numerado";
    abertura.disabled = invalida.disabled = grupo.disabled || textos.hidden;
    salvar.disabled = grupo.disabled || dados()===salvo || !lerMenu(dados());
  }
  form.oninput = () => {
    atualizar();
    mensagem(aviso,dados()===salvo ? "" : t.prompts.naoSalvo);
  };
  form.onsubmit = async evento => {
    evento.preventDefault();
    if (salvar.disabled) return;
    const novo = dados();
    atualizar(true);
    mensagem(aviso,t.configuracao.salvando);
    try {
      await api.salvarPrompt(chaveMenuSetores,novo);
      salvo = novo;
      mensagem(aviso,t.prompts.salvo);
    } catch (erro) { mensagem(aviso,falhaDeGravacao(erro),true); }
    finally { atualizar(); }
  };
  atualizar();
  return form;
}
