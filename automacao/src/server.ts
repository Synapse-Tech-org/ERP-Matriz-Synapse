import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { registrarEv05, RuntimeEv05 } from "./ev05/runtime.js";
import { ProcessarEv05 } from "./ev05/processar.js";
import { ModeloEv05 } from "./ev05/modelo.js";
import { criarAplicacao } from "./app.js";
import { carregarConfiguracao } from "./config.js";
import { carregarBanco } from "./operacao/configuracao.js";
import { RepositorioExecucoesPostgres } from "./operacao/postgres.js";
import { IdentidadeCrm } from "./operacao/identidade.js";
import { CatalogoFunilCrm } from "./operacao/funil-crm.js";
import { criarArmazemSessoesRedis } from "./operacao/sessoes-redis.js";
import { carregarFollowup } from "./followup/configuracao.js";
import { RuntimeFollowup } from "./followup/runtime.js";
import { RuntimeAlertas } from "./operacao/alertas-discord.js";
import { RuntimeSistematicas } from "./sistematicas/runtime.js";
import { RuntimeFunil } from "./funil/runtime.js";
import { ClienteCrmFunil } from "./funil/crm.js";
import { HttpJson } from "./followup/http.js";
import { codigoSeguro, iniciarConversa } from "./conversa/runtime.js";

const arquivoEnv = resolve(process.cwd(), ".env");
if (existsSync(arquivoEnv)) process.loadEnvFile(arquivoEnv);

const configuracao = carregarConfiguracao(process.env);
const banco = carregarBanco(process.env);
const repositorio = banco ? new RepositorioExecucoesPostgres(banco) : undefined;
const followupConfig = configuracao.followUpHabilitado
  ? carregarFollowup(process.env)
  : undefined;
if (followupConfig && !banco) throw new Error("FOLLOWUP_EXIGE_BANCO_AUTOMACAO");
if (followupConfig && banco?.schema !== "public")
  throw new Error("FOLLOWUP_EXIGE_SCHEMA_PUBLIC_DOS_CONTROLES_COMPARTILHADOS");
let followup: RuntimeFollowup | undefined;
let alertas: RuntimeAlertas | undefined;
let sistematicas: RuntimeSistematicas | undefined;
let funil: RuntimeFunil | undefined;
let conversa: Awaited<ReturnType<typeof iniciarConversa>> | undefined;
const ativarConversa = configuracao.automacaoHabilitada && process.env.AUTOMACAO_CONVERSA_WEBHOOK_HABILITADO === "true";
if (ativarConversa && !banco) throw new Error("CONVERSA_EXIGE_BANCO");
const ativarSistematicas = configuracao.automacaoHabilitada && process.env.AUTOMACAO_SISTEMATICAS_HABILITADAS === "true";
if (ativarSistematicas && !banco) throw new Error("SISTEMATICAS_EXIGEM_BANCO");
const crmUrl =
  process.env.AUTOMACAO_CRM_URL ||
  (process.env.SYNAPSE_DOMINIO
    ? "https://" + process.env.SYNAPSE_DOMINIO
    : undefined);
const tenant = process.env.SYNAPSE_TENANT_CODIGO;
const tokenCrm = process.env.SYNAPSE_TOKEN_INTERNO?.trim();
const funilDiagnostico = tenant === "disbrel" && tokenCrm
  ? new ClienteCrmFunil((process.env.AUTOMACAO_CRM_URL || "http://synapse-backend-internal:8080").replace(/\/$/, ""),
      tokenCrm, new HttpJson(5000))
  : undefined;
if (
  process.env.NODE_ENV === "production" &&
  process.env.AUTOMACAO_PAINEL_COOKIE_SECURE === "false"
)
  throw new Error("COOKIE_SEGURO_OBRIGATORIO_EM_PRODUCAO");
const sessoesRedis = crmUrl && process.env.AUTOMACAO_REDIS_URL
  ? criarArmazemSessoesRedis(process.env.AUTOMACAO_REDIS_URL,
      JSON.stringify([crmUrl, process.env.SYNAPSE_TENANT_CODIGO, process.env.POSTGRES_DB, banco?.database]),
      () => console.warn("SESSOES_REDIS_INDISPONIVEIS"))
  : undefined;
