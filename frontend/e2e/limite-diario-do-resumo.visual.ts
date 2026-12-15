import { expect, test } from "@playwright/test";
import { prepararAutomacaoV2 } from "./fixtures/automacao-v2";

// O limite diário do resumo nos dois layouts da Automação, com dados sintéticos (E250; lugar no V2, E252).
const layouts = [
  { nome: "v1", features: [], cartao: "Recursos de IA", pasta: "../docs/automacao/capturas/e250" },
  { nome: "v2", features: ["gestao_layout_v2"], cartao: "Regras de comportamento", pasta: "../docs/automacao/capturas/e252" },
];

for (const { nome, features, cartao, pasta } of layouts) {
  test(`limite diário do resumo no layout ${nome}`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1400 });
    const { escritas } = await prepararAutomacaoV2(page, { features });
    await page.goto("/automacao");
    await page.addStyleTag({ content: "nextjs-portal{display:none}" });

    const secao = page.locator("section").filter({ has: page.getByRole("heading", { name: cartao }) }).last();
    const campo = secao.getByRole("spinbutton", { name: "Limite diário do resumo" });
    await expect(campo).toHaveValue("0");
    await secao.screenshot({ path: `${pasta}/${nome}-recursos-de-ia.png`, animations: "disabled" });

    await campo.fill("100001");
    await expect(secao.getByText("Use um valor entre 0 e 100000.")).toBeVisible();
    await secao.screenshot({ path: `${pasta}/${nome}-fora-da-faixa.png`, animations: "disabled" });

    await campo.fill("300");
    // No V2 quem salva é a barra da aba, fora do cartão.
    await (nome === "v2" ? page : secao).getByRole("button", { name: "Salvar", exact: true }).click();
    await expect.poll(() => escritas).toEqual([{ chave: "resumo.limite_diario", valor: "300" }]);
    await expect(campo).toHaveValue("300");
  });
}

for (const tema of ["claro", "escuro"] as const) {
  test(`aba Personalidade com o limite no cartão Regras, ${tema}`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1440 });
    await page.addInitScript((valor) => window.localStorage.setItem("synapse:aparencia:a0000000-0000-4000-8000-000000000001:tema", valor), tema);
    await prepararAutomacaoV2(page, { features: ["gestao_layout_v2"] });
    await page.goto("/automacao?aba=personalidade");
    await page.addStyleTag({ content: "nextjs-portal{display:none}" });
    await expect(page.getByRole("spinbutton", { name: "Limite diário do resumo" })).toBeVisible();
    await page.screenshot({ path: `../docs/automacao/capturas/e252/depois-${tema}.png`, animations: "disabled" });
  });
}
