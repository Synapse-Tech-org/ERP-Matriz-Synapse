import Fastify from "fastify";
import { registrarWebhookConversa, type EntradaConversa } from "./conversa/webhook.js";
import type { ConfiguracaoAutomacao } from "./config.js";
import {
  registrarOperacao,
  type DependenciasOperacao,
} from "./operacao/rotas.js";
import { registrarPainel, type ConfiguracaoPainel } from "./operacao/painel.js";

export function criarAplicacao(
  configuracao: ConfiguracaoAutomacao,
  operacao: DependenciasOperacao = {},
  painel?: ConfiguracaoPainel,
  conversa?: () => EntradaConversa | undefined,
) {
  const app = Fastify({ logger: true });

  app.get("/health/liveness", async () => ({
    status: "UP",
    capacidades: {
      automacaoHabilitada: configuracao.automacaoHabilitada,
      followUpHabilitado: configuracao.followUpHabilitado,
      ...(conversa ? { conversaDisponivel: Boolean(conversa()) } : {}),
    },
  }));

  app.get("/health/readiness", async (_req, reply) => {
    if (
      configuracao.followUpHabilitado &&
      operacao.executorDisponivel &&
      !operacao.executorDisponivel()
    ) {
      return reply
        .code(503)
        .send({ status: "DOWN", codigo: "EXECUTOR_FOLLOWUP_NAO_PRONTO" });
    }
    if (operacao.repositorio && operacao.repositorio.estado() !== "PRONTO") {
      return reply
        .code(503)
        .send({ status: "DOWN", codigo: "BANCO_AUTOMACAO_NAO_PRONTO" });
    }
    return { status: "UP" };
  });

  registrarOperacao(app, configuracao, operacao);
  if (conversa) registrarWebhookConversa(app, conversa);
  if (painel) registrarPainel(app, configuracao, operacao, painel);

  return app;
}
