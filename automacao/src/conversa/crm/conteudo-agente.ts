import { objeto, textoObrigatorio, type TransporteJson } from "../../followup/http.js";
import type { CatalogoFaq } from "../agente/faq.js";
import type { CadastroMensagem, CatalogoMensagensCrm } from "../mensagens-sistema.js";
import { diagnosticarHttp } from "../diagnostico-http.js";

/** Os endpoints do filho ja omitem os itens inativos. */
export class ConteudoAgenteCrm implements CatalogoFaq, CatalogoMensagensCrm {
  constructor(
    private readonly http: TransporteJson,
    private readonly base: string,
    private readonly token: string,
  ) {}

  private async listar(rota: string, etapa: "CRM_FAQ" | "CRM_MENSAGENS_SISTEMA") {
    const dados = await diagnosticarHttp(etapa, () => this.http.chamar(new URL(rota, this.base).href, {
      "X-Synapse-Token": this.token,
    }));
    if (!Array.isArray(dados)) throw new Error("CONTEUDO_CRM_CONTRATO_INVALIDO");
    return dados.map(objeto);
  }

  async listarAtivas() {
    const linhas = await this.listar("/internal/v1/faq/ativas","CRM_FAQ");
    return linhas.map(linha => ({
      pergunta: textoObrigatorio(linha.pergunta),
      resposta: textoObrigatorio(linha.resposta),
    }));
  }

  async consultar(evento: string): Promise<CadastroMensagem | null> {
    const linhas = await this.listar("/internal/v1/mensagens-sistema","CRM_MENSAGENS_SISTEMA");
    const mensagens = new Map<string, string>();
    for (const linha of linhas) {
      const chave = textoObrigatorio(linha.chave);
      if (mensagens.has(chave)) throw new Error("CHAVE_MENSAGEM_SISTEMA_DUPLICADA");
      textoObrigatorio(linha.texto);
      mensagens.set(chave, linha.texto as string); // Manter a formatacao salva no CRM.
    }
    const texto = mensagens.get(evento);
    return texto === undefined ? null : { ativa: true, texto };
  }
}
