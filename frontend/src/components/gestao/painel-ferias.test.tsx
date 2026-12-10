import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { SeletorDestinoAtendimento } from "@/components/atendimentos/seletor-destino-atendimento";
import { ErroDeApi } from "@/lib/api/errors";
import { GestaoTextosSchema } from "@/lib/config/schema-gestao";
import { PainelFerias } from "./painel-ferias";

const api = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api/http-client", () => ({ apiFetch: api }));
// O calendário já tem teste próprio; aqui cada campo recebe uma data fixa.
vi.mock("@/components/ui/seletor-data", () => ({
  SeletorData: ({ onChange, placeholder }: { onChange: (data: string) => void; placeholder: string }) => (
    <button type="button" onClick={() => onChange(placeholder === "Data de início" ? "2050-03-01" : "2050-03-10")}>
      {placeholder}
    </button>
  ),
}));

const textos = GestaoTextosSchema.parse(undefined).ferias;
const ficha = {
  habilitada: true,
  fuso: "America/Sao_Paulo",
  periodos: [
    { id: "p-passado", dataInicio: "2049-01-02", dataFim: "2049-01-09", situacao: "PASSADO" },
    { id: "p-atual", dataInicio: "2050-01-05", dataFim: "2050-01-20", situacao: "ATUAL" },
  ],
  substituto: null,
};
const ROTA = "/api/v1/usuarios/alvo-1/ferias";

function painel() {
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={cache}>
      <PainelFerias usuarioId="alvo-1" textos={textos} colegas={[{ id: "colega-1", nome: "Colega Um" }]} />
    </QueryClientProvider>,
  );
}

async function preencherDatas() {
  fireEvent.click(await screen.findByRole("button", { name: textos.agendar }));
  expect(screen.getByRole("button", { name: textos.salvar })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: textos.inicio }));
  fireEvent.click(screen.getByRole("button", { name: textos.fim }));
  fireEvent.click(screen.getByRole("button", { name: textos.salvar }));
}

async function escolher(campo: string, valor: string) {
  fireEvent.click(screen.getByRole("combobox", { name: campo }));
  const opcao = await screen.findByRole("option", { name: valor });
  fireEvent.pointerMove(opcao);
  fireEvent.pointerUp(opcao);
  fireEvent.keyDown(opcao, { key: "Enter" });
}

describe("férias na ficha do integrante", () => {
  beforeEach(() => api.mockReset());

  it("não mostra nada com a funcionalidade desligada", async () => {
    api.mockResolvedValue({ habilitada: false, fuso: "America/Sao_Paulo", periodos: [], substituto: null });
    const { container } = painel();
    await waitFor(() => expect(api).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it("lista os períodos e só deixa cancelar o que ainda não terminou", async () => {
    api.mockResolvedValueOnce(ficha).mockResolvedValueOnce({ ...ficha, periodos: [] });
    painel();
    const cancelar = await screen.findByRole("button", { name: "Cancelar férias de 05/01/2050 a 20/01/2050" });
    expect(screen.queryByRole("button", { name: /02\/01\/2049/ })).not.toBeInTheDocument();

    fireEvent.click(cancelar);

    await screen.findByText(textos.vazio);
    expect(api).toHaveBeenLastCalledWith(`${ROTA}/p-atual`, { method: "DELETE" });
  });

  it("agenda com as datas escolhidas", async () => {
    api.mockResolvedValueOnce(ficha).mockResolvedValueOnce(ficha);
    painel();

    await preencherDatas();

    await waitFor(() => expect(api).toHaveBeenLastCalledWith(ROTA, {
      method: "POST", body: JSON.stringify({ dataInicio: "2050-03-01", dataFim: "2050-03-10" }),
    }));
    await screen.findByRole("button", { name: textos.agendar });
  });

  it("explica a recusa por sobreposição e mantém o formulário aberto", async () => {
    api.mockResolvedValueOnce(ficha).mockRejectedValueOnce(new ErroDeApi(409, null, "conflito"));
    painel();

    await preencherDatas();

    expect(await screen.findByRole("alert")).toHaveTextContent(textos.erroSobreposicao);
    expect(screen.getByRole("button", { name: textos.salvar })).toBeEnabled();
  });

  it.each([
    ["Rodízio", { destino: "RODIZIO", substitutoId: null }],
    ["Colega Um", { destino: "USUARIO", substitutoId: "colega-1" }],
  ])("grava quem assume: %s", async (opcao, corpo) => {
    api.mockResolvedValueOnce(ficha).mockResolvedValueOnce({ ...ficha, substituto: corpo });
    painel();
    await screen.findByRole("combobox", { name: textos.quemAssume });

    await escolher(textos.quemAssume, opcao);

    await waitFor(() => expect(api).toHaveBeenLastCalledWith("/api/v1/usuarios/alvo-1/substituto-em-ferias", {
      method: "PUT", body: JSON.stringify(corpo),
    }));
  });
});

describe("selo de férias no seletor de transferência", () => {
  it("avisa sem impedir a escolha", () => {
    const onSelecionar = vi.fn();
    render(
      <SeletorDestinoAtendimento
        destinos={[{ id: "a", nome: "Colega Um" }, { id: "b", nome: "Colega Dois" }]}
        selos={new Map([["a", "Férias até 10/03"]])}
        desabilitado={false}
        aberto
        textos={{ outros: "Outros", voltar: "Voltar" }}
        onSelecionar={onSelecionar}
      />,
    );

    expect(screen.getAllByText("Férias até 10/03")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: /Colega Um/ }));
    expect(onSelecionar).toHaveBeenCalledWith({ id: "a", nome: "Colega Um" });
  });
});
