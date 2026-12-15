import { expect, test } from "@playwright/test";
import { prepararAutomacaoV2 } from "./fixtures/automacao-v2";

// E250: o limite diário do resumo nos dois layouts da Automação, com dados sintéticos.
const pasta = "../docs/automacao/capturas/e250";
const layouts = [
  { nome: "v1", features: [], cartao: "Recursos de IA" },
  { nome: "v2", features: ["gestao_layout_v2"], cartao: "Parâmetros avançados" },
];

for (const { nome, features, cartao } of layouts) {
  test(`limite diário do resumo no layout ${nome}`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1400 });
    const { escritas } = await prepararAutomacaoV2(page, { features });
    await page.goto("/automacao");
    await page.addStyleTag({ content: "nextjs-portal{display:none}" });

    const secao = page.locator("section").filter({ has: page.getByRole("heading", { name: cartao }) }).last();
    // No V2 o cartão começa recolhido e quem salva é a barra da aba, fora dele.
    if (nome === "v2") await secao.getByRole("button", { name: cartao }).click();
    const campo = secao.getByRole("spinbutton", { name: "Limite diário do resumo" });
    await expect(campo).toHaveValue("0");
    await secao.screenshot({ path: `${pasta}/${nome}-recursos-de-ia.png`, animations: "disabled" });

    await campo.fill("100001");
    await expect(secao.getByText("Use um valor entre 0 e 100000.")).toBeVisible();
    await secao.screenshot({ path: `${pasta}/${nome}-fora-da-faixa.png`, animations: "disabled" });

    await campo.fill("300");
    await (nome === "v2" ? page : secao).getByRole("button", { name: "Salvar", exact: true }).click();
    await expect.poll(() => escritas).toEqual([{ chave: "resumo.limite_diario", valor: "300" }]);
    await expect(campo).toHaveValue("300");
  });
}
