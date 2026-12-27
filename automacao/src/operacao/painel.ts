import cookie from "@fastify/cookie";
import { chavesPrompt, type Parametro } from "../conversa/agente/prompts.js";
import { conjuntoChavesRegraPrompt, limiteRegraPrompt } from "../conversa/agente/regras-prompt.js";
import { camposPerfil, validarPerfil } from "../conversa/agente/perfil.js";
import { chaveResumoTransferencia, resumoTransferenciaHabilitado } from "../conversa/agente/configuracao-resumo-transferencia.js";
import { chaveLimpezaFollowup } from "../followup/configuracao-limpeza.js";
import { chaveAlertasDiscord } from "./configuracao-alertas.js";
import { chaveMenuSetores, lerMenu } from "../conversa/agente/configuracao-menu-setores.js";
import { chaveEscopoMemoria, escopoMemoriaValido, lerEscopoMemoria } from "../conversa/agente/configuracao-memoria.js";
import rateLimit from "@fastify/rate-limit";
import arquivos from "@fastify/static";
import type { FastifyInstance } from "fastify";
import { existsSync } from "node:fs";
import type { ConfiguracaoAutomacao } from "../config.js";
import {
  FalhaIdentidade,
  type ProvedorIdentidade,
  type UsuarioPainel,
} from "./identidade.js";
import { SessoesPainel, type ArmazemSessoes } from "./sessoes.js";
import { registrarConsultaConfiguracaoDisbrel, registrarConsultaExterna } from "./consulta-externa.js";
import type { CrmFunil } from "../funil/contratos.js";
import type { CatalogoFunil } from "./funil-crm.js";
import { registrarRotasFunil } from "./funil-rotas.js";
import { registrarSetorDoVinculo } from "./setor-do-vinculo.js";
import {
  registrarConsultasOperacao,
  type DependenciasOperacao,
} from "./rotas.js";

declare module "fastify" {
  interface FastifyRequest {
    usuarioPainel?: UsuarioPainel;
  }
}
export interface ConfiguracaoPainel {
  tenant?: string | undefined;
  crmUrl?: string | undefined;
  funilDiagnostico?: Pick<CrmFunil, "catalogo"> | undefined;
  funil?: CatalogoFunil | undefined;
  prompts?: {listarPrompts(): Promise<Parametro[]>; salvarPrompt(chave:string,valor:string,usuario:string):Promise<void>} | undefined;
  identidade?: ProvedorIdentidade | undefined;
  armazemSessoes?: ArmazemSessoes | undefined;
  raizArquivos?: string | undefined;
  cookieSeguro: boolean;
}

