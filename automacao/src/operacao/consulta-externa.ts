import type { FastifyInstance } from "fastify";
import type { ExecucaoResumo, FiltroExecucoes, RepositorioExecucoes } from "./contratos.js";
import { autorizarTokenConsulta } from "./token-consulta.js";

const fluxos = ["conversa-agente", "followup-typescript", "mensagens-sistematicas", "classificacao-funil"] as const;
const prefixos: Record<string, string> = {
  "conversa-agente": "ia_", "followup-typescript": "fu_", "mensagens-sistematicas": "ms_",
  "classificacao-funil": "fn_",
};
const formatoId = "^(ia|fu|ms|fn)_[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$";
const idValido = new RegExp(formatoId);
const codigoEtapa = /^(?:[A-Z_][A-Z0-9_]{1,110}(?: \([0-9]+\))?|PADRAO_UTILIZADO: [a-z0-9_.]{1,96})$/;
const limite = { rateLimit: { max: 60, timeWindow: "1 minute" } };

function resumoSeguro(item: ExecucaoResumo) {
  const { id, fluxoId, status, iniciadoEm, finalizadoEm } = item;
  if (!fluxoId || !Object.hasOwn(prefixos, fluxoId) || !idValido.test(id) || !id.startsWith(prefixos[fluxoId]!)) return null;
  return { id, fluxoId, status, iniciadoEm, finalizadoEm };
}

export function registrarConsultaExterna(app: FastifyInstance, segredo: string, repositorio: RepositorioExecucoes | undefined) {
  app.register(async scope => {
    scope.addHook("onRequest", async (req, reply) => {
      reply.header("Cache-Control", "no-store");
      if (!autorizarTokenConsulta(req.headers.authorization, segredo))
        return reply.header("WWW-Authenticate", 'Bearer realm="automacao-diagnostico"')
          .code(401).send({ codigo:"NAO_AUTORIZADO" });
      if (repositorio?.estado() !== "PRONTO")
        return reply.code(503).send({ codigo:"BANCO_NAO_PRONTO" });
    });
    scope.get<{ Querystring: FiltroExecucoes }>("/execucoes", {
      config:limite,
      schema:{querystring:{type:"object",additionalProperties:false,properties:{
        pagina:{type:"integer",minimum:0,maximum:1000,default:0},
        tamanho:{type:"integer",minimum:1,maximum:50,default:20},
        status:{type:"string",enum:["success","error","crashed","running","waiting","discarded"]},
        fluxoId:{type:"string",enum:fluxos,default:"conversa-agente"},
      }}},
    }, async (req, reply) => {
      try {
        const { itens, total, pagina, tamanho } = await repositorio!.listar(req.query);
        return { itens:itens.map(resumoSeguro).filter(item => item !== null), total, pagina, tamanho };
      } catch { return reply.code(503).send({ codigo:"BANCO_INDISPONIVEL" }); }
    });
    scope.get<{ Params:{id:string} }>("/execucoes/:id", {
      config:limite,
      schema:{params:{type:"object",required:["id"],properties:{id:{type:"string",pattern:formatoId}}}},
    }, async (req, reply) => {
      try {
        const detalhe = await repositorio!.detalhar(req.params.id);
        const resumo = detalhe && resumoSeguro(detalhe);
        if (!detalhe || !resumo) return reply.code(404).send({ codigo:"EXECUCAO_NAO_ENCONTRADA" });
        // O DTO completo do painel pode conter IDs e comprovantes de clientes.
        return { ...resumo, etapas:detalhe.etapas.map(({ nome, status, duracaoMs }) => ({
          nome:codigoEtapa.test(nome) ? nome : "ETAPA_SEM_CODIGO_PUBLICO", status, duracaoMs,
        })) };
      } catch { return reply.code(503).send({ codigo:"BANCO_INDISPONIVEL" }); }
    });
  }, {prefix:"/painel/diagnostico/v1"});
}
