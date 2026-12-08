import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ErroDeApi } from "@/lib/api/errors";
import { TextosProvider } from "@/lib/config/textos-provider";
import { useJanelaDeLigacao } from "@/lib/telefonia/janela-de-ligacao";
import { ROTA_DO_SOFTPHONE } from "@/lib/telefonia/sip/credencial";
import { useAberturaDeLigacao } from "@/lib/telefonia/use-telefonia";
import { definirCapacidadesDeTeste } from "@/test/capacidades-de-teste";
import { textosReais } from "@/test/textos-reais";

import { ProvedorDeLigacao } from "./provedor-de-ligacao";

/**
 * Janela com a flag `telefonia` e a capacidade `telefonia.ligar` (E239): o controle é o real e a
 * credencial vem de `GET /api/v1/telefonia/softphone`. Sem ramal ou sem configuração, a janela diz
 * isso e nunca cai na demonstração.
 */
const api = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api/http-client", () => ({ apiFetch: api }));
vi.mock("@/lib/config/use-funcionalidades", () => ({
  useFuncionalidadesHabilitadas: () => ({ isPending: false, isError: false, data: ["telefonia"], refetch: () => undefined }),
}));
vi.mock("@/lib/agenda/use-agenda", () => ({
  useLeadsDaAgenda: () => ({ isPending: false, isError: false, data: { leads: [], pagina: 0, temMais: false }, refetch: () => undefined }),
}));

const t = textosReais.telefonia.janela;
const ESPERA = { timeout: 5_000 };

function Rota() {
  const abrir = useAberturaDeLigacao();
  return <button type="button" onClick={() => abrir?.()}>abrir janela</button>;
}

function montar() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <TextosProvider textos={textosReais}>
        <ProvedorDeLigacao ligada>
          <Rota />
        </ProvedorDeLigacao>
      </TextosProvider>
    </QueryClientProvider>,
  );
}

function responderSoftphone(erro: ErroDeApi) {
  api.mockImplementation((rota: string) => (rota === ROTA_DO_SOFTPHONE ? Promise.reject(erro) : Promise.resolve({})));
}

async function abrirJanela(): Promise<HTMLElement> {
  fireEvent.click(screen.getByRole("button", { name: "abrir janela" }));
  return screen.findByRole("dialog", { name: t.rotulo }, ESPERA);
}

beforeEach(() => {
  api.mockReset();
  useJanelaDeLigacao.setState(useJanelaDeLigacao.getInitialState(), true);
});

describe("janela com o softphone real", () => {
  it("sem ramal: mostra 'sem ramal' e não abre a discagem de demonstração", async () => {
    responderSoftphone(new ErroDeApi(404, { status: 404, motivo: "SEM_RAMAL" }, "x"));
    montar();
    const janela = await abrirJanela();

    const aviso = await within(janela).findByRole("alert", {}, ESPERA);
    expect(aviso).toHaveTextContent(t.indisponivel.sem_ramal.titulo);
    expect(within(janela).queryByRole("searchbox", { name: t.busca.clientes })).toBeNull();
    expect(useJanelaDeLigacao.getState().controle).toBeNull();
    expect(api).toHaveBeenCalledWith(ROTA_DO_SOFTPHONE, { cache: "no-store" });
  });

  it("telefonia não configurada: mostra o aviso da configuração", async () => {
    responderSoftphone(new ErroDeApi(503, { status: 503, motivo: "TELEFONIA_NAO_CONFIGURADA" }, "x"));
    montar();
    const janela = await abrirJanela();

    const aviso = await within(janela).findByRole("alert", {}, ESPERA);
    expect(aviso).toHaveTextContent(t.indisponivel.nao_configurada.titulo);
    expect(useJanelaDeLigacao.getState().controle).toBeNull();
  });

  it("sem a capacidade telefonia.ligar: fica na demonstração e não pede credencial", async () => {
    definirCapacidadesDeTeste({ negadas: ["telefonia.ligar"] });
    api.mockResolvedValue({});
    montar();
    await abrirJanela();
    await screen.findByRole("searchbox", { name: t.busca.clientes }, ESPERA);
    expect(api).not.toHaveBeenCalledWith(ROTA_DO_SOFTPHONE, expect.anything());
    expect(useJanelaDeLigacao.getState().controle?.modo).toBe("demonstracao");
  });
});
