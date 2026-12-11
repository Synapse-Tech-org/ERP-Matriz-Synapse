"use client";

import { useEffect, useState, type CSSProperties, type KeyboardEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { preencher } from "@/components/telefonia/apoio";
import { alvoEscolhido, podeLigarPara, useJanelaDeLigacao } from "@/lib/telefonia/janela-de-ligacao";
import { motivoDaIndisponibilidade, useControleDeChamada, useSoftphoneReal } from "@/lib/telefonia/use-controle-de-chamada";
import { calcularDeslocamento, DISTANCIA_DA_BORDA, type Deslocamento } from "@/lib/telefonia/reservar-espaco";
import {
  CHAVES_TELEFONIA,
  useEquipeDaTelefonia,
  useFonteDeTelefonia,
  useRecentesDaTelefonia,
  useSoftphone,
} from "@/lib/telefonia/use-telefonia";

import { BotaoIcone, ehTeclaDeDiscagem, estilos, useTextosDaJanela } from "./partes";
import { BarraMinimizada, TelaChamada } from "./tela-chamada";
import { TelaDiscar } from "./tela-discar";
import { TelaFim } from "./tela-fim";

const LARGURA_DA_JANELA = 380;
const UM_SEGUNDO_MS = 1_000;

/** Segundos desde que a ligação foi atendida, contados no navegador enquanto ela durar. */
function useSegundosDeConversa(conectadaEm: number | null): number {
  const [agora, setAgora] = useState(() => Date.now());
  useEffect(() => {
    if (conectadaEm === null) return;
    const id = setInterval(() => setAgora(Date.now()), UM_SEGUNDO_MS);
    return () => clearInterval(id);
  }, [conectadaEm]);
  return conectadaEm === null ? 0 : Math.max(0, Math.floor((agora - conectadaEm) / UM_SEGUNDO_MS));
}

/** Sobe acima do composer e da barra inferior, e recua da ficha do lead, conforme o que estiver na tela. */
function useDeslocamentoDaJanela(): Deslocamento {
  const obstaculos = useJanelaDeLigacao((estado) => estado.obstaculos);
  const [deslocamento, setDeslocamento] = useState<Deslocamento>({ direita: DISTANCIA_DA_BORDA, baixo: DISTANCIA_DA_BORDA });
  useEffect(() => {
    function medir() {
      const medidos = obstaculos.map(({ elemento, lado }) => ({ lado, retangulo: elemento.getBoundingClientRect() }));
      const novo = calcularDeslocamento(medidos, { largura: window.innerWidth, altura: window.innerHeight }, LARGURA_DA_JANELA);
      setDeslocamento((atual) => (atual.direita === novo.direita && atual.baixo === novo.baixo ? atual : novo));
    }
    const quadro = requestAnimationFrame(medir);
    const observador = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(medir);
    for (const { elemento } of obstaculos) {
      observador?.observe(elemento);
      // A ficha do lead entra deslizando: mede de novo quando a animação termina.
      elemento.addEventListener("transitionend", medir);
      elemento.addEventListener("animationend", medir);
    }
    window.addEventListener("resize", medir);
    return () => {
      cancelAnimationFrame(quadro);
      observador?.disconnect();
      for (const { elemento } of obstaculos) {
        elemento.removeEventListener("transitionend", medir);
        elemento.removeEventListener("animationend", medir);
      }
      window.removeEventListener("resize", medir);
    };
  }, [obstaculos]);
  return deslocamento;
}

function ehCampoDeTexto(alvo: EventTarget): boolean {
  return alvo instanceof HTMLElement && (alvo.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(alvo.tagName));
}

/**
 * Teclado físico só com a janela em foco (E236 §5): este handler fica no `onKeyDown` da raiz da
 * janela, nunca no `window`. Dentro de campos de texto o próprio campo cuida da tecla.
 */
function aoTeclarNaJanela(evento: KeyboardEvent<HTMLDivElement>) {
  const estado = useJanelaDeLigacao.getState();
  if (evento.key === "Escape") {
    if (estado.chamada?.painel) estado.abrirPainel(null);
    else if (!estado.chamada) estado.fechar();
    return;
  }
  if (ehCampoDeTexto(evento.target)) return;
  if (estado.tela === "chamada") {
    if (estado.chamada?.painel === "teclado" && ehTeclaDeDiscagem(evento)) {
      evento.preventDefault();
      estado.teclarDtmf(evento.key);
    }
    return;
  }
  if (estado.tela !== "discar") return;
  if (ehTeclaDeDiscagem(evento)) {
    evento.preventDefault();
    estado.teclar(evento.key);
  } else if (evento.key === "Backspace") {
    evento.preventDefault();
    estado.apagar();
  } else if (evento.key === "Enter" && !(evento.target instanceof HTMLButtonElement)) {
    const alvo = alvoEscolhido(estado);
    if (alvo && podeLigarPara(alvo)) {
      evento.preventDefault();
      estado.ligar(alvo);
    }
  }
}

/** A janela de ligação, carregada só depois do primeiro "Ligar" com a flag `telefonia` ligada. */
export function JanelaDeLigacao() {
  const t = useTextosDaJanela();
  const queryClient = useQueryClient();
  const tela = useJanelaDeLigacao((estado) => estado.tela);
  const minimizada = useJanelaDeLigacao((estado) => estado.minimizada);
  const chamada = useJanelaDeLigacao((estado) => estado.chamada);
  const fim = useJanelaDeLigacao((estado) => estado.fim);
  const modoDeGravacao = useJanelaDeLigacao((estado) => estado.modoDeGravacao);
  const encerradas = useJanelaDeLigacao((estado) => estado.encerradas);
  const controleNaStore = useJanelaDeLigacao((estado) => estado.controle);
  const definirControle = useJanelaDeLigacao((estado) => estado.definirControle);
  const definirModoDeGravacao = useJanelaDeLigacao((estado) => estado.definirModoDeGravacao);
  const fechar = useJanelaDeLigacao((estado) => estado.fechar);
  const linha = useJanelaDeLigacao((estado) => estado.linha);

  // Softphone real (E239): ramal e gravação vêm do controle; equipe e recentes da demonstração não
  // aparecem — a fonte real dessas listas é de outra fase.
  const real = useSoftphoneReal();
  const controle = useControleDeChamada(real);
  const fonte = useFonteDeTelefonia();
  const fonteDaJanela = real ? undefined : fonte.data;
  const softphone = useSoftphone(fonteDaJanela);
  const equipe = useEquipeDaTelefonia(fonteDaJanela);
  const recentes = useRecentesDaTelefonia(fonteDaJanela);
  const segundos = useSegundosDeConversa(chamada?.conectadaEm ?? null);
  const deslocamento = useDeslocamentoDaJanela();

  useEffect(() => {
    if (controle.data && controleNaStore !== controle.data) definirControle(controle.data);
  }, [controle.data, controleNaStore, definirControle]);
  // A regra da Gestão vale da próxima ligação em diante: nunca troca o modo com alguém na linha.
  const emChamada = chamada !== null;
  const modoDaFonte = real ? (controle.data ? "desligada" : undefined) : softphone.data?.modoDeGravacao;
  useEffect(() => {
    if (modoDaFonte && !emChamada) definirModoDeGravacao(modoDaFonte);
  }, [modoDaFonte, emChamada, definirModoDeGravacao]);
  // Ligação encerrada: o log de Chamadas e os Recentes buscam de novo (na demonstração, a ligação
  // da sessão entra nas duas listas).
  useEffect(() => {
    if (encerradas === 0) return;
    void queryClient.invalidateQueries({ queryKey: ["telefonia", "chamadas"] });
    void queryClient.invalidateQueries({ queryKey: CHAVES_TELEFONIA.recentes });
  }, [encerradas, queryClient]);

  const pronta = real
    ? Boolean(controle.data && controleNaStore === controle.data)
    : Boolean(controleNaStore && fonte.data && softphone.data);
  const falhou = controle.isError || (!real && (fonte.isError || softphone.isError));
  const indisponivel = motivoDaIndisponibilidade(controle.error);
  const demonstracao = controleNaStore?.modo !== "real";
  const meuRamal = real ? (controle.data?.ramal ?? null) : (softphone.data?.ramal ?? null);
  const listaDeEquipe = real ? [] : equipe.data;
  const listaDeRecentes = real ? [] : recentes.data;
  const avisoDaLinha = real && linha && linha !== "registrada" ? t.linha[linha] : null;
  const estilo = {
    "--janela-direita": `${deslocamento.direita}px`,
    "--janela-baixo": `${deslocamento.baixo}px`,
  } as CSSProperties;
  const minimizadaEmChamada = minimizada && chamada !== null;

  function tentarDeNovo() {
    void controle.refetch();
    if (real) return;
    void fonte.refetch();
    void softphone.refetch();
  }

  return (
    <div
      className={estilos.janela}
      style={estilo}
      role="dialog"
      aria-modal="false"
      aria-label={t.rotulo}
      data-slot="janela-de-ligacao"
      data-minimizada={minimizadaEmChamada}
      onKeyDown={aoTeclarNaJanela}
    >
      {minimizadaEmChamada ? (
        <BarraMinimizada chamada={chamada} segundos={segundos} />
      ) : (
        <div className={estilos.cartao} data-tela={tela}>
          {tela === "discar" && (
            <div className={estilos.cabecalho}>
              <div className={estilos.cabecalhoTexto}>
                <div className={estilos.titulo}>
                  {t.titulo}
                  {pronta && demonstracao && <span className={estilos.seloDemonstracao}>{t.demonstracao}</span>}
                </div>
                {meuRamal && !avisoDaLinha && (
                  <div className={estilos.voce}>
                    <span className={estilos.pontoVerde} aria-hidden />
                    {preencher(t.voce, { ramal: meuRamal })}
                  </div>
                )}
                {avisoDaLinha && (
                  <div className={estilos.voce} role="status" data-linha={linha}>
                    {avisoDaLinha}
                  </div>
                )}
              </div>
              <BotaoIcone icone="close-line" rotulo={t.fechar} onClick={fechar} />
            </div>
          )}
          {indisponivel && !pronta && (
            <div className={estilos.vazio} role="alert" data-indisponivel={indisponivel}>
              <strong>{t.indisponivel[indisponivel].titulo}</strong>
              <p>{t.indisponivel[indisponivel].ajuda}</p>
              <button type="button" className={estilos.botaoTexto} onClick={tentarDeNovo}>{t.tentarNovamente}</button>
            </div>
          )}
          {falhou && !indisponivel && !pronta && (
            <div className={estilos.vazio} role="alert">
              <strong>{t.erro}</strong>
              <button type="button" className={estilos.botaoTexto} onClick={tentarDeNovo}>{t.tentarNovamente}</button>
            </div>
          )}
          {!falhou && !pronta && <p className={estilos.vazio} role="status">{t.carregando}</p>}
          {pronta && tela === "discar" && (
            <TelaDiscar
              equipe={listaDeEquipe}
              recentes={listaDeRecentes}
              meuRamal={meuRamal}
              erroNasListas={equipe.isError || recentes.isError}
            />
          )}
          {pronta && tela === "chamada" && chamada && (
            <TelaChamada
              chamada={chamada}
              segundos={segundos}
              modoDeGravacao={modoDeGravacao}
              equipe={listaDeEquipe}
              meuRamal={meuRamal}
            />
          )}
          {pronta && tela === "fim" && fim && <TelaFim fim={fim} demonstracao={demonstracao} />}
        </div>
      )}
    </div>
  );
}
