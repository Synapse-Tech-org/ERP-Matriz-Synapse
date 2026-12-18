import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// O CI não roda Playwright: esta guarda impede a coluna central de voltar pelo CSS do layout V2.
const css = readFileSync(resolve("src/components/atendimentos/atendimentos-v2.module.css"), "utf8")
  .replace(/\/\*[\s\S]*?\*\//g, "");

function declaracoesDe(slot: string): string {
  return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter(([, seletor]) => seletor.includes(`[data-slot="${slot}"]`))
    .map(([, , corpo]) => corpo)
    .join("\n");
}

describe("layout V2: conversa sem coluna central (E256)", () => {
  it.each(["mensagens-virtualizadas", "composer", "historico-mensagens"])(
    "%s não limita a largura nem centraliza",
    (slot) => {
      expect(declaracoesDe(slot)).not.toMatch(/max-width|margin-inline:\s*auto|margin:\s*0 auto/);
    },
  );

  it("o histórico conserva o respiro lateral", () => {
    expect(declaracoesDe("historico-mensagens")).toContain("padding: 24px 28px 0");
  });
});
