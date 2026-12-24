import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { TextosSchema, type Textos } from "@/lib/config/schema";
import { TextosProvider } from "@/lib/config/textos-provider";
import { PrimeiroAcesso } from "./primeiro-acesso";

vi.mock("@/lib/equipe/use-equipe", () => ({
  useMeuUsuario: () => ({ data: undefined, isPending: false, isError: false }),
  useAtualizarMeuUsuario: () => ({ mutate: vi.fn(), isPending: false, isError: false }),
  useAtualizarMinhaFoto: () => ({ mutate: vi.fn(), isPending: false, isError: false }),
}));

const catalogo = () => JSON.parse(readFileSync(resolve(process.cwd(), "../backend/crm-app/src/main/resources/textos.json"), "utf8"));
const textos = TextosSchema.parse(catalogo());
const passo = textos.trocarSenha.primeiroAcesso!;

function abrirEtapaDoVideo(catalogoUsado: Textos = textos, onConcluir = vi.fn()) {
  render(<TextosProvider textos={catalogoUsado}><PrimeiroAcesso onConcluir={onConcluir} /></TextosProvider>);
  fireEvent.click(screen.getByRole("button", { name: passo.pular }));
  return onConcluir;
}

describe("primeiro acesso: vídeo de tutorial", () => {
  it("mostra o vídeo acima das dicas, com capa e sem autoplay", () => {
    abrirEtapaDoVideo();

    const video = screen.getByLabelText<HTMLVideoElement>(passo.video.rotulo);
    expect(video).toHaveAttribute("src", "/videos/tutorial-geral-atendente.mp4");
    expect(video).toHaveAttribute("poster", "/videos/tutorial-geral-atendente-capa.jpg");
    expect(video).toHaveAttribute("preload", "metadata");
    expect(video).toHaveAttribute("controls");
    expect(video).toHaveAttribute("playsinline");
    expect(video).not.toHaveAttribute("autoplay");
    expect(video.compareDocumentPosition(screen.getByRole("list")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole("heading", { name: passo.video.titulo })).toBeVisible();
    expect(screen.getByText(passo.video.duracao)).toBeVisible();
    expect(screen.getByText(passo.video.descricao)).toBeVisible();
  });

  it("conclui sem exigir que o vídeo seja assistido", () => {
    const onConcluir = abrirEtapaDoVideo();

    fireEvent.click(screen.getByRole("button", { name: passo.concluir }));

    expect(onConcluir).toHaveBeenCalledOnce();
  });

  it("troca o player por um aviso discreto quando o vídeo falha, sem bloquear a conclusão", () => {
    const onConcluir = abrirEtapaDoVideo();

    fireEvent.error(screen.getByLabelText(passo.video.rotulo));

    expect(screen.getByRole("status")).toHaveTextContent(passo.video.erro);
    expect(screen.queryByLabelText(passo.video.rotulo)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: passo.concluir }));
    expect(onConcluir).toHaveBeenCalledOnce();
  });

  it("não mostra nada do vídeo quando a instância deixa a URL vazia", () => {
    const semVideo = catalogo();
    semVideo.trocarSenha.primeiroAcesso.video = { url: "" };
    abrirEtapaDoVideo(TextosSchema.parse(semVideo));

    expect(document.querySelector("video")).toBeNull();
    expect(screen.queryByText(passo.video.titulo)).not.toBeInTheDocument();
    expect(screen.getByRole("list")).toBeVisible();
    expect(screen.getByRole("button", { name: passo.concluir })).toBeEnabled();
  });

  it("usa o vídeo padrão quando o catálogo da instância é anterior à chave", () => {
    const antigo = catalogo();
    delete antigo.trocarSenha.primeiroAcesso.video;

    expect(TextosSchema.parse(antigo).trocarSenha.primeiroAcesso?.video).toEqual(passo.video);
  });
});
