import { beforeEach, describe, expect, it, vi } from "vitest";

import { ErroDeApi } from "@/lib/api/errors";

import {
  buscarCredencialDoSoftphone,
  CredencialInvalida,
  ROTA_DO_SOFTPHONE,
  SoftphoneIndisponivel,
  validarCredencial,
} from "./credencial";

const api = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api/http-client", () => ({ apiFetch: api }));

/** Contrato falso de `GET /api/v1/telefonia/softphone`: nenhum valor é de uma central real. */
const SENHA_FALSA = "senha-sip-falsa-do-teste-credencial";
const RESPOSTA = {
  ramal: "201",
  usuarioSip: "201",
  senhaSip: SENHA_FALSA,
  dominioSip: "pbx.exemplo.test",
  wssUrl: "wss://pbx.exemplo.test:7443",
  iceServers: [{ urls: ["stun:stun.exemplo.test:3478"], username: null, credential: null }],
  metodoDtmf: "RFC2833",
  prefixoDeSaida: "0",
  modoDeGravacao: "desligada",
};

beforeEach(() => {
  api.mockReset();
});

describe("validarCredencial", () => {
  it("aceita o contrato e devolve uma cópia", () => {
    const credencial = validarCredencial(RESPOSTA);
    expect(credencial).toEqual(RESPOSTA);
    expect(credencial.iceServers).not.toBe(RESPOSTA.iceServers);
  });

  it.each([
    ["wss ausente", { wssUrl: "" }],
    ["ws sem TLS", { wssUrl: "ws://pbx.exemplo.test:5066" }],
    ["senha vazia", { senhaSip: "" }],
    ["domínio vazio", { dominioSip: " " }],
    ["DTMF desconhecido", { metodoDtmf: "SIP" }],
    ["prefixo com letra", { prefixoDeSaida: "0a" }],
    ["prefixo longo", { prefixoDeSaida: "0123456" }],
    ["ICE sem urls", { iceServers: [{ username: null }] }],
  ])("recusa %s", (_caso, mudanca) => {
    expect(() => validarCredencial({ ...RESPOSTA, ...mudanca })).toThrow(CredencialInvalida);
  });

  it("a mensagem do erro nunca leva o que chegou", () => {
    let erro: unknown;
    try {
      validarCredencial({ ...RESPOSTA, wssUrl: "ws://inseguro" });
    } catch (e) {
      erro = e;
    }
    expect(erro).toBeInstanceOf(CredencialInvalida);
    expect(String(erro)).not.toContain(SENHA_FALSA);
    expect((erro as Error).stack ?? "").not.toContain(SENHA_FALSA);
  });
});

describe("buscarCredencialDoSoftphone", () => {
  it("pede a rota do softphone sem cache", async () => {
    api.mockResolvedValue(RESPOSTA);
    await expect(buscarCredencialDoSoftphone()).resolves.toEqual(RESPOSTA);
    expect(api).toHaveBeenCalledWith(ROTA_DO_SOFTPHONE, { cache: "no-store" });
  });

  it("404 SEM_RAMAL vira indisponível sem_ramal", async () => {
    api.mockRejectedValue(new ErroDeApi(404, { status: 404, motivo: "SEM_RAMAL" }, "x"));
    await expect(buscarCredencialDoSoftphone()).rejects.toMatchObject({ name: "SoftphoneIndisponivel", motivo: "sem_ramal" });
  });

  it("503 TELEFONIA_NAO_CONFIGURADA vira indisponível nao_configurada", async () => {
    api.mockRejectedValue(new ErroDeApi(503, { status: 503, motivo: "TELEFONIA_NAO_CONFIGURADA" }, "x"));
    await expect(buscarCredencialDoSoftphone()).rejects.toMatchObject({ name: "SoftphoneIndisponivel", motivo: "nao_configurada" });
  });

  it("outro erro da API passa adiante como está", async () => {
    const erro = new ErroDeApi(429, { status: 429 }, "limite");
    api.mockRejectedValue(erro);
    await expect(buscarCredencialDoSoftphone()).rejects.toBe(erro);
  });

  it("404 com outro motivo não é sem_ramal", async () => {
    api.mockRejectedValue(new ErroDeApi(404, { status: 404, motivo: "OUTRO" }, "x"));
    await expect(buscarCredencialDoSoftphone()).rejects.not.toBeInstanceOf(SoftphoneIndisponivel);
  });

  it("resposta fora do contrato vira CredencialInvalida", async () => {
    api.mockResolvedValue({ ...RESPOSTA, wssUrl: "http://pbx" });
    await expect(buscarCredencialDoSoftphone()).rejects.toBeInstanceOf(CredencialInvalida);
  });
});
