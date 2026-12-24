import type { Page } from "@playwright/test";

import { cartoesFixture, prepararFrontendV2, temaFixture } from "./frontend-v2";

// Dados sintéticos: nenhum cliente real.
const lead = {
  id: cartoesFixture[0].leadId, nome: "Contato de verificação 1", fotoUrl: null, telefone: "5511900000000",
  email: "contato@example.com", cpf: "52998224725", empresa: null, codigo: null, localizacao: null,
  canalOrigemId: null, status: "EM_ATENDIMENTO", etapaAtendimentoId: null,
  atendenteResponsavelId: cartoesFixture[0].atendenteId, notas: null, resumoIa: null, resumoIaAtualizadoEm: null,
  numAtendimentos: 1, numMensagens: 1, criadoEm: new Date().toISOString(),
  dadosCustomizados: { data_nascimento: "1994-03-10", convenio: "Plano exemplo", aceita_contato: true, plano: "Ouro" },
};

const campo = (chave: string, rotulo: string, tipo: string, extra: Record<string, unknown> = {}) => ({
  chave, rotulo, tipo, opcoes: [], obrigatorio: false, filtravel: false, ordem: 1, ...extra,
});

export const camposDaFicha = [
  campo("data_nascimento", "Data de nascimento", "DATA"),
  campo("convenio", "Convênio", "TEXTO", { obrigatorio: true, filtravel: true }),
  campo("peso", "Peso (kg)", "NUMERO"),
  campo("ultima_consulta", "Última consulta", "DATA"),
  campo("aceita_contato", "Aceita contato", "BOOLEANO"),
  campo("plano", "Plano", "LISTA", { opcoes: ["Ouro", "Prata"] }),
];

export const temaEscuro = {
  ...temaFixture, fundoApp: "#121212", fundoSuperficie: "#202020", fundoSutil: "#292929",
  textoForte: "#FAFAFA", textoPadrao: "#FAFAFA", textoSuave: "#B5B5B5",
  borda: "#4A4A4A", corPrimariaSuave: "#25364A",
  corPrimaria: "#60A5FA", corPrimariaHover: "#93C5FD", corPrimariaTexto: "#0F172A",
};

/** O layout V2 tem paleta clara fixa; o tema da instância aparece no layout clássico. */
export async function prepararFicha(page: Page, tema: Record<string, unknown> = temaFixture, layoutV2 = true) {
  const fixture = await prepararFrontendV2(page, { features: layoutV2 ? ["atendimentos_layout_v2"] : [], tema });
  await page.route("**/api/v1/campos-customizados", (rota) => rota.fulfill({ json: camposDaFicha }));
  await page.route(`**/api/v1/leads/${lead.id}`, (rota) => rota.fulfill({ json: lead }));
  return fixture;
}

export async function abrirFicha(page: Page) {
  await page.goto("/atendimentos");
  await page.getByRole("button").filter({ hasText: cartoesFixture[0].leadNome }).first().click();
  const coluna = page.locator('[data-slot="coluna-detalhes"]');
  await coluna.getByText("contato@example.com").first().waitFor({ timeout: 30_000 }).catch(() => {});
  await page.waitForLoadState("networkidle");
  return coluna;
}
