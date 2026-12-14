import { createHash } from "node:crypto";
import type { Pool } from "pg";

const chaveOpcao = (id: string) => createHash("sha256").update(id).digest("hex");

export class InformacoesChatbotPendentes {
  constructor(private readonly banco: Pick<Pool,"query">) {}

  async guardar(atendimento: string, opcoes: readonly {id: string}[], conteudo: string) {
    await this.banco.query(`INSERT INTO automacao_infra.informacoes_chatbot_pendentes
      (atendimento_id,opcoes,conteudo,expira_em) VALUES ($1,$2,$3,now()+interval '30 minutes')
      ON CONFLICT (atendimento_id) DO UPDATE SET
        opcoes=EXCLUDED.opcoes,conteudo=EXCLUDED.conteudo,expira_em=EXCLUDED.expira_em`,
      [atendimento,opcoes.map(({id}) => chaveOpcao(id)),conteudo]);
  }

  async retirar(atendimento: string, opcao: string) {
    const {rows} = await this.banco.query<{conteudo:string}>(`DELETE FROM automacao_infra.informacoes_chatbot_pendentes
      WHERE atendimento_id=$1 AND $2=ANY(opcoes) AND expira_em>now() RETURNING conteudo`,
      [atendimento,chaveOpcao(opcao)]);
    return rows[0]?.conteudo;
  }

  async limpar(atendimento: string) {
    await this.banco.query("DELETE FROM automacao_infra.informacoes_chatbot_pendentes WHERE atendimento_id=$1",[atendimento]);
  }

  async expirar() {
    await this.banco.query("DELETE FROM automacao_infra.informacoes_chatbot_pendentes WHERE expira_em<=now()");
  }
}
