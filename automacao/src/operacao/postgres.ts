import { Pool } from "pg";
import type { ConfiguracaoBanco } from "./configuracao.js";
import type {
  DetalheExecucao,
  EstadoBanco,
  ExecucaoResumo,
  FiltroExecucoes,
  PaginaExecucoes,
  RepositorioExecucoes,
} from "./contratos.js";
import { aplicarMigracoes } from "./migracoes.js";
import { lerEtapas } from "./etapas.js";
import { motivoSeguro } from "./diagnostico-followup.js";
import { lerDecisoesConversa } from "../conversa/decisoes.js";
import { lerDiagnosticoTurno } from "../conversa/diagnostico-turno.js";
import { ehCodigoMidia } from "../conversa/agrupar-mensagens.js";
import { lerDescartes } from "../conversa/descartes.js";
import { falhaFunil } from "../funil/ciclo.js";
import { conjuntoChavesRegraPrompt } from "../conversa/agente/regras-prompt.js";
import { idExecucaoOrigem, recuperacaoIncidente } from "./incidentes.js";

export class RepositorioExecucoesPostgres implements RepositorioExecucoes {
  private readonly pool: Pool;
  private atual: EstadoBanco = "BANCO_INDISPONIVEL";
  private colunas = new Map<string, Set<string>>();
  private readonly schema: string;

