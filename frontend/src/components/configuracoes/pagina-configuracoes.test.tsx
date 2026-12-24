import { fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

const mutate = vi.fn();
const catalogo = vi.hoisted(() => ({ video: {} as Record<string, string> }));

vi.mock("@/lib/config/textos-provider", () => ({
  useTextos: () => ({
    menu: { itens: {} },
    trocarSenha: { primeiroAcesso: { video: catalogo.video } },
    configuracoes: {
      dadosPessoais: "Dados pessoais", acessoConta: "Acesso à conta", alteracoesPendentes: "Alterações não salvas", descartar: "Descartar",
      abaNotificacoes: "Notificações", abaInterface: "Interface", abaAjuda: "Ajuda",
      titulo: "Configurações", descricao: "Conta e sistema", abrir: "Abrir configurações",
      perfil: "Perfil do usuário", perfilDescricao: "Nome, e-mail e senha", nome: "Nome", email: "E-mail",
      emailAjuda: "A troca do e-mail deve ser solicitada ao administrador.", telefone: "Telefone", cargo: "Cargo",
      papel: "Papel", senha: "Senha", senhaAjuda: "Altere sua senha.", alterarSenha: "Alterar senha",
      ultimaAlteracaoSenha: "Última alteração", senhaProvisoria: "Ainda não alterada", naoInformado: "Não informado",
      salvarPerfil: "Salvar perfil", salvando: "Salvando...", salvo: "Perfil salvo.", carregando: "Carregando perfil...",
      erro: "Não foi possível carregar ou salvar seu perfil.", erroNome: "Informe um nome válido.",
      senhaAtual: "Senha atual", senhaAtualAjuda: "Necessária somente para trocar o e-mail",
      alterarFoto: "Alterar foto", removerFoto: "Remover foto", fotoErro: "Não foi possível atualizar a foto.",
    },
    notificacoes: {
      somTitulo: "Som das notificações",
      somDescricao: "Reproduzir um som discreto ao receber mensagens e atribuições.",
      somAtivado: "Som das notificações ativado",
      somDesativado: "Som das notificações desativado",
      visualTitulo: "Notificações visuais", visualDescricao: "Avisos na tela", visualAtivado: "Visuais ativadas", visualDesativado: "Visuais desativadas",
      chatInternoTitulo: "Notificações do chat interno", chatInternoDescricao: "Avisos internos", chatInternoAtivado: "Internas ativadas", chatInternoDesativado: "Internas desativadas",
      duracaoTitulo: "Duração dos avisos", duracaoDescricao: "Duração", duracaoOpcao: "{segundos} segundos",
      posicaoTitulo: "Posição dos avisos", posicaoDescricao: "Posição", posicaoTopo: "Em cima", posicaoBaixo: "Embaixo",
      previewContinua: "…",
    },
  }),
}));

const definirVisualHabilitado = vi.fn();
const definirChatInternoHabilitado = vi.fn();
const definirDuracaoSegundos = vi.fn();
const definirPosicao = vi.fn();

vi.mock("@/lib/atendimento/preferencias-notificacoes", () => ({
  usePreferenciaSomDeNotificacao: () => ({ somHabilitado: true, definirSomHabilitado: vi.fn() }),
  usePreferenciaVisualDeNotificacao: () => ({ visualHabilitado: true, definirVisualHabilitado }),
  usePreferenciaChatInternoDeNotificacao: () => ({ chatInternoHabilitado: true, definirChatInternoHabilitado }),
  usePreferenciaDuracaoDeNotificacao: () => ({ duracaoSegundos: 3, definirDuracaoSegundos }),
  usePreferenciaPosicaoDeNotificacao: () => ({ posicao: "TOPO", definirPosicao }),
}));

vi.mock("@/lib/equipe/use-equipe", () => ({
  useMeuUsuario: () => ({ data: { id: "ana", nome: "Ana Atendente", email: "ana@example.invalid", papel: "ATENDENTE", presenca: "ONLINE", telefone: null, cargo: "Consultora", fotoUrl: null, senhaAlteradaEm: "2026-05-01T00:00:00Z" }, isLoading: false, isError: false }),
  useAtualizarMeuUsuario: () => ({ mutate, isPending: false, isError: false }),
  useAtualizarMinhaFoto: () => ({ mutate: vi.fn(), isPending: false, isError: false }),
  useRemoverMinhaFoto: () => ({ mutate: vi.fn(), isPending: false, isError: false }),
}));

vi.mock("@/components/shell/cabecalho-lista-v2", () => ({ CabecalhoListaV2: () => null }));

vi.mock("next/link", () => ({ default: ({ children, ...props }: { children: ReactNode; href: string }) => <a {...props}>{children}</a> }));

import { VideoTutorialSchema } from "@/lib/config/schema";
import { PaginaConfiguracoes } from "./pagina-configuracoes";

const videoPadrao = VideoTutorialSchema.parse({});
Object.assign(catalogo.video, videoPadrao);

describe("pagina de configurações", () => {
  it("abre o tutorial num diálogo, sem autoplay, e pausa o vídeo ao fechar", () => {
    const pausar = vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
    render(<PaginaConfiguracoes />);

    expect(screen.getByRole("heading", { name: videoPadrao.cartaoTitulo })).toBeInTheDocument();
    expect(document.querySelector("video")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: videoPadrao.cartaoAcao }));

    const dialogo = screen.getByRole("dialog", { name: videoPadrao.cartaoTitulo });
    const video = within(dialogo).getByLabelText(videoPadrao.rotulo);
    expect(video).toHaveAttribute("src", videoPadrao.url);
    expect(video).toHaveAttribute("poster", videoPadrao.capa);
    expect(video).not.toHaveAttribute("autoplay");
    fireEvent.click(within(dialogo).getByRole("button", { name: "Close" }));

    expect(pausar).toHaveBeenCalled();
    pausar.mockRestore();
  });

  it("esconde o cartão do tutorial quando a URL do vídeo está vazia", () => {
    catalogo.video.url = "";
    render(<PaginaConfiguracoes />);

    expect(screen.queryByRole("heading", { name: videoPadrao.cartaoTitulo })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: videoPadrao.cartaoAcao })).not.toBeInTheDocument();
    catalogo.video.url = videoPadrao.url;
  });

  it("edita os dados do perfil em uma única submissão", () => {
    render(<PaginaConfiguracoes />);

    expect(screen.getByDisplayValue("ana@example.invalid")).not.toBeDisabled();
    expect(screen.queryByLabelText("Senha atual")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Salvar perfil" })).not.toBeInTheDocument();
    expect(screen.getByDisplayValue("Consultora")).not.toBeDisabled();
    expect(screen.getByText("ATENDENTE")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Alterar senha" })).toHaveAttribute("href", "/trocar-senha");

    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Ana Atualizada" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar perfil" }));

    expect(mutate).toHaveBeenCalledWith(
      { nome: "Ana Atualizada", email: "ana@example.invalid", telefone: null, cargo: "Consultora", senhaAtual: null },
      expect.any(Object),
    );
  });

  it("pede a senha só ao mudar o e-mail e descarta o rascunho", () => {
    render(<PaginaConfiguracoes />);
    const email = screen.getByLabelText("E-mail");
    fireEvent.change(email, { target: { value: "novo@empresa.invalid" } });
    expect(screen.getByLabelText("Senha atual")).toBeRequired();
    const notificacoes = screen.getByRole("button", { name: "Notificações" });
    fireEvent.click(notificacoes);
    expect(notificacoes).toHaveAttribute("aria-current", "location");
    expect(screen.getByRole("heading", { name: "Notificações" }).parentElement).toHaveFocus();
    expect(email).toHaveValue("novo@empresa.invalid");
    fireEvent.click(screen.getByRole("button", { name: "Descartar" }));
    expect(email).toHaveValue("ana@example.invalid");
    expect(screen.queryByLabelText("Senha atual")).not.toBeInTheDocument();
    expect(screen.queryByText("Alterações não salvas")).not.toBeInTheDocument();
  });

  it("exibe e grava as quatro novas preferências", () => {
    render(<PaginaConfiguracoes />);

    fireEvent.click(screen.getByRole("button", { name: "Notificações" }));
    expect(screen.getByRole("switch", { name: "Notificações visuais" })).toBeChecked();
    expect(screen.getByRole("switch", { name: "Notificações do chat interno" })).toBeChecked();
    const duracao = screen.getByRole("radiogroup", { name: "Duração dos avisos" });
    expect(within(duracao).getByRole("radio", { name: "3 segundos" })).toBeChecked();
    expect(within(duracao).getByRole("radio", { name: "8 segundos" })).not.toBeChecked();
    const posicao = screen.getByRole("radiogroup", { name: /Posição dos avisos/ });
    expect(within(posicao).getByRole("radio", { name: "Em cima" })).toBeChecked();
    fireEvent.click(within(duracao).getByRole("radio", { name: "8 segundos" }));
    fireEvent.click(within(posicao).getByRole("radio", { name: "Embaixo" }));
    expect(definirDuracaoSegundos).toHaveBeenCalledWith(8);
    expect(definirPosicao).toHaveBeenCalledWith("BAIXO");

    fireEvent.click(screen.getByRole("switch", { name: "Notificações visuais" }));
    fireEvent.click(screen.getByRole("switch", { name: "Notificações do chat interno" }));
    expect(definirVisualHabilitado.mock.calls[0]?.[0]).toBe(false);
    expect(definirChatInternoHabilitado.mock.calls[0]?.[0]).toBe(false);
  });
});
