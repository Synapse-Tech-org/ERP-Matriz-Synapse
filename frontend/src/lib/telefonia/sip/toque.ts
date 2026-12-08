/**
 * Toque de ligação recebida, gerado no navegador (Web Audio): sem arquivo de áudio novo. Cadência de
 * 1 s tocando e 4 s em silêncio, em 425 Hz, o tom de chamada da telefonia brasileira.
 */
export interface Toque {
  tocar(): void;
  parar(): void;
}

const FREQUENCIA_HZ = 425;
const DURACAO_DO_TOQUE_S = 1;
const CICLO_MS = 5_000;
const VOLUME = 0.15;

type ConstrutorDeContexto = new () => AudioContext;

function contextoDoNavegador(): ConstrutorDeContexto | undefined {
  if (typeof window === "undefined") return undefined;
  const janela = window as Window & { webkitAudioContext?: ConstrutorDeContexto };
  return window.AudioContext ?? janela.webkitAudioContext;
}

export function criarToque(Contexto: ConstrutorDeContexto | undefined = contextoDoNavegador()): Toque {
  let contexto: AudioContext | null = null;
  let ciclo: ReturnType<typeof setInterval> | null = null;

  function bip() {
    if (!contexto) return;
    const oscilador = contexto.createOscillator();
    const ganho = contexto.createGain();
    oscilador.frequency.value = FREQUENCIA_HZ;
    ganho.gain.value = VOLUME;
    oscilador.connect(ganho).connect(contexto.destination);
    oscilador.start();
    oscilador.stop(contexto.currentTime + DURACAO_DO_TOQUE_S);
  }

  return {
    tocar() {
      if (ciclo || !Contexto) return;
      try {
        contexto = new Contexto();
        void contexto.resume().catch(() => undefined);
      } catch {
        // Sem áudio liberado pelo navegador (política de autoplay): a janela aberta e o aviso visual bastam.
        contexto = null;
        return;
      }
      bip();
      ciclo = setInterval(bip, CICLO_MS);
    },
    parar() {
      if (ciclo) clearInterval(ciclo);
      ciclo = null;
      void contexto?.close().catch(() => undefined);
      contexto = null;
    },
  };
}
