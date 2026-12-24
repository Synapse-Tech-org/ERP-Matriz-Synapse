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
  useRegrasFollowUp: () => ({ data: undefined }),
}));

const textos = TextosSchema.parse(JSON.parse(readFileSync(resolve(process.cwd(), "../backend/crm-app/src/main/resources/textos.json"), "utf8")));
const t = textos.automacao.v2;

const parametro = (chave: string, valor: string, tipo = "TEXT", extra: Record<string, unknown> = {}) =>
  ({ chave, valor, tipo, unidade: null, valorMin: null, valorMax: null, descricao: `Descrição de ${chave}`, atualizadoEm: "2026-01-01T00:00:00Z", ...extra });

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

describe("aba Produtos (E258)", () => {
  it("sem a flag automacao_produtos, o endereço da aba cai na aba padrão e o menu não a mostra", () => {
    abrir("produtos", []);
    expect(screen.queryByRole("button", { name: t.menu.produtos })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: t.produtos.tabela })).not.toBeInTheDocument();
  });
});

describe("Mensagens do sistema", () => {
  const mensagens = () => [parametro("automacao.mensagens_sistema", JSON.stringify(MENSAGENS))];
  const abrirMensagem = (chave: keyof typeof t.mensagens.eventos) => {
    const { nome } = t.mensagens.eventos[chave];
    fireEvent.click(within(screen.getByRole("navigation", { name: t.mensagens.lista })).getByRole("button", { name: new RegExp(nome) }));
    return screen.getByRole("region", { name: nome });
  };

  it("lista o catálogo por etapa, com a situação, e preserva as outras mensagens ao salvar", async () => {
    abrir("sistema", mensagens());
    const lista = within(screen.getByRole("navigation", { name: t.mensagens.lista }));
    expect(lista.getAllByRole("button")).toHaveLength(Object.keys(t.mensagens.eventos).length);
    for (const etapa of Object.values(t.mensagens.etapas)) expect(lista.getByRole("group", { name: etapa })).toBeInTheDocument();
    expect(lista.getByRole("button", { name: /Sem atendentes disponíveis.*Ligada/ })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: t.mensagens.outrasTitulo })).toHaveTextContent("Olá!");

    const editor = abrirMensagem("SEM_ATENDENTES_DISPONIVEIS");
    fireEvent.change(within(editor).getByLabelText(t.mensagens.texto), { target: { value: "{nome},\njá voltamos!" } });
    fireEvent.click(screen.getByRole("button", { name: t.comum.salvar }));

    await waitFor(() => expect(gravar).toHaveBeenCalled());
    expect(valorGravado()).toEqual([MENSAGENS[0], { ...MENSAGENS[1], texto: "{nome},\njá voltamos!" }]);
  });

  it("o rascunho de uma mensagem sobrevive à troca para outra e tudo é salvo junto", async () => {
    abrir("sistema", mensagens());
    const primeira = abrirMensagem("SEM_ATENDENTES_DISPONIVEIS");
    fireEvent.change(within(primeira).getByLabelText(t.mensagens.texto), { target: { value: "Um" } });
    const segunda = abrirMensagem("PEDIDO_DE_AVALIACAO");
    fireEvent.change(within(segunda).getByLabelText(t.mensagens.texto), { target: { value: "Dois" } });
    expect(screen.getAllByText(t.mensagens.naoSalva)).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: t.comum.salvar }));
    await waitFor(() => expect(gravar).toHaveBeenCalledTimes(1));
    expect(valorGravado().map((item: { texto: string }) => item.texto)).toEqual(["Olá!", "Um", "Dois"]);
  });

  it("insere a variável e avisa quando o evento não a fornece", () => {
    abrir("sistema", mensagens());
    const editor = abrirMensagem("FORA_DO_EXPEDIENTE");
    const campo = within(editor).getByLabelText(t.mensagens.texto) as HTMLTextAreaElement;
    fireEvent.click(within(editor).getByRole("button", { name: t.mensagens.inserir.replace("{variavel}", t.mensagens.variaveis.horario) }));
    expect(campo.value).toBe("{{horario}}");
    fireEvent.change(campo, { target: { value: "Fale com {atendente}" } });
    expect(within(editor).getByRole("alert")).toHaveTextContent("atendente");
  });

  it("não liga nem salva mensagem vazia", () => {
    abrir("sistema", mensagens());
    const nova = abrirMensagem("PEDIDO_DE_AVALIACAO");
    fireEvent.click(within(nova).getByRole("switch"));
    expect(within(nova).getByRole("alert")).toHaveTextContent(t.mensagens.erroAtivaVazia);

    const ligada = abrirMensagem("SEM_ATENDENTES_DISPONIVEIS");
    fireEvent.change(within(ligada).getByLabelText(t.mensagens.texto), { target: { value: "   " } });
    expect(screen.getByRole("button", { name: t.comum.salvar })).toBeDisabled();
    expect(gravar).not.toHaveBeenCalled();
  });

  it.each(["TRANSFERENCIA_AGUARDANDO_ATENDENTE", "ATENDENTE_ESCOLHIDO_INDISPONIVEL"] as const)(
    "%s sem texto ligado informa o texto padrão que a automação envia", (chave) => {
      abrir("sistema", mensagens());
      const editor = abrirMensagem(chave);
      expect(editor).toHaveTextContent(t.mensagens.textosPadrao[chave]);
      expect(editor).not.toHaveTextContent(t.mensagens.naoConfigurada);
    });

  it("a prévia mostra o padrão quando a mensagem está desligada e os botões da escolha", () => {
    abrir("sistema", mensagens());
    abrirMensagem("ATENDENTE_ESCOLHIDO_INDISPONIVEL");
    const previa = screen.getByRole("complementary", { name: t.mensagens.comoRecebe });
    expect(previa).toHaveTextContent("Carlos não está disponível agora");
    expect(previa).toHaveTextContent(t.distribuicao.botaoEsse);
  });

  it("chave duplicada gravada hoje bloqueia o editor", () => {
    abrir("sistema", [parametro("automacao.mensagens_sistema", JSON.stringify([MENSAGENS[0], MENSAGENS[0]]))]);
    expect(screen.getByText(t.comum.conteudoInvalidoTitulo)).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: t.mensagens.lista })).not.toBeInTheDocument();
  });
});