const app = criarAplicacao(
  configuracao,
  {
    repositorio,
    token: process.env.AUTOMACAO_TOKEN,
    executorDisponivel: () => followup?.estado() === true,
    sistematicasHabilitadas: () => ativarSistematicas,
    sistematicasDisponiveis: () => sistematicas !== undefined,
  },
  {
    tenant,
    crmUrl,
    funilDiagnostico,
    identidade: crmUrl ? new IdentidadeCrm(crmUrl) : undefined,
    funil: crmUrl ? new CatalogoFunilCrm(crmUrl) : undefined,
    armazemSessoes: sessoesRedis?.armazem,
    prompts: repositorio,
    cookieSeguro: process.env.AUTOMACAO_PAINEL_COOKIE_SECURE !== "false",
    raizArquivos: resolve(process.cwd(), "painel-dist"),
  },
  ativarConversa ? () => conversa?.entrada : undefined,
);
let ev05: RuntimeEv05 | undefined;
const tokenResumo = process.env.AUTOMACAO_RESUMO_IA_TOKEN?.trim();
const chaveIA = process.env.OPENAI_API_KEY?.trim();
if (configuracao.automacaoHabilitada && tokenResumo) {
  registrarEv05(app, tokenResumo, process.env.AUTOMACAO_RESUMO_IA_AUTH_HEADER?.trim() || "CRM-Synapse-RES",
    () => ev05);
}
let novaTentativa: NodeJS.Timeout | undefined;
let encerrando = false;
async function prepararBanco(): Promise<void> {
  if (!repositorio || encerrando) return;
  try {
    await repositorio.preparar();
    if (configuracao.automacaoHabilitada && banco && !encerrando && !alertas)
      alertas = new RuntimeAlertas(banco, process.env, codigo => app.log.warn({ codigo }));
    if (configuracao.automacaoHabilitada && tokenResumo && tokenCrm && chaveIA && banco && !ev05 && !encerrando) {
      const modelo = new ModeloEv05(new HttpJson(120000), chaveIA,
        process.env.AUTOMACAO_CONVERSA_MODELO_ATENDIMENTO?.trim() || "gpt-5.6-luna");
      const url = (process.env.AUTOMACAO_CRM_URL || "http://synapse-backend-internal:8080").replace(/\/$/, "");
      ev05 = new RuntimeEv05(banco, new ProcessarEv05(new HttpJson(5000), url, tokenCrm, modelo),
        () => app.log.warn({ codigo: "EV05_FILA_INDISPONIVEL" }));
    }
    if (followupConfig && banco && !encerrando && !followup) {
      const candidato = new RuntimeFollowup(banco, followupConfig, (codigo) =>
        app.log.warn({ codigo }),
      );
      try {
        await candidato.iniciar();
        if (encerrando) await candidato.fechar();
        else followup = candidato;
      } catch (error) {
        await candidato.fechar();
        throw error;
      }
    }
    if (ativarSistematicas && banco && !encerrando && !sistematicas) {
      const candidato = new RuntimeSistematicas(banco, process.env, codigo => app.log.warn({ codigo }));
      try {
        await candidato.iniciar();
        if (encerrando) await candidato.fechar();
        else sistematicas = candidato;
      } catch (erro) {
        await candidato.fechar();
        throw erro;
      }
    }
    if (ativarConversa && banco && !conversa && !encerrando) {
      try {
        const candidato = await iniciarConversa(process.env, banco, repositorio, codigo => app.log.warn({ codigo }),
          tenant === "disbrel"
            ? {diagnostico:true,midiaPublica:true,handoffCrm:true,contextoCrmNoPrompt:true,cardChatbot:true} : undefined);
        if (encerrando) await candidato.fechar();
        else conversa = candidato;
      } catch (e) {
        app.log.warn({ codigo: "CONVERSA_NAO_PRONTA", motivo: codigoSeguro(e) });
        if (!encerrando) { novaTentativa = setTimeout(() => void prepararBanco(),10000); novaTentativa.unref(); }
        return;
      }
    }
    // A fila consulta o CRM; apenas a chave do CRM libera a classificacao.
    if (configuracao.automacaoHabilitada && banco && process.env.SYNAPSE_TOKEN_INTERNO?.trim() && !encerrando && !funil) {
      let candidato: RuntimeFunil | undefined;
      try {
        candidato = new RuntimeFunil(banco, process.env, codigo => app.log.warn({ codigo }));
        await candidato.iniciar();
        if (encerrando) await candidato.fechar();
        else funil = candidato;
      } catch {
        app.log.warn({ codigo: "FUNIL_EXECUTOR_NAO_PRONTO" });
        await candidato?.fechar();
        if (!encerrando) { novaTentativa = setTimeout(() => void prepararBanco(), 10000); novaTentativa.unref(); }
        return;
      }
    }
    app.log.info({ codigo: "BANCO_AUTOMACAO_PRONTO" });
  } catch {
    app.log.warn({ codigo: "BANCO_AUTOMACAO_AGUARDANDO_PROVISIONAMENTO" });
    if (!encerrando) {
      novaTentativa = setTimeout(() => {
        void prepararBanco();
      }, 10000);
      novaTentativa.unref();
    }
  }
}
app.addHook("onReady", async () => {
  void prepararBanco();
});
app.addHook("onClose", async () => {
  sessoesRedis?.fechar();
  encerrando = true;
  if (novaTentativa) clearTimeout(novaTentativa);
  await ev05?.fechar();
  await conversa?.fechar();
  await followup?.fechar();
  await sistematicas?.fechar();
  await funil?.fechar();
  await alertas?.fechar();
  await repositorio?.fechar();
});

// O Docker envia SIGTERM no redeploy. Fechar o Fastify drena requisicoes em curso.
for (const sinal of ["SIGTERM", "SIGINT"] as const) {
  process.once(sinal, () => {
    app.close().catch((error: unknown) => {
      app.log.error(error);
      process.exitCode = 1;
    });
  });
}

try {
  await app.listen({ host: configuracao.host, port: configuracao.port });
} catch (error) {
  app.log.error(error);
  await app.close();
  process.exitCode = 1;
}
