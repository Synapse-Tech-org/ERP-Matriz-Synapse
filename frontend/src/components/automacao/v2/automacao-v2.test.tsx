import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { TextosSchema } from "@/lib/config/schema";
import { definirCapacidadesDeTeste } from "@/test/capacidades-de-teste";

import { PaginaAutomacao } from "../pagina-automacao";

const estado = vi.hoisted(() => ({ parametros: [] as unknown[], aba: "geral", papel: "GESTOR" }));
const gravar = vi.hoisted(() => vi.fn());
const trocarUrl = vi.hoisted(() => vi.fn());

vi.mock("@/lib/config/textos-provider", () => ({ useTextos: () => textos }));
vi.mock("@/lib/auth/auth-store", () => ({ useAuthStore: (seletor: (s: unknown) => unknown) => seletor({ papel: estado.papel }) }));
vi.mock("@/components/shell/cabecalho-lista-v2", () => ({ CabecalhoListaV2: () => null }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: trocarUrl, push: trocarUrl }),
  useSearchParams: () => new URLSearchParams(`aba=${estado.aba}`),
}));
vi.mock("@/lib/equipe/use-equipe", () => ({
  useEquipe: () => ({ data: [], isLoading: false, isError: false, refetch: vi.fn() }),
  useAtualizarDisponibilidadeParaIa: () => ({ mutate: vi.fn(), isPending: false }),
}));
vi.mock("@/lib/automacao/use-automacao", () => ({
  useConfiguracaoAutomacao: () => ({ data: estado.parametros, isLoading: false, isError: false, refetch: vi.fn() }),
  useAtualizarParametroAutomacao: () => ({ mutate: gravar, mutateAsync: gravar, isPending: false, isError: false }),
  useTelemetriaAutomacao: () => ({ data: undefined, isLoading: false, isError: false, refetch: vi.fn() }),
  useRecursosIa: () => ({ data: undefined, isLoading: true, isError: false, refetch: vi.fn() }),
  useAtualizarResumoIa: () => ({ mutate: vi.fn(), isPending: false }),
}));

const textos = TextosSchema.parse(JSON.parse(readFileSync(resolve(process.cwd(), "../backend/crm-app/src/main/resources/textos.json"), "utf8")));
const t = textos.automacao.v2;

const parametro = (chave: string, valor: string, tipo = "TEXT", extra: Record<string, unknown> = {}) =>
  ({ chave, valor, tipo, unidade: null, valorMin: null, valorMax: null, descricao: `Descrição de ${chave}`, atualizadoEm: "2026-01-01T00:00:00Z", ...extra });

const FAQ = [
  { pergunta: "Qual o horário?", resposta: "Das 8h às 18h.", ativo: true, categoria: "geral" },
  { pergunta: "Vocês entregam?", resposta: "Sim.", ativo: false },
];
const MENSAGENS = [
  { chave: "BOAS_VINDAS", texto: "Olá!", ativo: true },
  { chave: "SEM_ATENDENTES_DISPONIVEIS", texto: "{nome}, já voltamos.", ativo: true },
];

function abrir(aba: string, parametros: unknown[]) {
  estado.aba = aba;
  estado.parametros = parametros;
  return render(<PaginaAutomacao visualV2 />);
}

const valorGravado = () => JSON.parse(gravar.mock.calls.at(-1)![0].valor);

beforeEach(() => {
  gravar.mockReset().mockResolvedValue(undefined);
  trocarUrl.mockReset();
  estado.papel = "GESTOR";
});

