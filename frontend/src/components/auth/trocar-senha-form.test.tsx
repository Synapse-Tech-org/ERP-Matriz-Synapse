import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useAuthStore } from "@/lib/auth/auth-store";
import { TextosSchema } from "@/lib/config/schema";
import { TextosProvider } from "@/lib/config/textos-provider";
import { TrocarSenhaForm } from "./trocar-senha-form";

const navegar = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => navegar }));
vi.mock("./primeiro-acesso", () => ({ PrimeiroAcesso: () => <p>Etapa de primeiro acesso</p> }));

const textos = TextosSchema.parse(JSON.parse(readFileSync(resolve(
  dirname(fileURLToPath(import.meta.url)), "../../../../backend/crm-app/src/main/resources/textos.json",
), "utf8")));

function renderizar() {
  render(<TextosProvider textos={textos}><TrocarSenhaForm /></TextosProvider>);
}

describe("TrocarSenhaForm", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({ status: "autenticado", precisaTrocarSenha: true, accessToken: "sessao-sintetica" });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    useAuthStore.getState().limparSessao();
  });

  it("encerra a sessão pelo fluxo existente sem depender da navegação do shell", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);
    renderizar();

    fireEvent.click(screen.getByRole("button", { name: textos.rodape.sair }));

    await waitFor(() => expect(navegar.replace).toHaveBeenCalledWith("/login"));
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith("/api/auth/logout", { method: "POST" });
    expect(useAuthStore.getState().status).toBe("nao-autenticado");
  });

  it("não duplica a saída no formulário de troca voluntária", () => {
    useAuthStore.setState({ precisaTrocarSenha: false });
    renderizar();
    expect(screen.queryByRole("button", { name: textos.rodape.sair })).not.toBeInTheDocument();
  });

  it("continua para o primeiro acesso após adotar a nova sessão", async () => {
    const payload = btoa(JSON.stringify({ senha_provisoria: false }));
    const fetchMock = vi.fn().mockResolvedValue(Response.json({
      accessToken: `teste.${payload}.assinatura`, expiraEmSegundos: 900,
    }));
    vi.stubGlobal("fetch", fetchMock);
    renderizar();

    fireEvent.change(screen.getByLabelText(textos.trocarSenha.campoSenhaAtual), { target: { value: "provisoria-local" } });
    fireEvent.change(screen.getByLabelText(textos.trocarSenha.campoNovaSenha), { target: { value: "nova-local" } });
    fireEvent.change(screen.getByLabelText(textos.trocarSenha.campoConfirmarSenha), { target: { value: "nova-local" } });
    fireEvent.click(screen.getByRole("button", { name: textos.trocarSenha.botaoSalvar }));

    expect(await screen.findByText("Etapa de primeiro acesso")).toBeVisible();
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(fetchMock).toHaveBeenCalledWith("/api/auth/trocar-senha", expect.objectContaining({ method: "POST" }));
    expect(useAuthStore.getState().precisaTrocarSenha).toBe(false);
  });
});
