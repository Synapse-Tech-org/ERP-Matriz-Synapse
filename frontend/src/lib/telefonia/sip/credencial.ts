import { ErroDeApi } from "@/lib/api/errors";
import { apiFetch } from "@/lib/api/http-client";

/**
 * Credencial SIP do ramal do próprio usuário (E239, `GET /api/v1/telefonia/softphone`). Vive só na
 * memória do controle real: nunca vai para storage, URL, cache do react-query ou console. O backend
 * busca na central a cada pedido; quem precisa de novo (falha de autenticação) pede de novo.
 */
export interface ServidorIce {
  urls: string[];
  username: string | null;
  credential: string | null;
}

export interface CredencialDoSoftphone {
  ramal: string;
  usuarioSip: string;
  senhaSip: string;
  dominioSip: string;
  wssUrl: string;
  iceServers: ServidorIce[];
  metodoDtmf: "RFC2833" | "INFO";
  prefixoDeSaida: string;
  modoDeGravacao: "desligada";
}

export type MotivoDaIndisponibilidade = "sem_ramal" | "nao_configurada";

/** 404 `SEM_RAMAL` ou 503 `TELEFONIA_NAO_CONFIGURADA`: a janela mostra o estado, sem cair na demonstração. */
export class SoftphoneIndisponivel extends Error {
  readonly motivo: MotivoDaIndisponibilidade;

  constructor(motivo: MotivoDaIndisponibilidade) {
    super(motivo);
    this.name = "SoftphoneIndisponivel";
    this.motivo = motivo;
  }
}

/** Resposta fora do contrato. A mensagem nunca leva o conteúdo recebido. */
export class CredencialInvalida extends Error {
  constructor() {
    super("Credencial do softphone fora do contrato");
    this.name = "CredencialInvalida";
  }
}

export const ROTA_DO_SOFTPHONE = "/api/v1/telefonia/softphone";

function texto(valor: unknown): valor is string {
  return typeof valor === "string" && valor.trim().length > 0;
}

function servidorIceValido(valor: unknown): valor is ServidorIce {
  if (!valor || typeof valor !== "object") return false;
  const servidor = valor as Record<string, unknown>;
  return Array.isArray(servidor.urls) && servidor.urls.every(texto);
}

/** Confere o formato antes de entregar ao JsSIP: só `wss://` e nenhum campo obrigatório vazio. */
export function validarCredencial(valor: unknown): CredencialDoSoftphone {
  if (!valor || typeof valor !== "object") throw new CredencialInvalida();
  const c = valor as Record<string, unknown>;
  const camposValidos = texto(c.ramal) && texto(c.usuarioSip) && texto(c.senhaSip) && texto(c.dominioSip)
    && texto(c.wssUrl) && c.wssUrl.startsWith("wss://")
    && Array.isArray(c.iceServers) && c.iceServers.every(servidorIceValido)
    && (c.metodoDtmf === "RFC2833" || c.metodoDtmf === "INFO")
    && typeof c.prefixoDeSaida === "string" && /^\d{0,6}$/.test(c.prefixoDeSaida);
  if (!camposValidos) throw new CredencialInvalida();
  return {
    ramal: c.ramal as string,
    usuarioSip: c.usuarioSip as string,
    senhaSip: c.senhaSip as string,
    dominioSip: c.dominioSip as string,
    wssUrl: c.wssUrl as string,
    iceServers: (c.iceServers as ServidorIce[]).map((s) => ({
      urls: [...s.urls],
      username: s.username ?? null,
      credential: s.credential ?? null,
    })),
    metodoDtmf: c.metodoDtmf as "RFC2833" | "INFO",
    prefixoDeSaida: c.prefixoDeSaida as string,
    modoDeGravacao: "desligada",
  };
}

function motivoDaIndisponibilidade(erro: unknown): MotivoDaIndisponibilidade | null {
  if (!(erro instanceof ErroDeApi)) return null;
  const motivo = erro.problema?.motivo;
  if (erro.status === 404 && motivo === "SEM_RAMAL") return "sem_ramal";
  if (erro.status === 503 && motivo === "TELEFONIA_NAO_CONFIGURADA") return "nao_configurada";
  return null;
}

/** Pede a credencial ao backend. `cache: "no-store"` reforça o `Cache-Control` da resposta. */
export async function buscarCredencialDoSoftphone(): Promise<CredencialDoSoftphone> {
  let resposta: unknown;
  try {
    resposta = await apiFetch<unknown>(ROTA_DO_SOFTPHONE, { cache: "no-store" });
  } catch (erro) {
    const motivo = motivoDaIndisponibilidade(erro);
    if (motivo) throw new SoftphoneIndisponivel(motivo);
    throw erro;
  }
  return validarCredencial(resposta);
}
