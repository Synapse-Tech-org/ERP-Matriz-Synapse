import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { TextosAutomacaoV2Schema } from "./textos-automacao-v2";
import { TEXTOS_AUTOMACAO_V2_PADRAO } from "./textos-automacao-v2.padrao";

const catalogo = JSON.parse(readFileSync(resolve(process.cwd(), "../backend/crm-app/src/main/resources/textos.json"), "utf8"));

describe("textos da Automação V2", () => {
  it("o textos.json do backend é igual ao padrão do frontend", () => {
    expect(catalogo.automacao.v2).toEqual(TEXTOS_AUTOMACAO_V2_PADRAO);
  });

  it("instância sem o bloco, ou com bloco parcial, completa com o padrão", () => {
    expect(TextosAutomacaoV2Schema.parse(undefined)).toEqual(TEXTOS_AUTOMACAO_V2_PADRAO);
    const parcial = TextosAutomacaoV2Schema.parse({ menu: { conhecimento: "Perguntas" } });
    expect(parcial.menu.conhecimento).toBe("Perguntas");
    expect(parcial.menu.sistema).toBe(TEXTOS_AUTOMACAO_V2_PADRAO.menu.sistema);
  });
});
