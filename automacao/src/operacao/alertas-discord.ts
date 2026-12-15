import type { ConfiguracaoBanco } from "./configuracao.js";
import { Pool } from "pg";
import { chaveAlertasDiscord } from "./configuracao-alertas.js";
import { fluxosMonitorados, idExecucaoOrigem, recuperacaoIncidente } from "./incidentes.js";

export function destinoDiscord(valor: string | undefined) {
  const texto = valor?.trim();
  if (!texto || !/^https:\/\/discord\.com\/api\/webhooks\/\d{16,22}\/[A-Za-z0-9_-]{20,200}$/.test(texto))
    return undefined;
  const url = new URL(texto);
  url.searchParams.set("wait", "true");
  return url;
}

type Incidente = { id: string; fluxo: string; causa: string; execucao_id: string; tentativas: number };
type Notificacao = "NOTIFICADO" | "RECUSADO" | "INCERTO" | "PENDENTE";

export async function notificarDiscord(url: URL, conteudo: string, tentativa: number, enviar = fetch):
  Promise<{ estado: Notificacao; aguardar: number }> {
  try {
    const r = await enviar(url, { method: "POST", redirect: "error", signal: AbortSignal.timeout(7000),
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: conteudo, allowed_mentions: { parse: [] } }),
    });
    await r.body?.cancel();
    if (r.ok) return { estado: "NOTIFICADO", aguardar: 0 };
    // 429 confirma que a mensagem foi recusada; timeout e 5xx nao confirmam isso.
    if (r.status === 429 && tentativa < 3) {
      const segundos = Number(r.headers.get("Retry-After"));
      return { estado: "PENDENTE", aguardar: Number.isFinite(segundos) ? Math.max(60, Math.ceil(segundos)) : 60 };
    }
    return { estado: r.status >= 500 ? "INCERTO" : "RECUSADO", aguardar: 0 };
  } catch { return { estado: "INCERTO", aguardar: 0 }; }
}

// Uma janela por fluxo e causa evita um alerta por tentativa da automacao.
// A sobreposicao na leitura recupera uma rodada concluida entre dois pulsos.
const consolidar = `
  WITH origem AS (
    SELECT id, fluxo, finalizado_em AS fim,
      coalesce(
        CASE WHEN motivo ~ '^[A-Z][A-Z0-9_]{2,110}$' THEN motivo END,
        (SELECT p.resultado FROM automacao_infra.followup_etapa p WHERE p.rodada_id=r.id
          AND p.resultado ~ '^(FALHA_[A-Z0-9_]+|ENVIO_INCERTO|ENVIADO_REGISTRO_CRM_PENDENTE)$'
          AND length(p.resultado)<=111
          ORDER BY (p.resultado LIKE '%INCERTO%') DESC, p.resultado LIMIT 1),
        (SELECT k FROM jsonb_object_keys(CASE WHEN jsonb_typeof(resultados)='object'
          THEN resultados ELSE '{}'::jsonb END) AS chaves(k)
          WHERE k ~ '^[A-Z][A-Z0-9_]{2,110}$' AND (k ~ 'FALHA|INCERTO|PENDENTE'
            OR k IN ('EV05_DESABILITADO','RESUMO_DESABILITADO','LIMITE_DIARIO_ATINGIDO',
              'CONTEXTO_INSUFICIENTE','CICLO_OBSOLETO'))
          ORDER BY (k ~ 'INCERTO|REGISTRO.*PENDENTE') DESC, (k LIKE 'FALHA_%') DESC, k LIMIT 1),
        CASE status WHEN 'crashed' THEN 'PROCESSO_INTERROMPIDO' ELSE 'FALHA_SEM_CAUSA_REGISTRADA' END
      ) AS causa
    FROM automacao_infra.followup_rodada r
    WHERE status IN ('error','crashed') AND fluxo=ANY($1)
      AND finalizado_em>=date_trunc('hour',now())-interval '1 hour'
  ), grupos AS (
    SELECT date_trunc('hour',fim) AS janela, fluxo, causa, min(fim) AS primeiro, max(fim) AS ultimo,
      count(*)::int AS total, (array_agg(id ORDER BY fim DESC,id DESC))[1] AS execucao
    FROM origem GROUP BY 1,2,3
  )
  INSERT INTO automacao_infra.ev99_incidente
    (janela,fluxo,causa,primeira_em,ultima_em,ocorrencias,execucao_id,notificacao)
  SELECT janela,fluxo,causa,primeiro,ultimo,total,execucao,
    CASE WHEN causa IN ('EV05_DESABILITADO','RESUMO_DESABILITADO','LIMITE_DIARIO_ATINGIDO',
        'CONTEXTO_INSUFICIENTE','CICLO_OBSOLETO') THEN 'NAO_CRITICO'
      WHEN ultimo<now()-interval '5 minutes' THEN 'SOMENTE_PAINEL'
      ELSE $2::text END
  FROM grupos
  ON CONFLICT (janela,fluxo,causa) DO UPDATE SET
    ocorrencias=greatest(ev99_incidente.ocorrencias,excluded.ocorrencias),
    ultima_em=greatest(ev99_incidente.ultima_em,excluded.ultima_em),
    execucao_id=CASE WHEN excluded.ultima_em>=ev99_incidente.ultima_em
      THEN excluded.execucao_id ELSE ev99_incidente.execucao_id END,
    notificacao=CASE WHEN excluded.notificacao='PENDENTE' AND excluded.ultima_em>ev99_incidente.ultima_em
      AND ev99_incidente.notificacao IN ('DESLIGADO','SEM_DESTINO_VALIDO','SOMENTE_PAINEL')
      THEN 'PENDENTE' ELSE ev99_incidente.notificacao END
  WHERE excluded.ultima_em>ev99_incidente.ultima_em OR excluded.ocorrencias>ev99_incidente.ocorrencias
`;

