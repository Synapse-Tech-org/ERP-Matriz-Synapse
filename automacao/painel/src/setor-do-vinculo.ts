import { Save } from "lucide";
import { api, ErroApi } from "./api";
import { aoCarregar, comando, elemento, falhaDeGravacao, mensagem, rotular } from "./controles";
import { t } from "./textos";

export function editorSetorDoVinculo() {
  const ajuste = elemento("div","prompt-setting");
  aoCarregar(ajuste,async () => {
    let dados;
    try { dados = await api.setorDoVinculo(); }
    catch (erro) {
      // O painel continua utilizavel em instancias sem setores ou ainda sem a migration.
      if (!(erro instanceof ErroApi) || erro.status!==404) throw erro;
      ajuste.remove();
      return;
    }
    let salvo = dados.setorId;
    const campo = elemento("select");
    const adicionar = (id:string,nome:string,desabilitada=false) => {
      const opcao = elemento("option","",nome);
      opcao.value = id;
      opcao.disabled = desabilitada;
      campo.append(opcao);
    };
    adicionar("","Sem setor prioritário");
    for (const setor of dados.setores) adicionar(setor.id.toLowerCase(),setor.nome);
    if (salvo && !dados.setores.some(s=>s.id.toLowerCase()===salvo)) adicionar(salvo,"Setor salvo indisponível",true);
    campo.value = salvo;
    const botao = comando(t.configuracao.salvar,Save);
    const aviso = elemento("p","prompt-setting-status muted");
    aviso.setAttribute("role","status");
    const atualizar = () => { botao.disabled = campo.value===salvo; };
    campo.onchange = atualizar;
    atualizar();
    botao.onclick = async () => {
      const novo = campo.value;
      campo.disabled = botao.disabled = true;
      mensagem(aviso,t.configuracao.salvando);
      try {
        await api.salvarSetorDoVinculo(novo);
        salvo = novo;
        mensagem(aviso,"Salvo no CRM.");
      } catch (erro) {
        const texto = erro instanceof ErroApi && erro.codigo==="SETOR_VINCULO_INVALIDO"
          ? "O setor não está mais disponível para triagem." : falhaDeGravacao(erro);
        mensagem(aviso,texto,true);
      } finally { campo.disabled = false; atualizar(); }
    };
    const edicao = elemento("div","prompt-vinculo-editor");
    edicao.append(rotular("Setor que prioriza o atendente vinculado",campo),botao);
    ajuste.replaceChildren(edicao,aviso);
  });
  return ajuste;
}
