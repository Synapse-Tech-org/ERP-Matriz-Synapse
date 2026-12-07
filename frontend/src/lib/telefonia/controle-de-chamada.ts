/**
 * Controle da chamada (E236 §3.3). A janela de ligação só fala com esta interface. As ações são
 * da central telefônica (FS PBX, equipe do Elton): o CRM pede e mostra o estado — mudo, espera,
 * transferência e gravação nunca são reimplementados no navegador.
 *
 * CONTRATO PROVISÓRIO, SUJEITO AO BACKEND. A única implementação agora é a simulação local
 * (`demonstracao-chamada.ts`): sem rede, sem SIP/WebRTC e sem dependência nova.
 */

export type DestinoDaChamada =
  | { tipo: "cliente"; nome: string; numero: string; leadId: string | null }
  | { tipo: "ramal"; nome: string; ramal: string };

export type ModoDeTransferencia = "direta" | "falar_antes";

/** O que a central avisa sobre a chamada em curso. */
export type EventoDaChamada =
  | { tipo: "conectada" }
  | { tipo: "nao_atendeu" };

export interface ControleDeChamada {
  readonly modo: "demonstracao" | "real";
  /** Começa a chamar. Os avisos da central chegam por `aoMudar` até a chamada terminar. */
  discar(destino: DestinoDaChamada, aoMudar: (evento: EventoDaChamada) => void): void;
  desligar(): void;
  definirMudo(ativo: boolean): void;
  definirEspera(ativa: boolean): void;
  enviarDtmf(tons: string): void;
  transferir(ramal: string, modo: ModoDeTransferencia): void;
  definirGravacao(ativa: boolean): void;
}
