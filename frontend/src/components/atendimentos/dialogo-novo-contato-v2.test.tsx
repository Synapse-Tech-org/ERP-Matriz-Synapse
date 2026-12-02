import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { TextosSchema } from "@/lib/config/schema";
import { definirCapacidadesDeTeste } from "@/test/capacidades-de-teste";

const apiMocks = vi.hoisted(() => ({
  obterCapacidadeDoCanal: vi.fn(),
  listarTemplatesWhatsApp: vi.fn(),
}));
vi.mock("@/lib/config/textos-provider", () => ({ useTextos: () => TextosSchema.parse(JSON.parse(readFileSync(resolve(process.cwd(), "../backend/crm-app/src/main/resources/textos.json"), "utf8"))) }));
vi.mock("@/lib/atendimento/api", () => apiMocks);

import { DialogoNovoContato } from "./dialogo-novo-contato";

const t = TextosSchema.parse(JSON.parse(readFileSync(resolve(process.cwd(), "../backend/crm-app/src/main/resources/textos.json"), "utf8"))).atendimentos.novoContato;

function renderizar(ui: ReactElement) {
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  cliente.setQueryData(["config", "canal"], { exigeTemplateForaDaJanela: false });
  return render(<QueryClientProvider client={cliente}>{ui}</QueryClientProvider>);
}

beforeEach(() => {
  definirCapacidadesDeTeste({ negadas: ["templates.editar", "templates.excluir"] });
  apiMocks.obterCapacidadeDoCanal.mockResolvedValue({ exigeTemplateForaDaJanela: false, gerenciaTemplates: true });
  apiMocks.listarTemplatesWhatsApp.mockResolvedValue([]);
});

describe("DialogoNovoContato no layout V2 (E236 §6)", () => {
  it("mostra o campo WhatsApp e envia o mesmo pedido de antes", () => {
    const confirmar = vi.fn();
    renderizar(<DialogoNovoContato aberto layoutV2 onFechar={vi.fn()} onConfirmar={confirmar} />);

    expect(screen.queryByLabelText(t.telefone)).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(t.nome), { target: { value: "Maria" } });
    fireEvent.change(screen.getByLabelText(t.whatsapp), { target: { value: "83999998888" } });
    expect(screen.getByLabelText(t.whatsapp)).toHaveValue("(83) 99999-8888");
    fireEvent.click(screen.getByRole("button", { name: t.confirmar }));

    expect(confirmar).toHaveBeenCalledWith({ nome: "Maria", telefone: "(83) 99999-8888" });
  });

  it("mantém as validações existentes", () => {
    const confirmar = vi.fn();
    renderizar(<DialogoNovoContato aberto layoutV2 onFechar={vi.fn()} onConfirmar={confirmar} />);
    fireEvent.click(screen.getByRole("button", { name: t.confirmar }));
    expect(screen.getByText(t.nomeObrigatorio)).toBeInTheDocument();
    expect(screen.getByText(t.telefoneObrigatorio)).toBeInTheDocument();
    expect(confirmar).not.toHaveBeenCalled();
  });

  it("o botão Fechar do cabeçalho fecha sem enviar e há um único botão de fechar", () => {
    const fechar = vi.fn();
    const confirmar = vi.fn();
    renderizar(<DialogoNovoContato aberto layoutV2 onFechar={fechar} onConfirmar={confirmar} />);
    const botoes = screen.getAllByRole("button", { name: t.fechar });
    expect(botoes).toHaveLength(1);
    fireEvent.click(botoes[0]);
    expect(fechar).toHaveBeenCalledOnce();
    expect(confirmar).not.toHaveBeenCalled();
  });

  it("fora do V2 o rótulo continua Telefone", () => {
    renderizar(<DialogoNovoContato aberto onFechar={vi.fn()} onConfirmar={vi.fn()} />);
    expect(screen.getByLabelText(t.telefone)).toBeInTheDocument();
    expect(screen.queryByLabelText(t.whatsapp)).not.toBeInTheDocument();
  });
});
