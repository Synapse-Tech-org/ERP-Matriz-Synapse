import { createHash, randomUUID } from "node:crypto";
import type { Pool } from "pg";
import type { MensagemRecebida } from "./entrada.js";

export const LIMITE_ITENS_BUFFER = 12;
export const LIMITE_MIDIAS_BUFFER = 3;
const TAMANHO_MAXIMO_DO_ITEM = 16*1024;
export type LoteConversa = { id:string; escopo:string; itens:MensagemRecebida[] };

export class BufferConversaPostgres {
  constructor(private readonly banco:Pick<Pool,"query">,private readonly janela:number) {}

  private escopo(atendimento:string,m:MensagemRecebida) {
    return createHash("sha256").update(JSON.stringify([m.provedor,m.instancia,atendimento])).digest("hex");
  }

  async adicionar(atendimento:string,m:MensagemRecebida) {
    const item = JSON.stringify([m]);
    if (Buffer.byteLength(item)>TAMANHO_MAXIMO_DO_ITEM) throw new Error("BUFFER_ITEM_EXCEDE_LIMITE");
    // A janela reabre a cada mensagem, mas uma conversa continua nao pode adiar indefinidamente.
    const r = await this.banco.query(`INSERT INTO automacao_infra.buffer_conversa AS b
      (escopo,itens,inicio_em,executar_em)
      VALUES ($1,$2::jsonb,now(),now()+$3::int*interval '1 second')
      ON CONFLICT (escopo) DO UPDATE SET
        itens=b.itens||EXCLUDED.itens,
        inicio_em=coalesce(b.inicio_em,now()),
        executar_em=least(EXCLUDED.executar_em,coalesce(b.inicio_em,now())+interval '45 seconds')
      WHERE jsonb_array_length(b.itens)<$4`,
      [this.escopo(atendimento,m),item,this.janela,LIMITE_ITENS_BUFFER]);
    if (r.rowCount!==1) throw new Error("BUFFER_LIMITE_ATINGIDO");
  }

  async retirar():Promise<LoteConversa|null> {
    const id = randomUUID();
    // Lock, captura da fila e troca para um lote vazio acontecem no mesmo comando.
    const {rows} = await this.banco.query<LoteConversa>(`WITH pronto AS (
      SELECT escopo,itens FROM automacao_infra.buffer_conversa
      WHERE executar_em<=now() AND executar_em>=now()-interval '1 hour'
        AND (ocupado_ate IS NULL OR ocupado_ate<=now())
      ORDER BY executar_em,escopo LIMIT 1 FOR UPDATE SKIP LOCKED
    )
    UPDATE automacao_infra.buffer_conversa AS b SET
      lote_id=$1,ocupado_ate=now()+interval '10 minutes',itens='[]',inicio_em=NULL,executar_em=NULL
    FROM pronto WHERE b.escopo=pronto.escopo RETURNING b.lote_id AS id,b.escopo,pronto.itens`,[id]);
    return rows[0] ?? null;
  }

  async vigente(lote:LoteConversa,atendimento:string,m:MensagemRecebida) {
    if (this.escopo(atendimento,m)!==lote.escopo) return false;
    const r = await this.banco.query(`SELECT 1 FROM automacao_infra.buffer_conversa
      WHERE escopo=$1 AND lote_id=$2 AND ocupado_ate>now()`,[lote.escopo,lote.id]);
    return r.rowCount===1;
  }

  async concluir(lote:LoteConversa) {
    // Entradas recebidas durante a resposta ficam na fila do proximo lote.
    await this.banco.query(`UPDATE automacao_infra.buffer_conversa SET lote_id=NULL,ocupado_ate=NULL
      WHERE escopo=$1 AND lote_id=$2`,[lote.escopo,lote.id]);
  }

  async cancelar(atendimento:string,m:MensagemRecebida) {
    await this.banco.query("DELETE FROM automacao_infra.buffer_conversa WHERE escopo=$1",[this.escopo(atendimento,m)]);
  }

  async limpar() {
    // Nunca repetir lotes abandonados: nao sabemos se o provedor aceitou a resposta.
    await this.banco.query(`DELETE FROM automacao_infra.buffer_conversa
      WHERE (executar_em IS NULL OR executar_em<now()-interval '1 hour')
        AND (ocupado_ate IS NULL OR ocupado_ate<=now())`);
  }
}
