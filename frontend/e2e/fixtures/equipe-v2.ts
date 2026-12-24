import type { Page } from "@playwright/test";

import type { UsuarioEquipe } from "../../src/lib/equipe/types";
import type { VisaoDeSetores } from "../../src/lib/gestao/setores";
import { prepararFrontendV2 } from "./frontend-v2";

// Dados sintéticos: nenhum nome, e-mail ou setor vem de uma instância de cliente.
export const GESTOR_ID = "a0000000-0000-4000-8000-000000000001";
const id = (n: number) => `e0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

export const equipeFixture: UsuarioEquipe[] = ([
  ["Pessoa de teste", "GESTOR", "ONLINE", true],
  ["Alice Campos", "SUBGESTOR", "ONLINE", true],
  ["Bruno Lima", "ATENDENTE", "ONLINE", true],
  ["Carla Nunes", "ATENDENTE", "AUSENTE", true],
  ["Diego Rocha", "ATENDENTE", "OFFLINE", true],
  ["Elisa Prado", "ATENDENTE", "ONLINE", true],
  ["Fábio Reis", "ATENDENTE", "OFFLINE", false],
] as const).map(([nome, papel, statusPresenca, ativo], indice) => ({
  id: indice === 0 ? GESTOR_ID : id(indice),
  nome,
  email: `pessoa${indice}@example.invalid`,
  papel, statusPresenca, ativo, fotoUrl: null,
  disponivelParaIa: papel === "ATENDENTE" && ativo,
}));

const visaoDeSetores: VisaoDeSetores = {
  setores: [
    { id: id(101), nome: "Vendas", recebeDaTriagem: true, ativo: true, quantidadeDeUsuarios: 5 },
    { id: id(102), nome: "Pós-venda", recebeDaTriagem: true, ativo: true, quantidadeDeUsuarios: 1 },
    { id: id(103), nome: "Cobrança", recebeDaTriagem: false, ativo: false, quantidadeDeUsuarios: 0 },
  ],
  atribuicoes: [1, 2, 3, 4, 5].map((n) => ({ usuarioId: id(n), setorId: id(101) }))
    .concat({ usuarioId: GESTOR_ID, setorId: id(102) }),
};

interface OpcoesEquipeV2 {
  visao?: VisaoDeSetores;
  /** A atribuição do setor responde 422, como quando ele foi desativado em outra aba. */
  atribuicaoFalha?: boolean;
}

export interface Gravacao {
  rota: string;
  corpo: unknown;
}

/** Gestão › Equipe aberta por um gestor, com setores ligados. Devolve o que a tela gravou. */
export async function prepararEquipeV2(page: Page, { visao = visaoDeSetores, atribuicaoFalha = false }: OpcoesEquipeV2 = {}) {
  await prepararFrontendV2(page, { features: ["gestao_layout_v2", "atendimentos_layout_v2", "setores"] });
  const gravacoes: Gravacao[] = [];
  const usuarios = [...equipeFixture];
  await page.route("**/api/auth/refresh", (rota) => rota.fulfill({
    json: {
      accessToken: ["fixture", Buffer.from(JSON.stringify({ sub: GESTOR_ID, papel: "GESTOR" })).toString("base64url"), "unsigned"].join("."),
      expiraEmSegundos: 3600,
    },
  }));
  const capacidades = ["atendimentos.ver", "clientes.acessar", "equipe.ver", "equipe.criar", "equipe.editar", "equipe.senha_provisoria", "equipe.desativar", "equipe.disponibilidade_ia"];
  const respostas: Record<string, unknown> = {
    "gestao/permissoes/minhas": {
      usuarioId: GESTOR_ID, papel: "GESTOR", revisao: 1, acessaGestao: true, editaPerfis: true, editaExcecoes: true,
      capacidades: Object.fromEntries(capacidades.map((chave) => [chave, { permitido: true, motivo: "PERMITIDO", alcance: "TODOS" }])),
    },
    "gestao/permissoes/catalogo": { modulos: [], capacidades: [] },
    "gestao/permissoes/perfis": [],
    "gestao/permissoes/usuarios": [],
    "equipe/avaliacoes": { mediaGeral: 0, total: 0, porAtendente: [] },
    "equipe/desempenho": { porAtendente: [] },
    "ferias/vigentes": [],
    setores: visao,
  };
  for (const [rota, json] of Object.entries(respostas)) {
    await page.route(`**/api/v1/${rota}`, (r) => r.fulfill({ json }));
  }
  await page.route("**/api/v1/usuarios", async (rota) => {
    if (rota.request().method() !== "POST") return rota.fulfill({ json: usuarios });
    const dados = rota.request().postDataJSON();
    gravacoes.push({ rota: "POST usuarios", corpo: dados });
    const criado: UsuarioEquipe = {
      id: id(900), nome: dados.nome, email: dados.email, papel: dados.papel, ativo: true, statusPresenca: "OFFLINE", disponivelParaIa: false,
    };
    usuarios.push(criado);
    return rota.fulfill({ status: 201, json: criado });
  });
  await page.route("**/api/v1/usuarios/*/setor", (rota) => {
    gravacoes.push({ rota: "PUT setor", corpo: rota.request().postDataJSON() });
    return atribuicaoFalha
      ? rota.fulfill({ status: 422, json: { detail: "setor inativo" } })
      : rota.fulfill({ json: { usuarioId: id(900), setorId: rota.request().postDataJSON().setorId } });
  });
  return { gravacoes };
}

export const SETOR_VENDAS_ID = id(101);
