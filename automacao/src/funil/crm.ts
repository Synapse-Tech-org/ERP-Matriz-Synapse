import { objeto, textoObrigatorio, type TransporteJson } from "../followup/http.js";
import type { CrmFunil, EtapaFunil, PoliticaFunil } from "./contratos.js";

export const SEM_MUDANCA = "__SEM_MUDANCA__";
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const INATIVIDADE_PADRAO = 5;

export function lerPoliticaFunil(dado: unknown): PoliticaFunil {
  const { parametros } = objeto(dado);
  if (!Array.isArray(parametros)) throw new Error("CONFIG_FUNIL_INVALIDA");
  const valores = new Map<unknown, unknown>(parametros.map(item => {
    const p = objeto(item);
    return [p.chave, p.valor];
  }));
  const flag = valores.get("funil.classificacao.habilitada");
  const habilitada = flag === true || flag === "true";
  if (!habilitada) return { habilitada, inatividadeMinutos: INATIVIDADE_PADRAO };

  const bruto = valores.get("funil.classificacao.inatividade_minutos") ?? INATIVIDADE_PADRAO;
  const inatividadeMinutos = typeof bruto === "number" || (typeof bruto === "string" && /^\d+$/.test(bruto))
    ? Number(bruto) : NaN;
  if (!Number.isInteger(inatividadeMinutos) || inatividadeMinutos < 1 || inatividadeMinutos > 1440)
    throw new Error("INATIVIDADE_FUNIL_INVALIDA");
  return { habilitada, inatividadeMinutos };
}

export function lerCatalogoFunil(dado: unknown): EtapaFunil[] {
  // A API da JEV aceita ate 255 opcoes, incluindo SEM_MUDANCA.
  if (!Array.isArray(dado) || dado.length > 254) throw new Error("CATALOGO_FUNIL_INVALIDO");
  const nomes = new Set<string>(), ids = new Set<string>();
  return dado.map(item => {
    const etapa = objeto(item);
    const id = textoObrigatorio(etapa.id), nome = textoObrigatorio(etapa.nome);
    const chave = nome.normalize("NFC").toLocaleLowerCase("pt-BR");
    if (!UUID.test(id) || typeof etapa.ordem !== "number" || !Number.isSafeInteger(etapa.ordem)
      || chave === SEM_MUDANCA.toLowerCase() || nomes.has(chave) || ids.has(id.toLowerCase()))
      throw new Error("CATALOGO_FUNIL_INVALIDO_OU_AMBIGUO");
    nomes.add(chave);
    ids.add(id.toLowerCase());
    // A descricao pertence a etapa, inclusive quando o nome do catalogo for editado.
    const bruto = etapa.descricao;
    if (bruto != null && (typeof bruto !== "string" || bruto.length > 1000))
      throw new Error("DESCRICAO_ETAPA_INVALIDA");
    const descricao = bruto?.trim();
    return { id, nome, ordem: etapa.ordem, resultado: textoObrigatorio(etapa.resultado),
      ...(descricao ? { descricao } : {}) };
  }).sort((a, b) => a.ordem - b.ordem);
}

export class ClienteCrmFunil implements CrmFunil {
  constructor(private readonly base: string, private readonly token: string, private readonly http: TransporteJson) {}

  private chamar(caminho: string, corpo?: unknown, chave?: string) {
    return this.http.chamar(this.base + "/internal/v1" + caminho, {
      "X-Synapse-Token": this.token, ...(chave ? { "Idempotency-Key": chave } : {}),
    }, corpo);
  }

  async politica() { return lerPoliticaFunil(await this.chamar("/automation-config")); }
  async catalogo() {
    return lerCatalogoFunil(await this.chamar("/etapas"));
  }
  async gravarEtapa(leadId: string, etapaId: string, chave: string) {
    const resposta = objeto(await this.chamar("/leads/" + leadId + "/etapa", { etapaId }, chave));
    if (resposta.leadId !== leadId || resposta.etapaId !== etapaId || typeof resposta.alterado !== "boolean")
      throw new Error("RESPOSTA_GRAVACAO_FUNIL_INVALIDA");
    return resposta.alterado;
  }
}
