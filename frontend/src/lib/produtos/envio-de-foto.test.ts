import { afterEach, describe, expect, it, vi } from "vitest";

import { enviarAoArmazenamento, FalhaNoEnvioAoArmazenamento } from "./envio-de-foto";

class XhrFalso {
  static ultimo: XhrFalso;
  status = 0;
  metodo = "";
  url = "";
  corpo: FormData | null = null;
  upload: { onprogress: ((evento: { lengthComputable: boolean; loaded: number; total: number }) => void) | null } = { onprogress: null };
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor() { XhrFalso.ultimo = this; }
  open(metodo: string, url: string) { this.metodo = metodo; this.url = url; }
  send(corpo: FormData) { this.corpo = corpo; }
}

const POLITICA = { imagemId: "i", url: "https://storage.test/b", campos: { key: "k", policy: "p" }, tamanhoMaximo: 1, tipos: [], expiraEm: "" };

afterEach(() => vi.unstubAllGlobals());

describe("enviarAoArmazenamento", () => {
  it("POST multipart com os campos da política e o arquivo por último, sem token", async () => {
    vi.stubGlobal("XMLHttpRequest", XhrFalso);
    const progresso = vi.fn();
    const arquivo = new File(["x"], "f.png", { type: "image/png" });
    const envio = enviarAoArmazenamento(POLITICA, arquivo, progresso);
    const xhr = XhrFalso.ultimo;
    xhr.upload.onprogress!({ lengthComputable: true, loaded: 1, total: 4 });
    xhr.status = 204;
    xhr.onload!();
    await envio;
    expect(xhr.metodo).toBe("POST");
    expect(xhr.url).toBe(POLITICA.url);
    expect([...xhr.corpo!.keys()]).toEqual(["key", "policy", "file"]);
    expect(progresso).toHaveBeenCalledWith(25);
  });

  it("status fora de 2xx rejeita", async () => {
    vi.stubGlobal("XMLHttpRequest", XhrFalso);
    const envio = enviarAoArmazenamento(POLITICA, new File(["x"], "f.png"), vi.fn());
    XhrFalso.ultimo.status = 403;
    XhrFalso.ultimo.onload!();
    await expect(envio).rejects.toBeInstanceOf(FalhaNoEnvioAoArmazenamento);
  });
});
