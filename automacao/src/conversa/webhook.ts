import { createHash, timingSafeEqual } from "node:crypto";
import type { FastifyInstance } from "fastify";
import type { AdaptadorEntrada, MensagemRecebida } from "./entrada.js";
import { prefixoOpcaoAtendente } from "./agente/opcoes-transferencia.js";

export const rotaConversa = "/internal/v1/conversa/eventos";
export interface EntradaConversa {
  token: string;
  adaptador: AdaptadorEntrada;
  numeros: ReadonlySet<string>;
  enfileirar(id: string, mensagem: MensagemRecebida): Promise<unknown>;
}

// O CRM pode reenviar o lote ou reagrupar mensagens. A identidade e por mensagem,
// provedor e instancia, nao por tentativa nem pelo texto do cliente.
export function idConversa(m: MensagemRecebida) {
  const bytes = createHash("sha256").update(JSON.stringify([m.provedor, m.instancia, m.mensagemId])).digest();
  bytes[6] = (bytes[6]! & 15) | 128;
  bytes[8] = (bytes[8]! & 63) | 128;
  const h = bytes.toString("hex");
  return [h.slice(0,8), h.slice(8,12), h.slice(12,16), h.slice(16,20), h.slice(20,32)].join("-");
}
const hash = (s: string) => createHash("sha256").update(s).digest();

export function registrarWebhookConversa(app: FastifyInstance, obter: () => EntradaConversa | undefined) {
  app.post(rotaConversa, { bodyLimit: 1024 * 1024 }, async (req, reply) => {
    const entrada = obter();
    if (!entrada?.token) return reply.code(503).send({ codigo: "CONVERSA_INDISPONIVEL" });
    const token = req.headers["x-synapse-webhook-token"];
    if (typeof token !== "string" || !timingSafeEqual(hash(token), hash(entrada.token)))
      return reply.code(401).send({ codigo: "TOKEN_REPASSE_INVALIDO" });
    const evento = req.headers["x-synapse-evento-id"];
    if (typeof evento !== "string" || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(evento))
      return reply.code(400).send({ codigo: "EVENTO_ID_INVALIDO" });
    for (const m of entrada.adaptador.normalizar(req.body)) {
      const cliqueAtendente = m.conteudo.tipo==="clique" && m.conteudo.origem==="lista" &&
        m.conteudo.opcaoId.startsWith(prefixoOpcaoAtendente);
      if (!entrada.numeros.has(m.telefone) || (m.conteudo.tipo!=="texto" && !cliqueAtendente)) continue;
      try { await entrada.enfileirar(idConversa(m), m); }
      catch { return reply.code(503).send({ codigo: "FILA_CONVERSA_INDISPONIVEL" }); }
    }
    return reply.code(202).send();
  });
}
