/**
 * Controle da chamada (E236 §3.3, E239). A janela de ligação só fala com esta interface. As ações são
 * da central telefônica (FS PBX): o CRM pede e mostra o estado — mudo, espera, transferência e
 * gravação nunca são reimplementados no navegador.
 *
 * Duas implementações, ambas por `import()` dinâmico (`porta.ts`): a simulação local
 * (`demonstracao-chamada.ts`) e o softphone SIP do ramal do usuário (`sip/controle-real.ts`, E239).
 * Os membros marcados como opcionais só existem no controle real; a demonstração não os tem.
 */

export type DestinoDaChamada =
  | { tipo: "cliente"; nome: string; numero: string; leadId: string | null }
  | { tipo: "ramal"; nome: string; ramal: string };

export type ModoDeTransferencia = "direta" | "falar_antes";

/** Por que a chamada não aconteceu, quando não foi o destino que não atendeu. */
export type MotivoDaFalha =
  | "sem_microfone"
  | "linha_indisponivel"
  | "outra_aba"
  | "numero_invalido"
  | "central"
  | "rede";

/** O que a central avisa sobre a chamada em curso. */
export type EventoDaChamada =
  | { tipo: "conectada" }
  | { tipo: "nao_atendeu" }
  | { tipo: "encerrada_pelo_outro_lado" }
  | { tipo: "falhou"; motivo: MotivoDaFalha }
  | { tipo: "em_espera_remota"; ativa: boolean };

/** Situação do registro do ramal na central, que a janela mostra no cabeçalho. */
export type EstadoDaLinha =
  | "conectando"
  | "registrada"
  | "reconectando"
  | "outra_aba"
  | "falha_de_autenticacao"
  | "encerrada";

/** Aviso de ligação que chega ao ramal. */
export type AvisoDeChamadaRecebida =
  | { tipo: "tocando"; numero: string; nome: string | null }
  | { tipo: "cancelada" }
  | { tipo: "segunda_chamada"; numero: string };

export interface ControleDeChamada {
  readonly modo: "demonstracao" | "real";
  /** Ramal registrado por este controle (só o real; a demonstração usa o da fonte). */
  readonly ramal?: string;
  /**
   * `false` quando a transferência assistida ("Falar antes") não é segura neste controle e a janela
   * esconde a opção. Ausente = disponível (demonstração).
   */
  readonly transferenciaAssistida?: boolean;
  /** Começa a chamar. Os avisos da central chegam por `aoMudar` até a chamada terminar. */
  discar(destino: DestinoDaChamada, aoMudar: (evento: EventoDaChamada) => void): void;
  desligar(): void;
  definirMudo(ativo: boolean): void;
  definirEspera(ativa: boolean): void;
  enviarDtmf(tons: string): void;
  transferir(ramal: string, modo: ModoDeTransferencia): void;
  definirGravacao(ativa: boolean): void;

  /** Avisos de ligação recebida. Devolve a função que cancela a inscrição. */
  aoReceber?(ouvinte: (aviso: AvisoDeChamadaRecebida) => void): () => void;
  /** Atende a ligação que está tocando; os avisos seguintes chegam por `aoMudar`. */
  atender?(aoMudar: (evento: EventoDaChamada) => void): void;
  /** Recusa a ligação que está tocando. */
  recusar?(): void;
  /** Situação do registro. Devolve a função que cancela a inscrição; chama o ouvinte já com a atual. */
  aoMudarLinha?(ouvinte: (estado: EstadoDaLinha) => void): () => void;
  /** Derruba o registro e esquece a credencial (logout, aba fechada). */
  encerrar?(): void;
}