describe("controles por tipo e salvamento", () => {
  const CHAVE = "automacao_proativa.cooldown_horas";
  const limite = () => [parametro(CHAVE, "20", "INT", { valorMin: 5, valorMax: 100 })];
  const rotulo = t.chaves[CHAVE].rotulo;

  it("número: o botão só acende com mudança válida e grava o texto digitado", async () => {
    abrir("envio", limite());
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
    abrir("envio", limite());
    fireEvent.change(screen.getByLabelText(rotulo), { target: { value: "40" } });
    fireEvent.click(screen.getByRole("button", { name: t.comum.salvar }));

    await waitFor(() => expect(screen.getAllByText(t.comum.erroSalvar)).toHaveLength(2));
    expect(screen.getByLabelText(rotulo)).toHaveValue(40);
  });

  it("com alteração pendente, trocar de aba pede confirmação", () => {
    abrir("envio", limite());
    fireEvent.change(screen.getByLabelText(rotulo), { target: { value: "40" } });
    fireEvent.click(screen.getByRole("button", { name: t.menu.geral }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(trocarUrl).not.toHaveBeenCalled();
  });

  it("sem permissão fica tudo em leitura", () => {
    definirCapacidadesDeTeste({ negadas: ["automacao.editar_parametros"] });
    abrir("envio", limite());
    expect(screen.getByText(t.comum.somenteLeitura)).toBeInTheDocument();
    expect(screen.getByLabelText(rotulo)).toBeDisabled();
    expect(screen.queryByRole("button", { name: t.comum.salvar })).not.toBeInTheDocument();
  });
});

describe("expediente das mensagens sistemáticas", () => {
  it("grava as janelas e mantém o aviso de salvo quando o valor novo volta do CRM", async () => {
    abrir("envio", [parametro("sistematicas.expediente", JSON.stringify([{ dia: 1, inicio: "08:00", fim: "18:00" }]))]);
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
  it.each(["personalidade", "geral", "conhecimento", "distribuicao", "sistema", "envio"] as const)("?aba=%s abre a aba equivalente", (aba) => {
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

  it("a chave aposentada das férias não aparece nem em Avançado", () => {
    estado.papel = "ADMINISTRADOR";
    abrir("avancado", [parametro("ia.distribuicao.ferias_substituicao", "true", "BOOLEAN")]);
    expect(screen.queryByText("ia.distribuicao.ferias_substituicao")).not.toBeInTheDocument();
  });

  it.each(["finalizacao", "qualquer-coisa", "avancado"])("?aba=%s, sem acesso ou sem aba, cai na padrão", (aba) => {
    abrir(aba, []);
    expect(screen.getByRole("heading", { level: 1, name: t.paginas.personalidade.titulo })).toBeInTheDocument();
  });
});
