/**
 * CONTROLE DE CHAMADA DE DEMONSTRAÇÃO (E236 §3.3). Simula a central só no navegador: chamando →
 * conectada → encerrada, e "não atendeu" para ramal offline. Sem rede, sem SIP/WebRTC, sem
 * dependência nova e sem gravar nada no banco: a ligação encerrada entra só na memória da fonte de
 * demonstração, para aparecer em "Chamadas e gravações" na mesma sessão. Carregado por
 * `import()` dinâmico (porta.ts), com a flag `telefonia` ligada.
 */
import type { ControleDeChamada, DestinoDaChamada, EventoDaChamada } from "./controle-de-chamada";
import { EQUIPE_DA_DEMONSTRACAO, registrarLigacaoDaSessao } from "./demonstracao";

/** Quanto o destino "toca" antes de atender, como no mockup (2,6 s). */
export const TEMPO_PARA_ATENDER_MS = 2_600;
/** Ramal offline: a central desiste depois deste tempo. */
export const TEMPO_PARA_DESISTIR_MS = 6_000;

interface ChamadaEmCurso {
  destino: DestinoDaChamada;
  inicio: number;
  conectadaEm: number | null;
  gravouAlgumaVez: boolean;
  temporizador: ReturnType<typeof setTimeout> | null;
}

export function criarControleDeDemonstracao(relogio: () => number = () => Date.now()): ControleDeChamada {
  let emCurso: ChamadaEmCurso | null = null;
  let gravando = false;

  function encerrar(transferidaPara: { ramal: string; nome: string } | null) {
    const chamada = emCurso;
    if (!chamada) return;
    if (chamada.temporizador) clearTimeout(chamada.temporizador);
    emCurso = null;
    const agora = relogio();
    const atendida = chamada.conectadaEm !== null;
    registrarLigacaoDaSessao({
      destino: chamada.destino,
      inicio: new Date(chamada.inicio),
      esperaSegundos: Math.round(((chamada.conectadaEm ?? agora) - chamada.inicio) / 1000),
      duracaoSegundos: chamada.conectadaEm !== null ? Math.round((agora - chamada.conectadaEm) / 1000) : 0,
      atendida,
      gravada: chamada.gravouAlgumaVez,
      transferidaPara,
    });
  }

  return {
    modo: "demonstracao",
    discar(destino, aoMudar: (evento: EventoDaChamada) => void) {
      if (emCurso) encerrar(null);
      const offline = destino.tipo === "ramal"
        && EQUIPE_DA_DEMONSTRACAO.some((membro) => membro.ramal === destino.ramal && membro.situacao === "offline");
      const chamada: ChamadaEmCurso = { destino, inicio: relogio(), conectadaEm: null, gravouAlgumaVez: false, temporizador: null };
      emCurso = chamada;
      chamada.temporizador = setTimeout(() => {
        if (emCurso !== chamada) return;
        chamada.temporizador = null;
        if (offline) {
          encerrar(null);
          aoMudar({ tipo: "nao_atendeu" });
          return;
        }
        chamada.conectadaEm = relogio();
        chamada.gravouAlgumaVez = gravando;
        aoMudar({ tipo: "conectada" });
      }, offline ? TEMPO_PARA_DESISTIR_MS : TEMPO_PARA_ATENDER_MS);
    },
    desligar() {
      encerrar(null);
    },
    definirMudo() {
      // A central é quem corta o áudio; na demonstração não há áudio.
    },
    definirEspera() {
      // Música de espera fica fora desta etapa; espera se comporta como o mudo.
    },
    enviarDtmf() {
      // Sem central não há para onde mandar os tons.
    },
    transferir(ramal, modo) {
      if (modo !== "direta" || !emCurso) return;
      const membro = EQUIPE_DA_DEMONSTRACAO.find((item) => item.ramal === ramal);
      encerrar({ ramal, nome: membro?.nome ?? ramal });
    },
    definirGravacao(ativa) {
      gravando = ativa;
      if (ativa && emCurso?.conectadaEm != null) emCurso.gravouAlgumaVez = true;
    },
  };
}
