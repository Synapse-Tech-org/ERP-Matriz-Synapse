import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { criarFonteDeDemonstracao } from "./demonstracao";
import { CHAVES_TELEFONIA, useHoje } from "./use-telefonia";

describe("chaves do cache", () => {
  it("o dia de hoje entra na chave do painel, das chamadas e dos ramais", () => {
    const ontem = new Date(2026, 11, 1, 23, 59);
    const hoje = new Date(2026, 11, 2, 0, 1);
    for (const chave of [CHAVES_TELEFONIA.painel, CHAVES_TELEFONIA.chamadas, CHAVES_TELEFONIA.ramais]) {
      expect(chave({ tipo: "hoje" }, ontem)).not.toEqual(chave({ tipo: "hoje" }, hoje));
      expect(chave({ tipo: "hoje" }, hoje)).toEqual(chave({ tipo: "hoje" }, new Date(2026, 11, 2, 18, 0)));
    }
  });
});

describe("useHoje", () => {
  afterEach(() => vi.useRealTimers());

  it("vira o dia à meia-noite com um único temporizador", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 2, 23, 59, 30));
    const { result } = renderHook(() => useHoje());
    expect(result.current.getDate()).toBe(2);

    act(() => vi.advanceTimersByTime(29_000));
    expect(result.current.getDate()).toBe(2);

    act(() => vi.advanceTimersByTime(2_000));
    expect(result.current.getDate()).toBe(3);
    expect(vi.getTimerCount()).toBe(1);
  });
});

describe("conexão", () => {
  it("a demonstração declara fixo e WhatsApp conectados pela porta", async () => {
    await expect(criarFonteDeDemonstracao().obterConexao()).resolves.toEqual({ fixo: "conectado", whatsapp: "conectado" });
  });
});
