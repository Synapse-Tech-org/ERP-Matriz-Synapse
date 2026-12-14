import type { FastifyInstance } from "fastify";
import { chavesPrompt, type Parametro } from "../conversa/agente/prompts.js";
import { camposPerfil } from "../conversa/agente/perfil.js";
import { lerDiagnosticoTurno } from "../conversa/diagnostico-turno.js";
import type { CrmFunil } from "../funil/contratos.js";
import type { ExecucaoResumo, FiltroExecucoes, RepositorioExecucoes } from "./contratos.js";
import { autorizarTokenConsulta, autorizarTokenConsultaConfiguracaoDisbrel } from "./token-consulta.js";

const fluxos = ["conversa-agente", "followup-typescript", "mensagens-sistematicas", "classificacao-funil", "resumo-manual"] as const;
const prefixos: Record<string, string> = {
  "conversa-agente": "ia_", "followup-typescript": "fu_", "mensagens-sistematicas": "ms_",
  "classificacao-funil": "fn_",
  "resumo-manual": "ev_",
};
const formatoId = "^(ia|fu|ms|fn|ev)_[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$";
const idValido = new RegExp(formatoId);
const codigoEtapa = /^(?:[A-Z_][A-Z0-9_]{1,110}(?: \([0-9]+\))?|PADRAO_UTILIZADO: [a-z0-9_.]{1,96})$/;
const limite = { rateLimit: { max: 60, timeWindow: "1 minute" } };
const prefixo = "/painel/diagnostico/v1";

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
        const diagnosticoTurno = resumo.fluxoId === "conversa-agente" ? lerDiagnosticoTurno(detalhe.diagnosticoTurno) : [];
        // O DTO completo do painel pode conter IDs e comprovantes de clientes.
        return { ...resumo, ...(diagnosticoTurno.length ? { diagnosticoTurno } : {}),
          etapas:detalhe.etapas.map(({ nome, status, duracaoMs }) => ({
          nome:codigoEtapa.test(nome) ? nome : "ETAPA_SEM_CODIGO_PUBLICO", status, duracaoMs,
        })) };
      } catch { return reply.code(503).send({ codigo:"BANCO_INDISPONIVEL" }); }
    });
  }, {prefix:prefixo});
}

interface FontesConfiguracaoDisbrel {
  prompts?: { listarPrompts(): Promise<Parametro[]> } | undefined;
  funil?: Pick<CrmFunil, "catalogo"> | undefined;
  execucoes?: RepositorioExecucoes | undefined;
}

const chavesConfiguracao = [...Object.values(chavesPrompt), ...Object.keys(camposPerfil)];

export function registrarConsultaConfiguracaoDisbrel(app: FastifyInstance, segredo: string, fontes: FontesConfiguracaoDisbrel) {
  app.register(async scope => {
    scope.addHook("onRequest", async (req, reply) => {
      reply.header("Cache-Control", "no-store");
      if (!autorizarTokenConsultaConfiguracaoDisbrel(req.headers.authorization, segredo))
        return reply.header("WWW-Authenticate", 'Bearer realm="automacao-configuracao-disbrel"')
          .code(401).send({ codigo:"NAO_AUTORIZADO" });
    });
    scope.get("/prompts", {config:limite}, async (_req, reply) => {
      try {
        if (!fontes.prompts) return reply.code(503).send({codigo:"PROMPTS_INDISPONIVEIS"});
        const salvos = new Map((await fontes.prompts.listarPrompts()).map(({chave,valor}) => [chave,valor]));
        return { itens:chavesConfiguracao.map(chave => ({chave,valor:salvos.get(chave) ?? ""})) };
      } catch { return reply.code(503).send({codigo:"PROMPTS_INDISPONIVEIS"}); }
    });
    scope.get("/etapas", {config:limite}, async (_req, reply) => {
      try {
        if (!fontes.funil) return reply.code(503).send({codigo:"CATALOGO_ETAPAS_INDISPONIVEL"});
        const etapas = await fontes.funil.catalogo();
        return { itens:etapas.map(({nome,ordem,resultado,descricao}) => ({nome,ordem,resultado,descricao:descricao ?? null})) };
      } catch { return reply.code(503).send({codigo:"CATALOGO_ETAPAS_INDISPONIVEL"}); }
    });
    scope.get<{Params:{id:string}}>("/execucoes/:id/pedido-modelo", {
      config:limite, schema:{params:{type:"object",required:["id"],properties:{id:{type:"string",pattern:"^ia_[a-f0-9-]{36}$"}}}},
    }, async (req,reply) => {
      try {
        if (fontes.execucoes?.estado()!=="PRONTO") return reply.code(503).send({codigo:"BANCO_NAO_PRONTO"});
        const execucao = await fontes.execucoes.detalhar(req.params.id);
        if (execucao?.fluxoId!=="conversa-agente") return reply.code(404).send({codigo:"EXECUCAO_NAO_ENCONTRADA"});
        return {itens:lerDiagnosticoTurno(execucao.diagnosticoTurno,true)
          .flatMap(e => e.pedido ? [{caminho:e.caminho,...e.pedido}] : [])};
      } catch { return reply.code(503).send({codigo:"BANCO_INDISPONIVEL"}); }
    });
  }, {prefix:prefixo});
}
