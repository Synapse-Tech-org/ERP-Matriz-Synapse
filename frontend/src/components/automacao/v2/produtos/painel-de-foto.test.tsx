import { fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ErroDeApi } from "@/lib/api/errors";
import { produto } from "@/test/fabricas-de-produtos";
import { renderizarProdutos, textosDeProdutos } from "@/test/render-produtos";

const api = vi.hoisted(() => ({ consultarFoto: vi.fn(), pedirEnvioDeFoto: vi.fn(), confirmarFoto: vi.fn(), removerFoto: vi.fn() }));
const armazenamento = vi.hoisted(() => ({ enviarAoArmazenamento: vi.fn() }));
vi.mock("@/lib/produtos/api", async (importOriginal) => ({ ...(await importOriginal<object>()), ...api }));
vi.mock("@/lib/produtos/envio-de-foto", async (importOriginal) => ({ ...(await importOriginal<object>()), ...armazenamento }));

import { PainelDeFoto } from "./painel-de-foto";

const t = textosDeProdutos.foto;
const POLITICA = { imagemId: "img1", url: "https://storage.test/produtos", campos: { key: "k", policy: "p" }, tamanhoMaximo: 5_000_000, tipos: ["image/png"], expiraEm: "" };
const PRONTA = { imagemId: "img0", status: "PRONTA", motivo: null, miniaturaUrl: "https://storage.test/m.webp", ampliadaUrl: "https://storage.test/a.webp", largura: 800, altura: 800 };

const abrir = (podeEditar = true) => renderizarProdutos(<PainelDeFoto produto={produto()} podeEditar={podeEditar} onFechar={vi.fn()} />);
const escolher = (arquivo: File) => fireEvent.change(screen.getByLabelText(t.escolher, { selector: "input" }), { target: { files: [arquivo] } });

beforeEach(() => {
  Object.values({ ...api, ...armazenamento }).forEach((simulado) => simulado.mockReset());
  api.consultarFoto.mockRejectedValue(new ErroDeApi(404, null, "sem foto"));
});

describe("painel de foto", () => {
  it("sem foto: placeholder e área de soltar", async () => {
    abrir();
    expect(await screen.findByRole("dialog", { name: "Foto de Camiseta básica" })).toBeInTheDocument();
    expect(await screen.findByText(t.sem)).toBeInTheDocument();
    expect(screen.getByText(t.soltar)).toBeInTheDocument();
  });

  it("envia direto ao armazenamento com a política e confirma", async () => {
    api.pedirEnvioDeFoto.mockResolvedValue(POLITICA);
    armazenamento.enviarAoArmazenamento.mockImplementation(async (_p, _a, aoProgredir: (n: number) => void) => aoProgredir(50));
    api.confirmarFoto.mockResolvedValue({ status: "PROCESSANDO" });
    abrir();
    await screen.findByText(t.sem);
    const arquivo = new File(["x"], "foto.png", { type: "image/png" });
    escolher(arquivo);
    await waitFor(() => expect(api.confirmarFoto).toHaveBeenCalledWith("p1", "img1"));
    expect(api.pedirEnvioDeFoto).toHaveBeenCalledWith("p1", { tipo: "image/png", bytes: 1 });
    expect(armazenamento.enviarAoArmazenamento).toHaveBeenCalledWith(POLITICA, arquivo, expect.any(Function));
  });

  it("recusa do servidor aparece com o motivo dele", async () => {
    api.pedirEnvioDeFoto.mockRejectedValue(new ErroDeApi(400, { codigo: "CATALOGO_FOTO_GRANDE", detail: "A foto passa de 5 MB." }, "x"));
    abrir();
    await screen.findByText(t.sem);
    escolher(new File(["x"], "foto.png", { type: "image/png" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("A foto passa de 5 MB.");
  });

  it("foto pronta: ampliada, trocar e remover com confirmação", async () => {
    api.consultarFoto.mockResolvedValue(PRONTA);
    api.removerFoto.mockResolvedValue(undefined);
    abrir();
    expect(await screen.findByRole("img", { name: "Foto de Camiseta básica" })).toHaveAttribute("src", PRONTA.ampliadaUrl);
    expect(screen.getByRole("button", { name: t.trocar })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: t.remover }));
    const confirmar = await screen.findByRole("alertdialog").catch(() => screen.getByRole("dialog", { name: t.removerTitulo }));
    fireEvent.click(Array.from(confirmar.querySelectorAll("button")).find((botao) => botao.textContent === t.remover)!);
    await waitFor(() => expect(api.removerFoto).toHaveBeenCalledWith("p1"));
  });

  it("só leitura não oferece envio", async () => {
    api.consultarFoto.mockResolvedValue(PRONTA);
    abrir(false);
    await screen.findByRole("img", { name: "Foto de Camiseta básica" });
    expect(screen.queryByText(t.soltar)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: t.remover })).not.toBeInTheDocument();
  });
});