describe("Base de conhecimento", () => {
  const faq = () => [parametro("ia.faq", JSON.stringify(FAQ))];

  it("lista com contagem, edita e grava o array inteiro com campos desconhecidos e ordem", async () => {
    abrir("conhecimento", faq());
    expect(screen.getByText("2 perguntas, 1 ativas")).toBeInTheDocument();

    const cartao = screen.getByRole("article", { name: "Qual o horário?" });
    fireEvent.click(within(cartao).getByRole("button", { name: t.faq.editar }));
    const dialogo = screen.getByRole("dialog");
    expect(within(dialogo).getByRole("button", { name: t.comum.salvar })).toBeDisabled();
    fireEvent.change(within(dialogo).getByLabelText(t.faq.resposta), { target: { value: "Das 9h às 17h." } });
    fireEvent.click(within(dialogo).getByRole("button", { name: t.comum.salvar }));

    await waitFor(() => expect(gravar).toHaveBeenCalledTimes(1));
    expect(gravar.mock.calls[0][0].chave).toBe("ia.faq");
    expect(valorGravado()).toEqual([{ ...FAQ[0], resposta: "Das 9h às 17h." }, FAQ[1]]);
  });

  it("cria pergunta nova só com os dois campos preenchidos", async () => {
    abrir("conhecimento", faq());
    fireEvent.click(screen.getByRole("button", { name: t.faq.nova }));
    const dialogo = screen.getByRole("dialog");
    const salvar = within(dialogo).getByRole("button", { name: t.comum.salvar });
    fireEvent.change(within(dialogo).getByLabelText(t.faq.pergunta), { target: { value: "Aceita cartão?" } });
    expect(salvar).toBeDisabled();
    fireEvent.change(within(dialogo).getByLabelText(t.faq.resposta), { target: { value: "Sim." } });
    fireEvent.click(salvar);

    await waitFor(() => expect(gravar).toHaveBeenCalled());
    expect(valorGravado()).toEqual([...FAQ, { pergunta: "Aceita cartão?", resposta: "Sim.", ativo: true }]);
  });

  it("desativa na hora e exclui só depois de confirmar", async () => {
    abrir("conhecimento", faq());
    fireEvent.click(screen.getByRole("switch", { name: t.faq.ativar.replace("{pergunta}", "Qual o horário?") }));
    await waitFor(() => expect(gravar).toHaveBeenCalled());
    expect(valorGravado()[0]).toEqual({ ...FAQ[0], ativo: false });

    gravar.mockClear();
    const cartao = screen.getByRole("article", { name: "Vocês entregam?" });
    fireEvent.click(within(cartao).getByRole("button", { name: t.faq.excluir }));
    expect(gravar).not.toHaveBeenCalled();
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: t.faq.excluir }));
    await waitFor(() => expect(gravar).toHaveBeenCalled());
    expect(valorGravado()).toEqual([FAQ[0]]);
  });

  it("busca pela pergunta ou pela resposta", () => {
    abrir("conhecimento", faq());
    fireEvent.change(screen.getByRole("searchbox", { name: t.faq.buscar }), { target: { value: "entregam" } });
    expect(screen.getAllByRole("article")).toHaveLength(1);
  });

  it("valor inválido vira aviso e nada é sobrescrito", () => {
    abrir("conhecimento", [parametro("ia.faq", "[{\"pergunta\":\"sem resposta\",\"ativo\":true}]")]);
    expect(screen.getByText(t.comum.conteudoInvalidoTitulo)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: t.faq.nova })).not.toBeInTheDocument();
    expect(gravar).not.toHaveBeenCalled();
  });

  it("estado vazio oferece criar a primeira pergunta", () => {
    abrir("conhecimento", [parametro("ia.faq", "[]")]);
    expect(screen.getByRole("button", { name: t.faq.criarPrimeira })).toBeInTheDocument();
  });
});

