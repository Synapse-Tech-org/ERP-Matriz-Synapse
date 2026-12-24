import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { FalhaCatalogoFunil, type CatalogoFunil } from "./funil-crm.js";
import { limitesEtapa, podeGerenciarEtapas, resultadosEtapa, type DadosEtapa } from "./funil-contrato.js";
import { FalhaIdentidade } from "./identidade.js";

const etapa = {
  type: "object", additionalProperties: false,
  required: ["nome", "ordem"],
  properties: {
    nome: { type: "string", minLength: 1, maxLength: limitesEtapa.nome, pattern: "\\S" },
    ordem: { type: "integer", minimum: 1, maximum: limitesEtapa.ordem },
    corVisual: { type: ["string", "null"], maxLength: limitesEtapa.corVisual },
    resultado: { enum: [...resultadosEtapa, null] },
    descricao: { type: ["string", "null"], maxLength: limitesEtapa.descricao },
  },
};
const resposta = {
  ...etapa,
  properties: { ...etapa.properties, id: { type: "string" } },
  required: ["id", "nome", "ordem", "resultado"],
};
const params = {
  type: "object", required: ["id"], properties: {
    id: { type: "string", pattern: "^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$" },
  },
};
const rateLimit = { max: 30, timeWindow: "1 minute" };

export function registrarRotasFunil(
  app: FastifyInstance, catalogo: CatalogoFunil,
  tokenDaSessao: (id: string | undefined) => Promise<string>,
): void {
  async function executar<T>(req: FastifyRequest, reply: FastifyReply, operacao: (token: string) => Promise<T>) {
    if (req.method !== "GET") {
      if (!podeGerenciarEtapas(req.usuarioPainel?.papel))
        return reply.code(403).send({ codigo: "ETAPA_SEM_PERMISSAO" });
      if (!req.headers.origin)
        return reply.code(403).send({ codigo: "ORIGEM_INVALIDA" });
    }
    try {
      return await operacao(await tokenDaSessao(req.cookies.synapse_automacao));
    } catch (erro) {
      if (erro instanceof FalhaIdentidade || erro instanceof FalhaCatalogoFunil)
        return reply.code(erro.status).send({ codigo: erro.codigo });
      throw erro;
    }
  }

  app.get("/funil/etapas", { schema: { response: { 200: { type: "array", items: resposta } } } },
    (req, reply) => executar(req, reply, token => catalogo.listar(token)));
  app.post<{ Body: DadosEtapa }>("/funil/etapas", {
    bodyLimit: 12288, config: { rateLimit }, schema: { body: etapa, response: { 201: resposta } },
  }, (req, reply) => executar(req, reply, async token => {
    const criada = await catalogo.criar(token, req.body);
    return reply.code(201).send(criada);
  }));
  app.put<{ Params: { id: string }; Body: DadosEtapa }>("/funil/etapas/:id", {
    bodyLimit: 12288, config: { rateLimit }, schema: { params, body: etapa, response: { 200: resposta } },
  }, (req, reply) => executar(req, reply, token => catalogo.atualizar(token, req.params.id, req.body)));
  app.delete<{ Params: { id: string } }>("/funil/etapas/:id", {
    config: { rateLimit }, schema: { params },
  }, (req, reply) => executar(req, reply, async token => {
    await catalogo.excluir(token, req.params.id);
    return reply.code(204).send();
  }));
}
