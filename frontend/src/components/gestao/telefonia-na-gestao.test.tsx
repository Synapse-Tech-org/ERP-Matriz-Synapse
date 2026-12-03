import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { TextosSchema } from "@/lib/config/schema";
import { TextosProvider } from "@/lib/config/textos-provider";
import type { Catalogo, MinhasPermissoes, Perfil } from "@/lib/gestao/types";

/*
 * PR 4 do E236 (§7): seção "Ligações e gravação" em Configurações gerais e o módulo Telefonia em
 * Perfis, os dois atrás da flag `telefonia`. Textos reais (textos.json) para pegar chave faltando.
 */

const textos = TextosSchema.parse(JSON.parse(readFileSync(resolve(
  dirname(fileURLToPath(import.meta.url)), "../../../../backend/crm-app/src/main/resources/textos.json",
), "utf8")));
const t = textos.telefonia.gestao;

const estado = vi.hoisted(() => ({
  flags: [] as string[],
  catalogo: undefined as unknown,
  perfis: [] as unknown[],
  minhas: undefined as unknown,
}));

vi.mock("@/lib/config/use-funcionalidades", () => ({
  useFuncionalidadesHabilitadas: () => ({ isPending: false, isError: false, data: estado.flags, refetch: () => undefined }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/automacao/use-automacao", () => ({
  useConfiguracaoAutomacao: () => ({ data: [], isLoading: false, isError: false, refetch: vi.fn() }),
  useAtualizarParametroAutomacao: () => ({ mutate: vi.fn(), isPending: false, isError: false }),
}));
const mutacaoParada = { mutate: vi.fn(), reset: vi.fn(), isPending: false, error: null };
vi.mock("@/lib/gestao/use-gestao", () => ({
  CHAVE_GESTAO: ["gestao"],
  useMinhasPermissoes: () => ({ isLoading: false, isError: false, data: estado.minhas, refetch: vi.fn() }),
  useCatalogo: () => ({ isLoading: false, isError: false, data: estado.catalogo, refetch: vi.fn() }),
  usePerfis: () => ({ isLoading: false, isError: false, data: estado.perfis, refetch: vi.fn() }),
  usePermissoesDaEquipe: () => ({ isLoading: false, isError: false, data: [], refetch: vi.fn() }),
  usePermissoesDeUsuario: () => ({ isLoading: false, isError: false, data: undefined, refetch: vi.fn() }),
  useSalvarPerfil: () => mutacaoParada,
  useSalvarExcecoes: () => mutacaoParada,
  useRestaurarPadrao: () => mutacaoParada,
}));

import { AbaConfiguracoesGerais } from "./aba-configuracoes-gerais";
import { AbaPermissoes } from "./aba-permissoes";
import { SecaoLigacoesEGravacao } from "./secao-ligacoes-gravacao";

function montar(filhos: ReactNode) {
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={cliente}>
      <TextosProvider textos={textos}>{filhos}</TextosProvider>
    </QueryClientProvider>,
  );
}

const previa = () => document.querySelector<HTMLElement>('[data-slot="previa-gravacao"]');