describe("Mensagens do sistema", () => {
  const mensagens = () => [parametro("automacao.mensagens_sistema", JSON.stringify(MENSAGENS))];
  const cartaoDe = (chave: keyof typeof t.mensagens.eventos) =>
    screen.getByRole("region", { name: t.mensagens.eventos[chave].nome });

  it("mostra o catálogo e preserva as outras mensagens ao salvar", async () => {
    abrir("sistema", mensagens());
    for (const evento of Object.values(t.mensagens.eventos)) {
      expect(screen.getByRole("heading", { name: evento.nome })).toBeInTheDocument();
    }
    expect(screen.getByRole("region", { name: t.mensagens.outrasTitulo })).toHaveTextContent("Olá!");

    const cartao = cartaoDe("SEM_ATENDENTES_DISPONIVEIS");
    fireEvent.change(within(cartao).getByLabelText(t.mensagens.texto), { target: { value: "{nome},\njá voltamos!" } });
    fireEvent.click(within(cartao).getByRole("button", { name: t.comum.salvar }));

    await waitFor(() => expect(gravar).toHaveBeenCalled());
    expect(valorGravado()).toEqual([MENSAGENS[0], { ...MENSAGENS[1], texto: "{nome},\njá voltamos!" }]);
  });

  it("insere a variável e avisa quando o evento não a fornece", () => {
    abrir("sistema", mensagens());
    const cartao = cartaoDe("FORA_DO_EXPEDIENTE");
    const campo = within(cartao).getByLabelText(t.mensagens.texto) as HTMLTextAreaElement;
    fireEvent.click(within(cartao).getByRole("button", { name: t.mensagens.inserir.replace("{variavel}", t.mensagens.variaveis.horario) }));
    expect(campo.value).toBe("{{horario}}");
    fireEvent.change(campo, { target: { value: "Fale com {atendente}" } });
    expect(cartao).toHaveTextContent("{atendente}");
  });

  it("não liga nem salva mensagem vazia", () => {
    abrir("sistema", mensagens());
    const novo = cartaoDe("PEDIDO_DE_AVALIACAO");
    fireEvent.click(within(novo).getByRole("switch"));
    expect(within(novo).getByRole("alert")).toHaveTextContent(t.mensagens.erroAtivaVazia);

    const ligada = cartaoDe("SEM_ATENDENTES_DISPONIVEIS");
    fireEvent.change(within(ligada).getByLabelText(t.mensagens.texto), { target: { value: "   " } });
    expect(within(ligada).getByRole("button", { name: t.comum.salvar })).toBeDisabled();
    expect(gravar).not.toHaveBeenCalled();
  });

  it("sem texto ligado, a mensagem da fila informa o texto padrão que a automação envia", () => {
    abrir("sistema", mensagens());
    const cartao = cartaoDe("TRANSFERENCIA_AGUARDANDO_ATENDENTE");

    expect(cartao).toHaveTextContent(t.mensagens.textosPadrao.TRANSFERENCIA_AGUARDANDO_ATENDENTE);
    expect(cartao).toHaveTextContent(t.mensagens.somenteFila);
    expect(cartao).not.toHaveTextContent(t.mensagens.naoConfigurada);
  });

  it("chave duplicada gravada hoje bloqueia o editor", () => {
    abrir("sistema", [parametro("automacao.mensagens_sistema", JSON.stringify([MENSAGENS[0], MENSAGENS[0]]))]);
    expect(screen.getByText(t.comum.conteudoInvalidoTitulo)).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: t.mensagens.eventos.PEDIDO_DE_AVALIACAO.nome })).not.toBeInTheDocument();
  });
});

