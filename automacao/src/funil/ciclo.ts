import { createHash } from "node:crypto";
import { FalhaIntegracao } from "../followup/http.js";
import type { CandidatoFunil, ClassificadorFunil, CrmFunil, EtapaFunil, FonteFunil, MensagemFunil } from "./contratos.js";

export type CicloFunil =
  | { estado: "ANALISANDO" | "TERMINADO" }
  | { estado: "DECIDIDO"; etapaId: string; contextoHash: string; tentativasCrm: number };

export interface ControleCiclos {
  ler(c: CandidatoFunil): Promise<CicloFunil | null>;
  reservar(c: CandidatoFunil): Promise<boolean>;
  liberar(c: CandidatoFunil): Promise<void>;
  decidir(c: CandidatoFunil, etapaId: string, contextoHash: string): Promise<void>;
  contarTentativa(c: CandidatoFunil): Promise<void>;
  terminar(c: CandidatoFunil, resultado: string): Promise<void>;
}

const MAX_TENTATIVAS_CRM = 3;
export const pararRodada = (codigo: string) => /^JEV_(HTTP_(401|403|429|5\d\d)|CIRCUITO_ABERTO)$/.test(codigo);
export const falhaFunil = (codigo: string) => /^(JEV_|CRM_|FALHA_|CONFIG_)|^CICLO_RESERVADO$/.test(codigo);
const hash = (dados: unknown) => createHash("sha256").update(JSON.stringify(dados)).digest("hex");
// A lista de mensagens tem chaves em ordem fixa; nao depender da ordem do jsonb retornado pelo driver.
const corte = (c: CandidatoFunil, mensagens: readonly MensagemFunil[]) => hash([
  c.atendimentoId, c.etapaAtualId, c.ultimaIaId, c.ultimaIaEm,
  mensagens.map(m => [m.id, m.remetenteTipo, m.tipo, m.conteudo, m.enviadoEm]),
]);

function codigoFalha(origem: "JEV" | "CRM", erro: unknown) {
  if (erro instanceof FalhaIntegracao && erro.status) return origem + "_HTTP_" + erro.status;
  if (erro instanceof FalhaIntegracao && erro.codigo === "CIRCUITO_ABERTO") return origem + "_CIRCUITO_ABERTO";
  if (erro instanceof Error && erro.message === "LIMITE_CONTEXTO_JEV") return "JEV_LIMITE_CONTEXTO";
  return origem + "_FALHA";
}

export class ProcessarCicloFunil {
  constructor(private readonly fonte: FonteFunil, private readonly controle: ControleCiclos,
    private readonly crm: CrmFunil, private readonly ia: ClassificadorFunil) {}

  async executar(c: CandidatoFunil, etapas: readonly EtapaFunil[], inatividade: number): Promise<string> {
    const ciclo = await this.controle.ler(c);
    if (ciclo?.estado === "TERMINADO") return "CICLO_JA_PROCESSADO";
    // Uma reserva remanescente nao prova que o provedor deixou de receber a chamada.
    if (ciclo?.estado === "ANALISANDO") return "CICLO_RESERVADO";
    if (ciclo?.estado === "DECIDIDO") return this.aplicar(c, ciclo, etapas, inatividade);

    const mensagens = await this.fonte.contexto(c, inatividade);
    if (!mensagens) return "CONTEXTO_MUDOU";
    if (!await this.controle.reservar(c)) return "CICLO_JA_RESERVADO";
    let decisao;
    try { decisao = await this.ia.classificar(c.etapaAtualId, etapas, mensagens); }
    catch (erro) {
      const codigo = codigoFalha("JEV", erro);
      // Erros de credencial, limite de requisicoes ou circuito aberto nao consumiram uma decisao.
      if (/^JEV_(HTTP_(401|403|429)|CIRCUITO_ABERTO)$/.test(codigo)) {
        await this.controle.liberar(c);
        return codigo;
      }
      return this.terminar(c, codigo);
    }
    if (typeof decisao === "string") return this.terminar(c, decisao);
    if (decisao.etapaId === c.etapaAtualId) return this.terminar(c, "ETAPA_JA_ATUAL");
    if (!etapas.some(etapa => etapa.id === decisao.etapaId)) return this.terminar(c, "ETAPA_INVALIDA");
    const contextoHash = corte(c, mensagens);
    // Persistir a decisao antes do POST permite repetir so a gravacao, com a mesma chave.
    await this.controle.decidir(c, decisao.etapaId, contextoHash);
    return this.aplicar(c, { etapaId: decisao.etapaId, contextoHash, tentativasCrm: 0 }, etapas, inatividade);
  }

  private async aplicar(c: CandidatoFunil, decisao: Omit<Extract<CicloFunil, {estado: "DECIDIDO"}>, "estado">,
    etapas: readonly EtapaFunil[], inatividade: number) {
    const { etapaId, contextoHash, tentativasCrm } = decisao;
    if (etapaId === c.etapaAtualId) return this.terminar(c, "ETAPA_JA_APLICADA");
    if (tentativasCrm >= MAX_TENTATIVAS_CRM) return this.terminar(c, "CRM_FALHA_TENTATIVAS_ESGOTADAS");
    if (!etapas.some(etapa => etapa.id === etapaId)) return this.terminar(c, "ETAPA_INVALIDA");
    const vigente = await this.fonte.contexto(c, inatividade);
    if (!vigente || corte(c, vigente) !== contextoHash) return this.terminar(c, "CONTEXTO_MUDOU");
    const chave = "ev17-" + hash([c.leadId, c.entradaId, etapaId]);
    await this.controle.contarTentativa(c);
    let alterado: boolean;
    try { alterado = await this.crm.gravarEtapa(c.leadId, etapaId, chave); }
    catch (erro) {
      const codigo = codigoFalha("CRM", erro);
      const definitivo = erro instanceof FalhaIntegracao && erro.status !== undefined && [400, 404, 409, 422].includes(erro.status);
      return definitivo || tentativasCrm + 1 >= MAX_TENTATIVAS_CRM ? this.terminar(c, codigo) : codigo;
    }
    return this.terminar(c, alterado ? "ETAPA_ATUALIZADA_NO_CRM" : "ETAPA_JA_APLICADA");
  }

  private async terminar(c: CandidatoFunil, codigo: string) {
    await this.controle.terminar(c, codigo);
    return codigo;
  }
}