describe("Configurações gerais › Ligações e gravação", () => {
  beforeEach(() => {
    estado.flags = ["telefonia"];
  });

  it("sem a flag (a página não passa `telefonia`), a seção não aparece", () => {
    estado.flags = [];
    montar(<AbaConfiguracoesGerais textos={textos.gestao} editavel />);
    expect(screen.queryByRole("heading", { name: t.titulo })).not.toBeInTheDocument();
    expect(document.querySelector('[data-slot="ligacoes-e-gravacao"]')).toBeNull();
  });

  it("com a flag, a aba mostra a seção", async () => {
    montar(<AbaConfiguracoesGerais textos={textos.gestao} editavel telefonia={{ onAbrirPerfis: vi.fn() }} />);
    expect(screen.getByRole("heading", { name: t.titulo })).toBeInTheDocument();
    await waitFor(() => expect(previa()).not.toBeNull());
  });

  it("os quatro modos alimentam a prévia da janela", async () => {
    montar(<SecaoLigacoesEGravacao editavel onAbrirPerfis={vi.fn()} />);
    await waitFor(() => expect(previa()?.dataset.modo).toBe("livre"));
    expect(within(previa()!).getByText(t.modos.livre)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("switch", { name: t.podeDesligar }));
    await waitFor(() => expect(previa()?.dataset.modo).toBe("obrigatoria"));
    expect(within(previa()!).getByRole("img", { name: t.travado })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("switch", { name: t.gravarPorPadrao }));
    await waitFor(() => expect(previa()?.dataset.modo).toBe("manual"));
    expect(screen.queryByRole("switch", { name: t.podeDesligar })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("switch", { name: t.podeGravar }));
    await waitFor(() => expect(previa()?.dataset.modo).toBe("desligada"));
    expect(screen.queryByRole("group", { name: t.canais })).not.toBeInTheDocument();
  });

  it("na demonstração diz 'Não salvo · demonstração' e nunca 'Salvo', nem depois de alterar", async () => {
    montar(<SecaoLigacoesEGravacao editavel onAbrirPerfis={vi.fn()} />);
    expect(await screen.findByText(t.naoSalvo)).toBeInTheDocument();
    await waitFor(() => expect(previa()?.dataset.modo).toBe("livre"));
    fireEvent.click(screen.getByRole("switch", { name: t.gravarPorPadrao }));
    await waitFor(() => expect(previa()?.dataset.modo).toBe("manual"));
    expect(screen.getByText(t.naoSalvo)).toBeInTheDocument();
    expect(screen.queryByText(t.salvo)).not.toBeInTheDocument();
  });

  it("itens ⏸ aparecem desabilitados e sem função", async () => {
    montar(<SecaoLigacoesEGravacao editavel onAbrirPerfis={vi.fn()} />);
    await waitFor(() => expect(previa()).not.toBeNull());
    const itens = document.querySelectorAll<HTMLElement>('[data-slot="configuracao-em-pausa"]');
    expect(itens).toHaveLength(3);
    expect(screen.getAllByRole("img", { name: t.emPausa })).toHaveLength(3);
    expect(screen.getByRole("switch", { name: t.aviso })).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("switch", { name: t.transcricao })).toHaveAttribute("aria-disabled", "true");
    for (const botao of within(screen.getByRole("group", { name: t.guarda })).getAllByRole("button")) {
      expect(botao).toBeDisabled();
      expect(botao).toHaveAttribute("aria-pressed", "false");
    }
  });

  it("os chips de canal alternam um canal sem mexer no outro", async () => {
    montar(<SecaoLigacoesEGravacao editavel onAbrirPerfis={vi.fn()} />);
    const fixo = await screen.findByRole("button", { name: t.canalFixo });
    expect(fixo).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(fixo);
    await waitFor(() => expect(screen.getByRole("button", { name: t.canalFixo })).toHaveAttribute("aria-pressed", "false"));
    expect(screen.getByRole("button", { name: t.canalWhatsapp })).toHaveAttribute("aria-pressed", "true");
  });

  it("'Abrir perfis' leva a Perfis", async () => {
    const onAbrirPerfis = vi.fn();
    montar(<SecaoLigacoesEGravacao editavel onAbrirPerfis={onAbrirPerfis} />);
    fireEvent.click(await screen.findByRole("button", { name: t.abrirPerfis }));
    expect(onAbrirPerfis).toHaveBeenCalledTimes(1);
  });

  it("sem permissão de editar, os toggles ficam travados", async () => {
    montar(<SecaoLigacoesEGravacao editavel={false} onAbrirPerfis={vi.fn()} />);
    await waitFor(() => expect(previa()).not.toBeNull());
    expect(screen.getByRole("switch", { name: t.gravarPorPadrao })).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("button", { name: t.canalFixo })).toBeDisabled();
  });
});

describe("Perfis › módulo Telefonia", () => {
  const TODOS = { ATENDENTE: "EDITAR", OPERADOR: "EDITAR", SUBGESTOR: "EDITAR", GESTOR: "GERENCIAR", ADMINISTRADOR: "GERENCIAR" } as const;
  const catalogo: Catalogo = {
    modulos: ["tags", "telefonia"].map((id) => ({ id, nivelMinimoPermitido: "VER", flag: null, nivelMaximoPorPapel: TODOS, nivelPadraoPorPapel: TODOS })),
    capacidades: [],
  };
  const perfil: Perfil = {
    papel: "ATENDENTE", fixo: false, revisao: 1, usuarios: 3, permitidas: 0, total: 0, editavel: true, capacidades: [],
    modulos: catalogo.modulos.map((m) => ({ id: m.id, doPerfil: "EDITAR", excecao: null, efetivo: "EDITAR", minimo: "VER", maximo: "EDITAR" })),
  };
  const minhas: MinhasPermissoes = {
    usuarioId: "eu", papel: "GESTOR", revisao: 1, acessaGestao: true, editaPerfis: true, editaExcecoes: true, capacidades: {},
  };
  const rotulo = textos.gestao.modulos.telefonia.rotulo;

  beforeEach(() => {
    estado.catalogo = catalogo;
    estado.perfis = [perfil];
    estado.minhas = minhas;
  });

  it("o texto do módulo vem do catálogo de textos", () => {
    expect(rotulo).toBe("Telefonia");
  });

  it("sem a flag, o módulo some mesmo que o catálogo o publique", () => {
    montar(<AbaPermissoes layoutV2 textos={textos.gestao} minhas={minhas} papelInicial="ATENDENTE" moduloInicial="telefonia" onSujoChange={vi.fn()} />);
    expect(screen.getByRole("button", { name: textos.gestao.modulos.tags.rotulo })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: rotulo })).not.toBeInTheDocument();
  });

  it("com a flag, o link de Configurações gerais abre o perfil com o módulo Telefonia expandido", () => {
    montar(<AbaPermissoes layoutV2 textos={textos.gestao} minhas={minhas} papelInicial="ATENDENTE" moduloInicial="telefonia" telefoniaLigada onSujoChange={vi.fn()} />);
    expect(screen.getByRole("button", { name: rotulo })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("button", { name: textos.gestao.modulos.tags.rotulo })).toHaveAttribute("aria-expanded", "false");
  });
});