export function registrarPainel(
  app: FastifyInstance,
  config: ConfiguracaoAutomacao,
  deps: DependenciasOperacao,
  painel: ConfiguracaoPainel,
): void {
  const sessoes = painel.identidade
    ? new SessoesPainel(painel.identidade, Date.now, painel.armazemSessoes)
    : undefined;
  app.register(cookie);
  app.register(rateLimit, { global: false });
  if (deps.token) {
    registrarConsultaExterna(app, deps.token, deps.repositorio);
    if (painel.tenant === "disbrel") registrarConsultaConfiguracaoDisbrel(app, deps.token,
      { prompts:painel.prompts, funil:painel.funilDiagnostico, execucoes:deps.repositorio });
  }
  app.get("/", async (_req, reply) => reply.redirect("/painel/"));
  if (painel.raizArquivos && existsSync(painel.raizArquivos))
    app.register(arquivos, {
      root: painel.raizArquivos,
      prefix: "/painel/",
      index: ["index.html"],
      setHeaders(res) {
        res.header("X-Content-Type-Options", "nosniff");
        res.header(
          "Content-Security-Policy",
          "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
        );
      },
    });
  app.register(
    async (scope) => {
      scope.addHook("onRequest", async (req, reply) => {
        reply.header("Cache-Control", "no-store");
        if (req.method !== "GET") {
          const origem = req.headers.origin;
          if (origem) {
            try {
              if (new URL(origem).host !== req.headers.host)
                return reply.code(403).send({ codigo: "ORIGEM_INVALIDA" });
            } catch {
              return reply.code(403).send({ codigo: "ORIGEM_INVALIDA" });
            }
          }
        }
        if (req.method === "POST" && ["/painel/api/sessao", "/painel/api/sair"].includes(req.routeOptions.url ?? ""))
          return;
        if (!sessoes)
          return reply.code(503).send({ codigo: "CRM_NAO_CONFIGURADO" });
        try {
          req.usuarioPainel = await sessoes.consultar(
            req.cookies.synapse_automacao,
          );
        } catch (error) {
          const falha =
            error instanceof FalhaIdentidade
              ? error
              : new FalhaIdentidade("CRM_INDISPONIVEL", 503);
          return reply.code(falha.status).send({ codigo: falha.codigo });
        }
      });
      scope.post<{ Body: { email: string; senha: string } }>(
        "/sessao",
        {
          bodyLimit: 4096,
          config: { rateLimit: { max: 10, timeWindow: "1 minute" } },
          schema: {
            body: {
              type: "object",
              additionalProperties: false,
              required: ["email", "senha"],
              properties: {
                email: { type: "string", minLength: 3, maxLength: 254 },
                senha: { type: "string", minLength: 1, maxLength: 1024 },
              },
            },
          },
        },
        async (req, reply) => {
          if (!sessoes)
            return reply.code(503).send({ codigo: "CRM_NAO_CONFIGURADO" });
          try {
            const login = await sessoes.entrar(req.body.email, req.body.senha);
            reply.setCookie("synapse_automacao", login.id, {
              path: "/painel",
              httpOnly: true,
              secure: painel.cookieSeguro,
              sameSite: "strict",
              maxAge: login.validadeSegundos,
            });
            return { usuario: login.usuario };
          } catch (error) {
            const falha =
              error instanceof FalhaIdentidade
                ? error
                : new FalhaIdentidade("CRM_INDISPONIVEL", 503);
            return reply.code(falha.status).send({ codigo: falha.codigo });
          }
        },
      );
      scope.get("/sessao", async (req) => ({ usuario: req.usuarioPainel }));
      scope.post("/sair", async (req, reply) => {
        try {
          await sessoes?.sair(req.cookies.synapse_automacao);
        } catch {
          return reply.code(503).send({ codigo: "SESSAO_NAO_ENCERRADA" });
        }
        reply.clearCookie("synapse_automacao", { path: "/painel" });
        return { encerrada: true };
      });
      registrarConsultasOperacao(scope,config,deps,req=>req.usuarioPainel?.papel==="ADMINISTRADOR");
      if (painel.funil && sessoes)
        registrarRotasFunil(scope, painel.funil, id => sessoes.tokenParaCrm(id));
      if (painel.crmUrl && sessoes)
        registrarSetorDoVinculo(scope, painel.crmUrl, id => sessoes.tokenParaCrm(id));
      const regras = conjuntoChavesRegraPrompt;
      const permitidas = new Set<string>([...Object.values(chavesPrompt), ...Object.keys(camposPerfil), ...regras]);
      const admiteResumoTransferencia = painel.tenant === "disbrel";
      scope.get("/prompts", async (_req, reply) => {
        if (!painel.prompts) return reply.code(503).send();
        const parametros = await painel.prompts.listarPrompts();
        const salvos = new Map(parametros.map(p=>[p.chave,p.valor]));
        const campos = Array.from(permitidas,chave=>({chave,valor:salvos.get(chave)??""}));
        campos.push({chave:chaveMenuSetores,valor:salvos.get(chaveMenuSetores) ?? "false"});
        for (const chave of [chaveLimpezaFollowup, chaveAlertasDiscord])
          campos.push({chave,valor:String(salvos.get(chave)==="true")});
        campos.push({chave:chaveEscopoMemoria,valor:lerEscopoMemoria(parametros)});
        if (admiteResumoTransferencia) campos.push({
          chave:chaveResumoTransferencia,valor:String(resumoTransferenciaHabilitado(parametros)),
        });
        return campos;
      });
      scope.put<{Params:{chave:string}; Body:{valor:string}}>("/prompts/:chave", {
        bodyLimit:131072, schema:{body:{type:"object",required:["valor"],additionalProperties:false,
          properties:{valor:{type:"string",maxLength:limiteRegraPrompt}}}}
      }, async (req, reply) => {
        const {chave} = req.params;
        const {valor} = req.body;
        if (chave===chaveEscopoMemoria) {
          if (!escopoMemoriaValido(valor)) return reply.code(400).send();
        } else if (chave===chaveMenuSetores) {
          if (!lerMenu(valor)) return reply.code(400).send();
        } else if ([chaveResumoTransferencia, chaveLimpezaFollowup, chaveAlertasDiscord].includes(chave)) {
          if (chave === chaveResumoTransferencia && !admiteResumoTransferencia) return reply.code(404).send();
          if (valor !== "true" && valor !== "false") return reply.code(400).send();
        } else {
          if (!permitidas.has(chave)) return reply.code(404).send();
          if (Object.hasOwn(camposPerfil,chave) ? !validarPerfil(chave,valor.trim()) : !regras.has(chave) && !valor.trim())
            return reply.code(400).send();
        }
        if (req.usuarioPainel?.papel !== "ADMINISTRADOR") return reply.code(403).send();
        if (!painel.prompts) return reply.code(503).send();
        await painel.prompts.salvarPrompt(chave,valor,req.usuarioPainel.id);
        return reply.code(204).send();
      });
    },
    { prefix: "/painel/api" },
  );
}
