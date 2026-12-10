import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { CartaoAtendimento, EstadoAtendimentoSelecionado } from "@/lib/atendimento/types";
import { TextosSchema } from "@/lib/config/schema";
import { definirCapacidadesDeTeste } from "@/test/capacidades-de-teste";

vi.mock("@/lib/auth/auth-store", () => ({
  useAuthStore: (seletor: (estado: { accessToken: null; papel: string; usuarioId: string }) => unknown) =>
    seletor({ accessToken: null, papel: "GESTOR", usuarioId: "usuario-1" }),
}));
vi.mock("@/lib/atendimento/use-participantes", () => ({ useParticipantes: () => ({ data: [], recarregar: vi.fn() }) }));
vi.mock("@/lib/atendimento/use-participacao", () => ({
  aprovarPedido: vi.fn(), entrarAtendimento: vi.fn(), invalidarParticipacao: vi.fn(), pedirEntrada: vi.fn(),
  recusarPedido: vi.fn(), sairAtendimento: vi.fn(), useMeuPedido: () => null, usePedidosPendentes: () => [],
}));
vi.mock("@/lib/atendimento/use-transferir-finalizar", () => ({
  useFinalizarAtendimento: () => ({ mutate: vi.fn(), isPending: false }),
  useRegistrarResultadoVenda: () => ({ mutate: vi.fn(), isPending: false }),
}));
vi.mock("@/lib/lead/use-painel-lead", () => ({ useLead: () => ({ data: { telefone: null, empresa: null } }) }));
vi.mock("@/lib/config/textos-provider", () => ({
  useTextos: () => TextosSchema.parse(JSON.parse(readFileSync(resolve(process.cwd(), "../backend/crm-app/src/main/resources/textos.json"), "utf8"))),
}));
vi.mock("./atalho-tags", () => ({ AtalhoTags: () => null, DialogoTagsDoLead: () => null }));
vi.mock("./dialogo-convidar", () => ({ DialogoConvidar: () => null }));
vi.mock("./dialogo-transferir", () => ({
  DialogoTransferir: ({ aberto, onFechar }: { aberto: boolean; onFechar: () => void }) =>
    aberto ? <div role="dialog">painel-transferencia<button type="button" onClick={onFechar}>fechar</button></div> : null,
}));

import { CabecalhoConversa } from "./cabecalho-conversa";

const conversa: CartaoAtendimento = {
  atendimentoId: "atendimento-1", leadId: "lead-1", leadNome: "Ana Vidros", leadFotoUrl: null, leadEmpresa: null,
  canalTipo: "WHATSAPP", etapaId: null, etapaNome: null, etapaCor: null, status: "EM_ATENDIMENTO",
  atendenteId: "usuario-1", atendenteNome: "Jardel", ultimaMensagemPreview: null, ultimaMensagemRemetenteTipo: null,
  ultimaMensagemEm: null, ultimaMensagemDoLeadEm: null, naoLidas: 0,
};
const estado: EstadoAtendimentoSelecionado = {
  cartao: conversa, versao: 1, participantes: [], usuarioAtualEhResponsavel: true, usuarioAtualParticipa: false, podeEnviar: true,
};

function cabecalho(abrirTransferencia: boolean, onTransferenciaConcluida = vi.fn()) {
  render(<CabecalhoConversa conversa={conversa} estado={estado} buscaAberta={false} onAlternarBusca={vi.fn()}
    painelDetalhesAberto onAlternarPainelDetalhes={vi.fn()} abrirTransferencia={abrirTransferencia}
    onTransferenciaConcluida={onTransferenciaConcluida} />);
  return onTransferenciaConcluida;
}

describe("Transferir pedido pelo menu do card (E244)", () => {
  it("abre o mesmo painel de transferência do cabeçalho; fechar encerra o pedido", () => {
    const concluir = cabecalho(true);

    expect(screen.getByRole("dialog")).toHaveTextContent("painel-transferencia");
    fireEvent.click(screen.getByRole("button", { name: "fechar" }));
    expect(concluir).toHaveBeenCalledTimes(1);
  });

  it("sem pedido, o painel continua fechado", () => {
    cabecalho(false);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("sem a capacidade, o pedido não abre nada (mesma regra do botão Transferir)", () => {
    definirCapacidadesDeTeste({ negadas: ["atendimentos.transferir", "atendimentos.devolver_ia"] });
    cabecalho(true);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