  constructor(config: ConfiguracaoBanco) {
    this.schema = '"' + config.schema + '"';
    this.pool = new Pool({
      ...config,
      connectionTimeoutMillis: 2000,
      idleTimeoutMillis: 10000,
      statement_timeout: 4000,
      query_timeout: 5000,
    });
    this.pool.on("error", () => {
      this.atual = "BANCO_INDISPONIVEL";
    });
  }
  estado(): EstadoBanco {
    return this.atual;
  }
  async listarPrompts() {
    const r = await this.pool.query<{chave:string;valor:string}>(
      "SELECT chave,coalesce(valor,'') AS valor FROM automacao_infra.prompt_conversa ORDER BY chave");
    return r.rows;
  }
  async salvarPrompt(chave:string, valor:string, usuario:string) {
    const emBranco = !valor.trim();
    // Para regras provisionadas, NULL registra que o usuario optou por nao injetar o texto.
    if (emBranco && !conjuntoChavesRegraPrompt.has(chave)) {
      await this.pool.query("DELETE FROM automacao_infra.prompt_conversa WHERE chave=$1",[chave]);
      return;
    }
    await this.pool.query(`INSERT INTO automacao_infra.prompt_conversa(chave,valor,atualizado_por)
      VALUES ($1,$2,$3) ON CONFLICT(chave) DO UPDATE SET valor=EXCLUDED.valor,
      atualizado_por=EXCLUDED.atualizado_por, atualizado_em=now()`,[chave,emBranco ? null : valor,usuario]);
  }
  async preparar(): Promise<void> {
    try {
      const marker = await this.pool.query(
        "SELECT versao FROM automacao_infra.provisionamento WHERE id=1",
      );
      if (marker.rows[0]?.versao !== 1)
        throw new Error("MARCADOR_INCOMPATIVEL");
      const columns = await this.pool.query<{
        table_name: string;
        column_name: string;
      }>(
        "SELECT table_name,column_name FROM information_schema.columns WHERE table_schema=$1 AND table_name=ANY($2::text[])",
        [
          this.schema.slice(1, -1),
          ["execution_entity", "execution_data", "workflow_entity"],
        ],
      );
      this.colunas.clear();
      for (const c of columns.rows) {
        const set = this.colunas.get(c.table_name) || new Set<string>();
        set.add(c.column_name);
        this.colunas.set(c.table_name, set);
      }
      if (
        !["id", "status", "startedAt", "stoppedAt"].every((c) =>
          this.tem("execution_entity", c),
        )
      ) {
        this.atual = "ESTRUTURA_INCOMPATIVEL";
        throw new Error("ESTRUTURA_N8N_NAO_SUPORTADA");
      }
      await aplicarMigracoes(this.pool);
      this.atual = "PRONTO";
    } catch (error) {
      const code = (error as { code?: string }).code;
      if (code === "42P01" || code === "42703")
        this.atual = "ESTRUTURA_INCOMPATIVEL";
      else if (this.atual !== "ESTRUTURA_INCOMPATIVEL")
        this.atual = "BANCO_INDISPONIVEL";
      throw new Error("BANCO_AUTOMACAO_NAO_PRONTO");
    }
  }
  private tem(tabela: string, coluna: string): boolean {
    return this.colunas.get(tabela)?.has(coluna) === true;
  }
  private selecao(): { campos: string; join: string } {
    const workflow = this.tem("execution_entity", "workflowId");
    const nome =
      workflow &&
      this.tem("workflow_entity", "id") &&
      this.tem("workflow_entity", "name");
    return {
      campos: `e.id::text AS id, ${workflow ? 'e."workflowId"::text' : "NULL::text"} AS "fluxoId", ${nome ? "w.name" : "NULL::text"} AS "fluxoNome", e.status, e."startedAt" AS "iniciadoEm", e."stoppedAt" AS "finalizadoEm", ${this.tem("execution_entity", "mode") ? "e.mode" : "NULL::text"} AS modo`,
      join: nome
        ? ` LEFT JOIN ${this.schema}.workflow_entity w ON w.id=e."workflowId"`
        : "",
    };
  }
  private pronto(): void {
    if (this.atual !== "PRONTO") throw new Error("BANCO_AUTOMACAO_NAO_PRONTO");
  }
  private execucoes(incluirAlertas = false): string {
    const s = this.selecao();
    // Preserva a leitura do clone n8n. As rodadas TS possuem formato proprio,
    // sem simular serializacao interna de nodes ou depender da versao do n8n.
    return `SELECT ${s.campos} FROM ${this.schema}.execution_entity e${s.join}
      UNION ALL SELECT (CASE fluxo WHEN 'mensagens-sistematicas' THEN 'ms_' WHEN 'conversa-agente' THEN 'ia_'
        WHEN 'resumo-manual' THEN 'ev_'
        WHEN 'classificacao-funil' THEN 'fn_' ELSE 'fu_' END)||id::text,fluxo,
        CASE fluxo WHEN 'mensagens-sistematicas' THEN 'Mensagens sistematicas' WHEN 'conversa-agente' THEN 'Conversa IA'
        WHEN 'resumo-manual' THEN 'Resumo e ficha do cliente'
        WHEN 'classificacao-funil' THEN 'Classifica\u00e7\u00e3o do funil' ELSE 'Follow-up TypeScript' END,
        status,iniciado_em,finalizado_em,CASE WHEN fluxo IN ('conversa-agente','resumo-manual') THEN 'webhook' ELSE 'schedule' END FROM automacao_infra.followup_rodada
      ${incluirAlertas ? `UNION ALL SELECT 'al_'||id::text,'alertas-operacionais','Alertas operacionais',
        'error',primeira_em,ultima_em,'schedule' FROM automacao_infra.ev99_incidente` : ""}`;
  }
  async resumo(): Promise<{
    total: number;
    sucesso: number;
    falhas: number;
    emExecucao: number;
  }> {
    this.pronto();
    const r = await this.pool.query<{
      total: string;
      sucesso: string;
      falhas: string;
      emExecucao: string;
    }>(
      `SELECT count(*) AS total,count(*) FILTER (WHERE status='success') AS sucesso,count(*) FILTER (WHERE status IN ('error','crashed')) AS falhas,count(*) FILTER (WHERE status IN ('new','running','waiting')) AS "emExecucao" FROM (${this.execucoes()}) e`,
    );
    const x = r.rows[0];
    if (!x) throw new Error("RESUMO_INDISPONIVEL");
    return {
      total: Number(x.total),
      sucesso: Number(x.sucesso),
      falhas: Number(x.falhas),
      emExecucao: Number(x.emExecucao),
    };
  }
  async listar(filtro: FiltroExecucoes): Promise<PaginaExecucoes> {
    this.pronto();
    const values: (string | number)[] = [];
    const condicoes: string[] = [];
    // Ambos os filtros sao parametrizados e usados no total e na pagina.
    if (filtro.status) {
      values.push(filtro.status);
      condicoes.push(`e.status=$${values.length}`);
    }
    if (filtro.fluxoId) {
      values.push(filtro.fluxoId);
      condicoes.push(`e."fluxoId"=$${values.length}`);
    }
    const where = condicoes.length ? " WHERE " + condicoes.join(" AND ") : "";
    const fonte = this.execucoes(filtro.fluxoId === "alertas-operacionais");
    const count = await this.pool.query<{ total: string }>(
      `SELECT count(*) AS total FROM (${fonte}) e${where}`,
      values,
    );
    const r = await this.pool.query<ExecucaoResumo>(
      `SELECT e.* FROM (${fonte}) e${where} ORDER BY e."iniciadoEm" DESC NULLS LAST,e.id DESC LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
      [...values, filtro.tamanho, filtro.pagina * filtro.tamanho],
    );
    return {
      itens: r.rows,
      pagina: filtro.pagina,
      tamanho: filtro.tamanho,
      total: Number(count.rows[0]?.total || 0),
    };
  }
  async detalhar(id: string): Promise<DetalheExecucao | null> {
    this.pronto();
    if (/^al_[a-f0-9-]{36}$/i.test(id)) {
      const { rows: [r] } = await this.pool.query(
        "SELECT fluxo,causa,primeira_em,ultima_em,ocorrencias,execucao_id,notificacao,tentativas FROM automacao_infra.ev99_incidente WHERE id=$1",
        [id.slice(3)]);
      if (!r) return null;
      return { id, fluxoId: "alertas-operacionais", fluxoNome: "Alertas operacionais", status: "error",
        iniciadoEm: r.primeira_em.toISOString(), finalizadoEm: r.ultima_em.toISOString(),
        modo: "schedule", detalhesDisponiveis: true, etapas: [
          { nome: `${r.causa} (${r.ocorrencias})`, status: "erro", duracaoMs: 0, tentativas: 1 },
          { nome: `Origem: ${r.fluxo} / ${idExecucaoOrigem(r.fluxo,r.execucao_id)}`, status: "sucesso", duracaoMs: 0, tentativas: 1 },
          { nome: recuperacaoIncidente(r.causa), status: "sucesso", duracaoMs: 0, tentativas: 1 },
          { nome: "DISCORD_" + r.notificacao, status: ["RECUSADO","INCERTO","SEM_DESTINO_VALIDO"].includes(r.notificacao)
            ? "erro" : "sucesso", duracaoMs: 0, tentativas: r.tentativas },
        ] };
    }
    if (/^fu_[a-f0-9-]{36}$/i.test(id)) return this.detalharFollowup(id);
    if (/^ia_[a-f0-9-]{36}$/i.test(id)) {
      const {rows:[r]} = await this.pool.query("SELECT status,iniciado_em,finalizado_em,motivo,resultados FROM automacao_infra.followup_rodada WHERE fluxo='conversa-agente' AND id=$1", [id.slice(3)]);
      if (!r) return null;
      const diagnosticoTurno = lerDiagnosticoTurno(r.resultados?.diagnosticoTurno,true,true);
      return { id, fluxoId:"conversa-agente", fluxoNome:"Conversa IA", status:r.status, modo:"webhook",
        iniciadoEm:r.iniciado_em.toISOString(), finalizadoEm:r.finalizado_em?.toISOString() ?? null, detalhesDisponiveis:true,
        ...(diagnosticoTurno.length ? { diagnosticoTurno } : {}),
        etapas:[
          ...lerDescartes(r.resultados?.descartes).map(({motivo,quantidade}) => ({
            nome:motivo+" ("+quantidade+")", status:"sucesso" as const, tentativas:1, duracaoMs:0,
          })),
          ...lerDecisoesConversa(r.resultados?.decisoes).map(nome => ({
            nome, status:ehCodigoMidia(nome) && nome!=="MIDIA_PROCESSADA" ? "erro" as const : "sucesso" as const,
            tentativas:1, duracaoMs:0,
          })),
          ...(r.motivo && r.finalizado_em ? [{ nome:r.motivo, status:r.status==="error"?"erro" as const:"sucesso" as const,
            tentativas:1, duracaoMs:r.finalizado_em.getTime()-r.iniciado_em.getTime() }] : []),
        ] };
    }
    if (/^ev_[a-f0-9-]{36}$/i.test(id)) {
      const { rows: [r] } = await this.pool.query("SELECT status,iniciado_em,finalizado_em,resultados FROM automacao_infra.followup_rodada WHERE fluxo='resumo-manual' AND id=$1", [id.slice(3)]);
      if (!r) return null;
      return { id, fluxoId: "resumo-manual", fluxoNome: "Resumo e ficha do cliente", status: r.status,
        iniciadoEm: r.iniciado_em.toISOString(), finalizadoEm: r.finalizado_em?.toISOString() ?? null,
        modo: "webhook", detalhesDisponiveis: true,
        etapas: Object.keys(r.resultados ?? {}).map(nome => ({ nome, duracaoMs: 0, tentativas: 1,
          status: nome.startsWith("FALHA") ? "erro" : "sucesso" })) };
    }
    if (/^fn_[a-f0-9-]{36}$/i.test(id)) {
      const { rows: [r] } = await this.pool.query("SELECT status,iniciado_em AS inicio,finalizado_em AS fim,resultados FROM automacao_infra.followup_rodada WHERE fluxo='classificacao-funil' AND id=$1", [id.slice(3)]);
      if (!r) return null;
      return { id, fluxoId: "classificacao-funil", fluxoNome: "Classifica\u00e7\u00e3o do funil", status: r.status,
        iniciadoEm: r.inicio.toISOString(), finalizadoEm: r.fim?.toISOString() ?? null, modo: "schedule", detalhesDisponiveis: true,
        etapas: Object.entries(r.resultados).map(([codigo, n]) => ({ nome: codigo + " (" + n + ")", duracaoMs: 0, tentativas: 1,
          status: falhaFunil(codigo) ? "erro" : "sucesso" })) };
    }
    if (/^ms_[a-f0-9-]{36}$/i.test(id)) {
      const { rows: [r] } = await this.pool.query("SELECT status,iniciado_em AS inicio,finalizado_em AS fim,resultados FROM automacao_infra.followup_rodada WHERE fluxo='mensagens-sistematicas' AND id=$1", [id.slice(3)]);
      if (!r) return null;
      const envios = await this.pool.query("SELECT atendimento_id AS atendimento,status AS estado,provedor_id,crm_id,chave_envio AS chave,enviado_em FROM public.ev07_envios_automaticos WHERE rodada_id=$1 ORDER BY id LIMIT 200", [id.slice(3)]);
      return { id, fluxoId: "mensagens-sistematicas", fluxoNome: "Mensagens sistematicas", status:r.status,
        iniciadoEm:r.inicio.toISOString(), finalizadoEm:r.fim?.toISOString() ?? null, modo:"schedule", detalhesDisponiveis:true,
        etapas:Object.entries(r.resultados).map(([nome,n]) => ({ nome: nome+" ("+n+")", duracaoMs:0,tentativas:1,
          status:/FALHA|INCERTO|PENDENTE/.test(nome)?"erro":"sucesso" })),
        atendimentos:envios.rows.map(e=>({ atendimentoId:e.atendimento,resultado:e.estado, duracaoMs:0,
          comprovanteId:e.chave,statusEnvio:e.estado,provedorId:e.provedor_id,crmMensagemId:e.crm_id,motivo:null,enviadoEm:e.enviado_em?.toISOString() ?? null })) };
    }
    const s = this.selecao();
    const r = await this.pool.query<ExecucaoResumo>(
      `SELECT ${s.campos} FROM ${this.schema}.execution_entity e${s.join} WHERE e.id::text=$1`,
      [id],
    );
    const execucao = r.rows[0];
    if (!execucao) return null;
    let etapas: DetalheExecucao["etapas"] | undefined;
    if (
      this.tem("execution_data", "executionId") &&
      this.tem("execution_data", "data")
    ) {
      // Limite antes de transferir o payload. Dados brutos nunca saem da API.
      const d = await this.pool.query<{ data: string | null }>(
        `SELECT CASE WHEN octet_length(data::text)<=$2 THEN data::text ELSE NULL END AS data FROM ${this.schema}.execution_data WHERE "executionId"::text=$1`,
        [id, 1048576],
      );
      if (d.rows[0]?.data) etapas = lerEtapas(d.rows[0].data);
    }
    return {
      ...execucao,
      etapas: etapas || [],
      detalhesDisponiveis: etapas !== undefined,
    };
  }
  async fechar(): Promise<void> {
    await this.pool.end();
  }
  private async detalharFollowup(id: string): Promise<DetalheExecucao | null> {
    const r = await this.pool.query(
      `SELECT id,status,iniciado_em,finalizado_em,padroes_utilizados,motivo,resultados
      FROM automacao_infra.followup_rodada WHERE fluxo='followup-typescript' AND id=$1`,
      [id.slice(3)],
    );
    const rodada = r.rows[0];
    if (!rodada) return null;
    const passos = await this.pool.query(
      `SELECT resultado,count(*)::int AS quantidade,sum(duracao_ms)::int AS duracao
      FROM automacao_infra.followup_etapa WHERE rodada_id=$1 GROUP BY resultado ORDER BY resultado`,
      [id.slice(3)],
    );
    // Limita a transferencia sem esconder o total. Nao consulta nome ou texto
    // da mensagem no CRM. O comprovante pertence a este atendimento/rodada.
    const atendimentos = await this.pool.query(
      `SELECT e.atendimento_id::text,e.resultado,e.duracao_ms,
        (count(*) OVER())::int AS total,
        f.id::text AS comprovante_id,f.status AS status_envio,
        f.whatsapp_message_id,f.crm_mensagem_id,f.motivo_operacional,f.enviado_em
      FROM automacao_infra.followup_etapa e
      LEFT JOIN LATERAL (
        SELECT id,status,whatsapp_message_id,crm_mensagem_id,motivo_operacional,enviado_em
        FROM public.follow_ups_temporary
        WHERE execucao_id=$1::text AND crm_atendimento_id=e.atendimento_id::text
        ORDER BY id DESC LIMIT 1
      ) f ON true
      WHERE e.rodada_id=$1::uuid
      ORDER BY e.atendimento_id LIMIT 200`,
      [id.slice(3)],
    );
    const etapas: DetalheExecucao["etapas"] = passos.rows.map((p) => ({
      nome: `${p.resultado} (${p.quantidade})`,
      duracaoMs: p.duracao,
      tentativas: 1,
      status: /FALHA|INCERTO|PENDENTE/.test(p.resultado) ? "erro" : "sucesso",
    }));
    for (const codigo of ["FOLLOWUPS_CANCELADOS_FIM_EXPEDIENTE", "LIMPEZA_SEM_EXPEDIENTE"]) {
      const total = rodada.resultados?.[codigo];
      if (Number.isSafeInteger(total))
        etapas.unshift({ nome: `${codigo} (${total})`, status: "sucesso", duracaoMs: 0, tentativas: 1 });
    }
    if (rodada.motivo)
      etapas.push({
        nome: rodada.motivo,
        status: "erro",
        duracaoMs: 0,
        tentativas: 1,
      });
    for (const chave of rodada.padroes_utilizados)
      etapas.push({
        nome: "PADRAO_UTILIZADO: " + chave,
        status: "sucesso",
        duracaoMs: 0,
        tentativas: 1,
      });
    return {
      id,
      fluxoId: "followup-typescript",
      fluxoNome: "Follow-up TypeScript",
      status: rodada.status,
      iniciadoEm: rodada.iniciado_em.toISOString(),
      finalizadoEm: rodada.finalizado_em?.toISOString() || null,
      modo: "schedule",
      etapas,
      detalhesDisponiveis: true,
      totalAtendimentos: Number(atendimentos.rows[0]?.total || 0),
      atendimentos: atendimentos.rows.map((a) => ({
        atendimentoId: a.atendimento_id,
        resultado: a.resultado,
        duracaoMs: a.duracao_ms,
        comprovanteId: a.comprovante_id,
        statusEnvio: a.status_envio,
        provedorId: a.whatsapp_message_id,
        crmMensagemId: a.crm_mensagem_id,
        motivo: motivoSeguro(a.motivo_operacional),
        enviadoEm: a.enviado_em?.toISOString() || null,
      })),
    };
  }
}