export class RuntimeAlertas {
  private readonly db: Pool;
  private readonly destino: URL | undefined;
  private readonly timer: NodeJS.Timeout;
  private atual: Promise<void> | undefined;
  private fechando = false;
  private readonly painel: string | undefined;
  private readonly instancia: string;

  constructor(banco: ConfiguracaoBanco, env: NodeJS.ProcessEnv, private readonly avisar: (codigo: string) => void) {
    this.destino = destinoDiscord(env.ALERTAS_AUTOMACAO_WEBHOOK_URL);
    const dominio = env.AUTOMACAO_PAINEL_DOMINIO;
    this.painel = dominio && /^[a-z0-9.-]+$/i.test(dominio) ? "https://" + dominio + "/painel/" : undefined;
    this.instancia = /^[a-z0-9_-]{1,80}$/i.test(env.SYNAPSE_TENANT_CODIGO ?? "") ?
      env.SYNAPSE_TENANT_CODIGO! : "Automacao";
    this.db = new Pool({ ...banco, max: 1, connectionTimeoutMillis: 3000, statement_timeout: 10000 });
    this.db.on("error", () => avisar("EV99_BANCO_INDISPONIVEL"));
    this.timer = setInterval(() => this.iniciar(), 60000);
    this.timer.unref();
    this.iniciar();
  }

  private iniciar() {
    this.atual ??= this.processar().catch(() => this.avisar("EV99_RODADA_FALHOU"))
      .finally(() => { this.atual = undefined; });
  }

  private async processar() {
    const { rows } = await this.db.query("SELECT valor FROM automacao_infra.prompt_conversa WHERE chave=$1", [chaveAlertasDiscord]);
    const ligado = rows[0]?.valor === "true";
    const estado = !ligado ? "DESLIGADO" : this.destino ? "PENDENTE" : "SEM_DESTINO_VALIDO";
    await this.db.query(consolidar, [fluxosMonitorados, estado]);
    await this.db.query(`UPDATE automacao_infra.ev99_incidente SET notificacao='INCERTO'
      WHERE notificacao='ENVIANDO' AND reserva_em < now()-interval '2 minutes'`);
    if (estado !== "PENDENTE") {
      await this.db.query("UPDATE automacao_infra.ev99_incidente SET notificacao=$1 WHERE notificacao='PENDENTE'", [estado]);
      return;
    }
    for (let i=0; i<3 && !this.fechando; i++) {
      const { rows: [incidente] } = await this.db.query<Incidente>(`WITH proximo AS (
        SELECT id FROM automacao_infra.ev99_incidente WHERE notificacao='PENDENTE'
          AND notificar_apos<=now() ORDER BY notificar_apos,id FOR UPDATE SKIP LOCKED LIMIT 1)
        UPDATE automacao_infra.ev99_incidente i SET notificacao='ENVIANDO',tentativas=i.tentativas+1,reserva_em=now()
        FROM proximo WHERE i.id=proximo.id RETURNING i.id,i.fluxo,i.causa,i.execucao_id,i.tentativas`);
      if (!incidente || !this.destino) break;
      const origem = idExecucaoOrigem(incidente.fluxo, incidente.execucao_id);
      const link = this.painel ? this.painel + "?execucao=" + encodeURIComponent(origem) : origem;
      const conteudo = [
        `**Alerta de automacao | ${this.instancia}**`,
        `Fluxo: ${incidente.fluxo}`, `Causa: ${incidente.causa}`,
        `Recuperacao: ${recuperacaoIncidente(incidente.causa)}`, `Execucao: ${link}`,
      ].join("\n");
      const resultado = await notificarDiscord(this.destino, conteudo, incidente.tentativas);
      await this.db.query(`UPDATE automacao_infra.ev99_incidente SET notificacao=$2,
        notificar_apos=now()+($3 * interval '1 second') WHERE id=$1 AND notificacao='ENVIANDO'`,
        [incidente.id, resultado.estado, resultado.aguardar]);
      if (resultado.estado === "PENDENTE") break;
    }
  }

  async fechar() {
    this.fechando = true;
    clearInterval(this.timer);
    await this.atual;
    await this.db.end();
  }
}
