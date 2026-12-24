import { createHash, timingSafeEqual } from "node:crypto";
import type { FastifyInstance } from "fastify";
import type { AdaptadorEntrada, MensagemRecebida } from "./entrada.js";
import { prefixoOpcaoAjuda, prefixoOpcaoAtendente, prefixoOpcaoSetor } from "./agente/opcoes-transferencia.js";
import { PREFIXO_ESCOLHA_SAIDA } from "./agente/lista-saida.js";
import type { Descartes, MotivoDescarte } from "./descartes.js";
import { finalizacaoAvaliavel, type FinalizacaoAvaliavel } from "./agente/fluxo-avaliacao.js";
import { PREFIXO_AVALIACAO } from "./agente/avaliacao.js";
import { numeroNoPublico, type PublicoConversa } from "./publico.js";

export const rotaConversa = "/internal/v1/conversa/eventos";
export interface EntradaConversa {
  token: string;
  adaptador: AdaptadorEntrada;
  numeros: PublicoConversa;
  enfileirar(id: string, mensagem: MensagemRecebida): Promise<boolean>;
  registrarDescartes(descartes: Descartes): Promise<void>;
  aceitaMidia?: boolean;
  aceitaClique?: (id: string) => boolean;
  avaliacao?: { token:string; header:string; enfileirar: (evento:FinalizacaoAvaliavel) => Promise<void> };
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
  app.post("/internal/v1/conversa/avaliacao/finalizacao", { bodyLimit:8192 }, async (req,reply) => {
    const avaliacao = obter()?.avaliacao;
    if (!avaliacao) return reply.code(503).send({codigo:"AVALIACAO_INDISPONIVEL"});
    const token = req.headers[avaliacao.header];
    if (typeof token !== "string" || !timingSafeEqual(hash(token),hash(avaliacao.token)))
      return reply.code(401).send({codigo:"TOKEN_AVALIACAO_INVALIDO"});
    const evento = finalizacaoAvaliavel(req.body);
    if (!evento) return reply.code(204).send();
    try { await avaliacao.enfileirar(evento); }
    catch { return reply.code(503).send({codigo:"FILA_AVALIACAO_INDISPONIVEL"}); }
    return reply.code(202).send();
  });
  app.post(rotaConversa, { bodyLimit: 1024 * 1024 }, async (req, reply) => {
    const entrada = obter();
    if (!entrada?.token) return reply.code(503).send({ codigo: "CONVERSA_INDISPONIVEL" });
    const token = req.headers["x-synapse-webhook-token"];
    if (typeof token !== "string" || !timingSafeEqual(hash(token), hash(entrada.token)))
      return reply.code(401).send({ codigo: "TOKEN_REPASSE_INVALIDO" });
    const evento = req.headers["x-synapse-evento-id"];
    if (typeof evento !== "string" || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(evento))
      return reply.code(400).send({ codigo: "EVENTO_ID_INVALIDO" });
    const descartes: Descartes = {};
    const descartar = (motivo: MotivoDescarte) => { descartes[motivo] = (descartes[motivo] ?? 0) + 1; };
    try {
      const mensagens = entrada.adaptador.normalizar(req.body, () => descartar("TIPO_IGNORADO"));
      if (!mensagens.length && !descartes.TIPO_IGNORADO) descartar("TIPO_IGNORADO");
      for (const m of mensagens) {
        const conteudo = m.conteudo;
        // O executor valida a assinatura da escolha normal ou a pendencia do #sair.
        const cliqueAtendente = conteudo.tipo==="clique" && conteudo.origem==="lista" &&
          (conteudo.opcaoId.startsWith(prefixoOpcaoAtendente) || conteudo.opcaoId.startsWith(prefixoOpcaoAjuda) ||
            conteudo.opcaoId.startsWith(PREFIXO_ESCOLHA_SAIDA));
        const cliqueAvaliacao = conteudo.tipo==="clique" && conteudo.opcaoId.startsWith(PREFIXO_AVALIACAO);
        const cliqueSetor = conteudo.tipo==="clique" && conteudo.opcaoId.startsWith(prefixoOpcaoSetor);
        const cliqueChatbot = conteudo.tipo==="clique" && entrada.aceitaClique?.(conteudo.opcaoId);
        const midiaSuportada = entrada.aceitaMidia && conteudo.tipo==="midia" && conteudo.formato!=="video";
        if (!numeroNoPublico(entrada.numeros,m.telefone)) descartar("FORA_DO_PUBLICO");
        else if (conteudo.tipo!=="texto" && !cliqueAtendente && !cliqueAvaliacao && !cliqueSetor && !cliqueChatbot && !midiaSuportada &&
          !(conteudo.tipo==="clique" && conteudo.origem==="botao" && m.mensagemRespondidaId))
          descartar("TIPO_IGNORADO");
        else if (!await entrada.enfileirar(idConversa(m), m)) descartar("DUPLICADO");
      }
    } catch {
      return reply.code(503).send({ codigo: "FILA_CONVERSA_INDISPONIVEL" });
    } finally {
      if (Object.keys(descartes).length) {
        try { await entrada.registrarDescartes(descartes); }
        catch { req.log.warn({ codigo:"DESCARTES_NAO_PERSISTIDOS", descartes }); }
      }
    }
    return reply.code(202).send();
  });
}
