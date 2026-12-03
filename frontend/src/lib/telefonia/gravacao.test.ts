import { describe, expect, it } from "vitest";

import { CONFIGURACAO_DE_GRAVACAO_PADRAO, modoDaConfiguracao, modoNoCanal } from "./gravacao";
import type { ConfiguracaoDeGravacao } from "./tipos";

const base: ConfiguracaoDeGravacao = {
  gravarPorPadrao: true,
  atendentePodeDesligar: true,
  atendentePodeGravar: true,
  canais: { fixo: true, whatsapp: true },
};

describe("modo de gravação calculado na Gestão (GestaoV2.dc.html:739)", () => {
  it.each([
    [true, true, false, "livre"],
    [true, false, true, "obrigatoria"],
    [false, false, true, "manual"],
    [false, true, false, "desligada"],
  ] as const)("gravar=%s, pode desligar=%s, pode gravar=%s → %s", (gravarPorPadrao, atendentePodeDesligar, atendentePodeGravar, modo) => {
    expect(modoDaConfiguracao({ ...base, gravarPorPadrao, atendentePodeDesligar, atendentePodeGravar })).toBe(modo);
  });

  it("cada filho só conta debaixo do pai certo", () => {
    // Com gravação por padrão, "pode gravar manualmente" não muda nada; sem ela, "pode desligar" também não.
    expect(modoDaConfiguracao({ ...base, gravarPorPadrao: true, atendentePodeDesligar: false, atendentePodeGravar: false })).toBe("obrigatoria");
    expect(modoDaConfiguracao({ ...base, gravarPorPadrao: false, atendentePodeDesligar: true, atendentePodeGravar: true })).toBe("manual");
  });

  it("o padrão mantém o comportamento da janela de antes do PR 4 (livre)", () => {
    expect(modoDaConfiguracao(CONFIGURACAO_DE_GRAVACAO_PADRAO)).toBe("livre");
  });

  it("canal fora da lista de canais gravados não grava", () => {
    const soWhatsapp = { ...base, canais: { fixo: false, whatsapp: true } };
    expect(modoNoCanal(soWhatsapp, "fixo")).toBe("desligada");
    expect(modoNoCanal(soWhatsapp, "whatsapp")).toBe("livre");
    expect(modoNoCanal({ ...soWhatsapp, gravarPorPadrao: false, atendentePodeGravar: true }, "whatsapp")).toBe("manual");
  });
});