describe("controles por tipo e salvamento", () => {
  const CHAVE = "ia.contexto.mensagens";
  const limite = () => [parametro(CHAVE, "20", "INT", { valorMin: 5, valorMax: 100 })];
  const rotulo = t.chaves[CHAVE].rotulo;

  it("número: o botão só acende com mudança válida e grava o texto digitado", async () => {
    abrir("geral", limite());
    const salvar = screen.getByRole("button", { name: t.comum.salvar });
    const campo = screen.getByLabelText(rotulo);
    expect(salvar).toBeDisabled();
    fireEvent.change(campo, { target: { value: "500" } });
    expect(salvar).toBeDisabled();
    expect(screen.getByRole("alert")).toBeInTheDocument();
    fireEvent.change(campo, { target: { value: "40" } });
    fireEvent.click(salvar);

    await waitFor(() => expect(gravar).toHaveBeenCalledWith({ chave: CHAVE, valor: "40" }));
    expect(await screen.findByText(t.comum.salvo)).toBeInTheDocument();
  });

  it("erro ao salvar aparece no campo e em aviso, e o rascunho fica", async () => {
    gravar.mockRejectedValue(new Error("falhou"));
    abrir("geral", limite());
    fireEvent.change(screen.getByLabelText(rotulo), { target: { value: "40" } });
    fireEvent.click(screen.getByRole("button", { name: t.comum.salvar }));

    await waitFor(() => expect(screen.getAllByText(t.comum.erroSalvar)).toHaveLength(2));
    expect(screen.getByLabelText(rotulo)).toHaveValue(40);
  });

  it("com alteração pendente, trocar de aba pede confirmação", () => {
    abrir("geral", limite());
    fireEvent.change(screen.getByLabelText(rotulo), { target: { value: "40" } });
    fireEvent.click(screen.getByRole("button", { name: t.menu.finalizacao }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(trocarUrl).not.toHaveBeenCalled();
  });

  it("sem permissão fica tudo em leitura", () => {
    definirCapacidadesDeTeste({ negadas: ["automacao.editar_parametros"] });
    abrir("geral", limite());
    expect(screen.getByText(t.comum.somenteLeitura)).toBeInTheDocument();
    expect(screen.getByLabelText(rotulo)).toBeDisabled();
    expect(screen.queryByRole("button", { name: t.comum.salvar })).not.toBeInTheDocument();
  });
});

describe("expediente das mensagens sistemáticas", () => {
  it("grava as janelas e mantém o aviso de salvo quando o valor novo volta do CRM", async () => {
    abrir("sistema", [parametro("sistematicas.expediente", JSON.stringify([{ dia: 1, inicio: "08:00", fim: "18:00" }]))]);
    gravar.mockImplementation(async ({ chave, valor }: { chave: string; valor: string }) => {
      estado.parametros = [parametro(chave, valor)];
    });
    const segunda = screen.getByRole("group", { name: t.expediente.dias.d1 });
    fireEvent.change(within(segunda).getByLabelText(t.expediente.fim), { target: { value: "17:00" } });
    fireEvent.click(screen.getByRole("button", { name: t.comum.salvar }));

    expect(await screen.findByText(t.comum.salvo)).toBeInTheDocument();
    expect(valorGravado()).toEqual([{ dia: 1, inicio: "08:00", fim: "17:00" }]);
  });
});

describe("abas e links antigos", () => {
  it.each(["geral", "conhecimento", "distribuicao"] as const)("?aba=%s abre a aba equivalente", (aba) => {
    abrir(aba, []);
    expect(screen.getByRole("heading", { level: 1, name: t.paginas[aba].titulo })).toBeInTheDocument();
  });

  it("Avançado só mostra o que sobrou e o JSON ilegível, para administrador", () => {
    estado.papel = "ADMINISTRADOR";
    abrir("avancado", [
      parametro("ia.faq", "quebrado"),
      parametro("automacao.mensagens_sistema", "[]"),
      parametro("instancia.chave_propria", "x"),
    ]);
    expect(screen.getByText("ia.faq")).toBeInTheDocument();
    expect(screen.getByText("instancia.chave_propria")).toBeInTheDocument();
    expect(screen.queryByText("automacao.mensagens_sistema")).not.toBeInTheDocument();
  });

  it("quem não é administrador cai em Comportamento", () => {
    abrir("avancado", []);
    expect(screen.getByRole("heading", { level: 1, name: t.paginas.geral.titulo })).toBeInTheDocument();
  });
});
