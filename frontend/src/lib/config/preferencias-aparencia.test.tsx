import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { useAuthStore } from "@/lib/auth/auth-store";
import { ProvedorDeCorDestaquePadrao } from "./cor-destaque-padrao";
import type { CorDeDestaque } from "./cores-de-destaque";
import { usePreferenciasAparencia } from "./preferencias-aparencia";

const chave = (usuario: string, nome: string) => `synapse:aparencia:${usuario}:${nome}`;

function usar(corDaEmpresa?: CorDeDestaque) {
  const wrapper = ({ children }: { children: ReactNode }) =>
    <ProvedorDeCorDestaquePadrao cor={corDaEmpresa}>{children}</ProvedorDeCorDestaquePadrao>;
  return renderHook(() => usePreferenciasAparencia(), { wrapper });
}

describe("cor escolhida por usuário (E256)", () => {
  beforeEach(() => {
    localStorage.clear();
    useAuthStore.setState({ usuarioId: "ana" });
  });
  afterEach(() => useAuthStore.setState({ usuarioId: null }));

  it.each<[CorDeDestaque | undefined, string]>([
    [undefined, "azul"],
    ["azul", "azul"],
    ["vermelho", "vermelho"],
  ])("usuário novo começa no padrão da empresa (corDestaquePadrao %s)", (cor, destaque) => {
    const { result } = usar(cor);

    expect(result.current.cor.valor).toBe("empresa");
    expect(result.current.paleta).toBe("empresa");
    expect(result.current.destaque).toBe(destaque);
    expect(localStorage.length).toBe(0);
  });

  it("uma cor escolhida usa a paleta do Synapse, mesmo quando é igual à da empresa", () => {
    const { result } = usar("vermelho");

    act(() => result.current.cor.definir("vermelho"));

    expect(result.current.cor.valor).toBe("vermelho");
    expect(result.current.paleta).toBe("synapse");
    expect(result.current.destaque).toBe("vermelho");
  });

  it("azul gravado antes vira padrão da empresa, sem apagar nada e sem gravar nada", () => {
    localStorage.setItem(chave("ana", "cor"), "azul");
    const primeira = usar("vermelho");

    expect(primeira.result.current.cor.valor).toBe("empresa");
    expect(primeira.result.current.destaque).toBe("vermelho");
    primeira.unmount();
    expect(usar("vermelho").result.current.cor.valor).toBe("empresa");
    expect(localStorage.length).toBe(1);
  });

  it("depois da migração, quem escolhe Azul de propósito continua em Azul", () => {
    localStorage.setItem(chave("ana", "cor"), "azul");
    const primeira = usar("vermelho");

    act(() => primeira.result.current.cor.definir("azul"));
    primeira.unmount();
    const { result } = usar("vermelho");

    expect(result.current.cor.valor).toBe("azul");
    expect(result.current.paleta).toBe("synapse");
  });

  it("voltar ao padrão da empresa vence a cor antiga gravada", () => {
    localStorage.setItem(chave("ana", "cor"), "verde");
    const { result } = usar();

    act(() => result.current.cor.definir("empresa"));

    expect(result.current.cor.valor).toBe("empresa");
  });

  it.each(["indigo", "petroleo", "verde", "ambar", "vermelho"])("%s gravado antes continua como está", (cor) => {
    localStorage.setItem(chave("ana", "cor"), cor);

    expect(usar().result.current.cor.valor).toBe(cor);
  });

  it("dois usuários no mesmo navegador não compartilham a escolha", () => {
    const { result } = usar();
    act(() => result.current.cor.definir("verde"));

    act(() => useAuthStore.setState({ usuarioId: "bia" }));
    expect(result.current.cor.valor).toBe("empresa");
    act(() => result.current.cor.definir("ambar"));

    act(() => useAuthStore.setState({ usuarioId: "ana" }));
    expect(result.current.cor.valor).toBe("verde");
  });

  it("acompanha a troca feita em outra aba (evento storage)", () => {
    const { result } = usar();

    act(() => {
      localStorage.setItem(chave("ana", "destaque"), "petroleo");
      window.dispatchEvent(new StorageEvent("storage", { key: chave("ana", "destaque"), newValue: "petroleo" }));
    });

    expect(result.current.cor.valor).toBe("petroleo");
    expect(result.current.paleta).toBe("synapse");
  });
});
