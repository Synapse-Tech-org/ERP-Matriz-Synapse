"use client";

import { useState, type ReactNode } from "react";

import { IconeFrontendV2, type NomeIconeFrontendV2 } from "@/components/shell/icone-frontend-v2";
import { preencher } from "@/components/telefonia/apoio";
import {
  ehRamal,
  gravacaoEfetiva,
  TECLAS_DO_TECLADO,
  useJanelaDeLigacao,
  type ChamadaNaJanela,
} from "@/lib/telefonia/janela-de-ligacao";
import type { MembroDaEquipe, ModoDeGravacao } from "@/lib/telefonia/tipos";

import { IdentificarChamador } from "./identificar-chamador";

import {
  Avatar,
  BotaoIcone,
  estilos,
  formatarRelogio,
  SeloRamal,
  TOM_DA_SITUACAO,
  useTextosDaJanela,
  type TextosDaJanela,
} from "./partes";

/** "Chamando…", o cronômetro ou "Em espera · mm:ss" — o mesmo texto na tela e na barra. */
export function statusDaChamada(chamada: ChamadaNaJanela, segundos: number, t: TextosDaJanela) {
  if (chamada.fase === "recebendo") {
    return { estado: "chamando" as const, texto: ehRamal(chamada.alvo) ? t.chamada.recebendoRamal : t.chamada.recebendo };
  }
  if (chamada.fase === "chamando") {
    return { estado: "chamando" as const, texto: ehRamal(chamada.alvo) ? t.chamada.chamandoRamal : t.chamada.chamando };
  }
  const relogio = formatarRelogio(segundos);
  if (chamada.espera) return { estado: "espera" as const, texto: preencher(t.chamada.emEspera, { tempo: relogio }) };
  if (chamada.esperaRemota) return { estado: "espera" as const, texto: preencher(t.chamada.emEsperaRemota, { tempo: relogio }) };
  return { estado: "conectada" as const, texto: relogio };
}

interface PropsDaChamada {
  chamada: ChamadaNaJanela;
  segundos: number;
  modoDeGravacao: ModoDeGravacao;
  equipe: MembroDaEquipe[] | undefined;
  meuRamal: string | null;
}

/** Em chamada (E236 §5): identidade, status, os seis controles e o botão de desligar. */
export function TelaChamada({ chamada, segundos, modoDeGravacao, equipe, meuRamal }: PropsDaChamada) {
  const t = useTextosDaJanela();
  const alternarMinimizada = useJanelaDeLigacao((estado) => estado.alternarMinimizada);
  const { alvo } = chamada;
  const ramal = ehRamal(alvo);
  const gravando = chamada.fase === "conectada" && gravacaoEfetiva(modoDeGravacao, chamada.gravando);
  const status = statusDaChamada(chamada, segundos, t);
  const linha = ramal
    ? [preencher(t.chamada.ramal, { ramal: alvo.ramal ?? "" }), alvo.descricao].filter(Boolean).join(" · ")
    : [alvo.numero, alvo.descricao].filter(Boolean).join(" · ");
  return (
    <>
      <div className={estilos.topoChamada}>
        <span className={estilos.chip} data-canal={ramal ? "ramal" : "clientes"}>
          <IconeFrontendV2 nome={ramal ? "team-line" : "phone-line"} />
          {ramal ? t.chamada.canalRamal : t.chamada.canalClientes}
        </span>
        {gravando && (
          <span className={estilos.gravandoPilula}>
            <span className={estilos.pontoGravando} aria-hidden />
            {t.chamada.gravando}
          </span>
        )}
        <span className={estilos.espaco} />
        <BotaoIcone icone="subtract-line" rotulo={t.minimizar} onClick={alternarMinimizada} />
      </div>
      <div className={estilos.identidade} data-fase={chamada.fase}>
        <Avatar alvo={alvo} grande />
        <div className={estilos.nomeGrande}>
          {ramal && alvo.ramal && <SeloRamal ramal={alvo.ramal} />}
          <span>{alvo.nome}</span>
        </div>
        {linha && <div className={estilos.linhaChamada}>{linha}</div>}
        <div className={estilos.statusChamada} data-estado={status.estado} role="timer" aria-live="off">
          {status.texto}
        </div>
      </div>
      {chamada.fase === "recebendo" && !ramal && !alvo.ehLead && alvo.numero && <IdentificarChamador numero={alvo.numero} />}
      <AvisoDeSegundaChamada />
      {chamada.fase === "recebendo" ? <BotoesDeAtender /> : (
        <>
      <div className={estilos.meio}>
        {chamada.painel === "teclado" && <PainelDtmf dtmf={chamada.dtmf} />}
        {chamada.painel === "transferir" && (
          <PainelTransferir chamada={chamada} equipe={equipe} meuRamal={meuRamal} />
        )}
        {chamada.painel === "nota" && <PainelNota />}
        {chamada.painel === null && <Controles chamada={chamada} modoDeGravacao={modoDeGravacao} />}
      </div>
      <div className={estilos.baseDesligar}>
        <BotaoDesligar />
      </div>
        </>
      )}
    </>
  );
}

/** Ligação chegando (E239): Atender e Recusar no lugar dos controles. */
function BotoesDeAtender() {
  const t = useTextosDaJanela();
  const atender = useJanelaDeLigacao((estado) => estado.atender);
  const recusar = useJanelaDeLigacao((estado) => estado.recusar);
  return (
    <div className={estilos.acoesFim}>
      <button type="button" className={estilos.botaoSecundario} onClick={recusar}>
        <IconeFrontendV2 nome="close-line" />
        {t.chamada.recusar}
      </button>
      <button type="button" className={estilos.botaoPrincipal} autoFocus onClick={atender}>
        <IconeFrontendV2 nome="phone-line" />
        <span>{t.chamada.atender}</span>
      </button>
    </div>
  );
}

/** Outra ligação chegou com esta em curso: o controle recusou (486) e a tela avisa quem foi. */
function AvisoDeSegundaChamada() {
  const t = useTextosDaJanela();
  const numero = useJanelaDeLigacao((estado) => estado.segundaChamada);
  const dispensar = useJanelaDeLigacao((estado) => estado.dispensarSegundaChamada);
  if (!numero) return null;
  return (
    <p className={`${estilos.avisoConcluir} ${estilos.avisoNaChamada}`} role="status">
      <IconeFrontendV2 nome="error-warning-line" />
      <span>{preencher(t.chamada.segundaChamada, { numero })}</span>
      <BotaoIcone icone="close-line" rotulo={t.chamada.dispensar} onClick={dispensar} />
    </p>
  );
}

function BotaoDesligar() {
  const t = useTextosDaJanela();
  const desligar = useJanelaDeLigacao((estado) => estado.desligar);
  return (
    <button type="button" className={estilos.desligar} aria-label={t.chamada.desligar} title={t.chamada.desligar} onClick={desligar}>
      <span className={estilos.iconeDesligar}><IconeFrontendV2 nome="phone-fill" /></span>
    </button>
  );
}

function Controle({
  icone,
  rotulo,
  ativo,
  perigo,
  desabilitado,
  dica,
  onClick,
}: {
  icone: NomeIconeFrontendV2;
  rotulo: string;
  ativo?: boolean;
  perigo?: boolean;
  desabilitado?: boolean;
  dica?: string;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      className={estilos.controle}
      aria-pressed={ativo}
      data-perigo={perigo || undefined}
      disabled={desabilitado}
      title={dica ?? rotulo}
      onClick={onClick}
    >
      <span><IconeFrontendV2 nome={icone} /></span>
      <span>{rotulo}</span>
    </button>
  );
}

/** Gravar segue o modo da Gestão: livre e manual alternam; obrigatória fica ligada; desligada não grava. */
function ControleDeGravacao({ chamada, modo }: { chamada: ChamadaNaJanela; modo: ModoDeGravacao }) {
  const t = useTextosDaJanela();
  const alternarGravacao = useJanelaDeLigacao((estado) => estado.alternarGravacao);
  if (modo === "obrigatoria") {
    // Fica visível e marcado, mas não alterna: a regra vem da Gestão (aria-disabled mantém o foco e a dica).
    return (
      <button
        type="button"
        className={estilos.controle}
        aria-pressed
        aria-disabled
        data-perigo
        title={t.chamada.gravarObrigatoriaDica}
      >
        <span><IconeFrontendV2 nome="record-circle-fill" /></span>
        <span>{t.chamada.gravarObrigatoria}</span>
      </button>
    );
  }
  if (modo === "desligada") {
    return <Controle icone="record-circle-line" rotulo={t.chamada.gravarDesligada} desabilitado dica={t.chamada.gravarDesligadaDica} />;
  }
  return (
    <Controle
      icone={chamada.gravando ? "record-circle-fill" : "record-circle-line"}
      rotulo={t.chamada.gravar}
      ativo={chamada.gravando}
      perigo
      onClick={alternarGravacao}
    />
  );
}

function Controles({ chamada, modoDeGravacao }: { chamada: ChamadaNaJanela; modoDeGravacao: ModoDeGravacao }) {
  const t = useTextosDaJanela();
  const alternarMudo = useJanelaDeLigacao((estado) => estado.alternarMudo);
  const alternarEspera = useJanelaDeLigacao((estado) => estado.alternarEspera);
  const abrirPainel = useJanelaDeLigacao((estado) => estado.abrirPainel);
  const conectada = chamada.fase === "conectada";
  const dicaDeAtender = conectada ? undefined : t.chamada.transferirDica;
  return (
    <div className={estilos.controles}>
      <Controle
        icone={chamada.mudo ? "mic-off-fill" : "mic-line"}
        rotulo={t.chamada.mudo}
        ativo={chamada.mudo}
        onClick={alternarMudo}
      />
      <Controle icone="keyboard-line" rotulo={t.chamada.teclado} onClick={() => abrirPainel("teclado")} />
      <Controle
        icone="pause-line"
        rotulo={t.chamada.espera}
        ativo={chamada.espera}
        desabilitado={!conectada}
        dica={dicaDeAtender}
        onClick={alternarEspera}
      />
      <Controle
        icone="arrow-left-right-line"
        rotulo={t.chamada.transferir}
        desabilitado={!conectada}
        dica={dicaDeAtender}
        onClick={() => abrirPainel("transferir")}
      />
      <ControleDeGravacao chamada={chamada} modo={modoDeGravacao} />
      <Controle icone="sticky-note-line" rotulo={t.chamada.anotar} onClick={() => abrirPainel("nota")} />
    </div>
  );
}

function CabecalhoDoPainel({ titulo, children }: { titulo: string; children?: ReactNode }) {
  const t = useTextosDaJanela();
  const abrirPainel = useJanelaDeLigacao((estado) => estado.abrirPainel);
  return (
    <div className={estilos.cabecalhoPainel}>
      <BotaoIcone icone="arrow-left-line" rotulo={t.chamada.voltar} onClick={() => abrirPainel(null)} />
      <strong>{titulo}</strong>
      {children}
    </div>
  );
}

/** Teclado DTMF: os tons vão pelo controle de chamada. O teclado físico também envia, com a janela em foco. */
function PainelDtmf({ dtmf }: { dtmf: string }) {
  const t = useTextosDaJanela();
  const teclarDtmf = useJanelaDeLigacao((estado) => estado.teclarDtmf);
  return (
    <div className={estilos.painel} data-painel="teclado">
      <CabecalhoDoPainel titulo={t.chamada.teclado} />
      <output className={estilos.visorDtmf} aria-label={t.chamada.tons} aria-live="polite">{dtmf}</output>
      <div className={estilos.gradeDtmf}>
        {TECLAS_DO_TECLADO.map((tecla, indice) => (
          <button
            key={tecla}
            type="button"
            className={estilos.tecla}
            aria-label={tecla}
            autoFocus={indice === 0}
            onClick={() => teclarDtmf(tecla)}
          >
            <span>{tecla}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function PainelTransferir({
  chamada,
  equipe,
  meuRamal,
}: {
  chamada: ChamadaNaJanela;
  equipe: MembroDaEquipe[] | undefined;
  meuRamal: string | null;
}) {
  const t = useTextosDaJanela();
  const escolherModo = useJanelaDeLigacao((estado) => estado.escolherModoDeTransferencia);
  const transferirPara = useJanelaDeLigacao((estado) => estado.transferirPara);
  const controle = useJanelaDeLigacao((estado) => estado.controle);
  const [ramalDigitado, setRamalDigitado] = useState("");
  const assistida = controle?.transferenciaAssistida !== false;
  const modos = [
    { valor: "direta" as const, rotulo: t.chamada.direta },
    ...(assistida ? [{ valor: "falar_antes" as const, rotulo: t.chamada.falarAntes }] : []),
  ];
  const ramalLimpo = ramalDigitado.replace(/D/g, "");
  const colegas = (equipe ?? []).filter((membro) => membro.ramal !== meuRamal && membro.ramal !== chamada.alvo.ramal);
  return (
    <div className={estilos.painel} data-painel="transferir">
      <CabecalhoDoPainel titulo={t.chamada.transferirTitulo}>
        <div className={estilos.modos} role="radiogroup" aria-label={t.chamada.transferir}>
          {modos.map((modo) => (
            <button
              key={modo.valor}
              type="button"
              role="radio"
              aria-checked={chamada.modoDeTransferencia === modo.valor}
              onClick={() => escolherModo(modo.valor)}
            >
              {modo.rotulo}
            </button>
          ))}
        </div>
      </CabecalhoDoPainel>
      <p className={estilos.dicaPainel}>
        {chamada.modoDeTransferencia === "direta" ? t.chamada.dicaDireta : t.chamada.dicaFalarAntes}
      </p>
      <ul className={estilos.listaTransferir} aria-label={t.chamada.transferirTitulo}>
        {colegas.map((membro) => (
          <li key={membro.ramal}>
            <button
              type="button"
              className={estilos.linhaTransferir}
              disabled={membro.situacao === "offline"}
              aria-label={preencher(t.chamada.transferirPara, { nome: membro.nome, ramal: membro.ramal })}
              onClick={() => transferirPara(membro)}
            >
              <Avatar alvo={{ nome: membro.nome, numero: null, canal: "interno", ramal: membro.ramal, ehLead: false }} />
              <span className={estilos.linhaTexto}>
                <span className={estilos.linhaNome}>
                  <SeloRamal ramal={membro.ramal} />
                  <span>{membro.nome}</span>
                </span>
                <span className={estilos.linhaSub}><span>{membro.funcao}</span></span>
              </span>
              <span className={estilos.linhaDireita} data-tom={TOM_DA_SITUACAO[membro.situacao]}>
                {t.situacao[membro.situacao]}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {controle?.modo === "real" && (
        <form
          className={estilos.formRamal}
          onSubmit={(evento) => {
            evento.preventDefault();
            if (ramalLimpo) transferirPara({ ramal: ramalLimpo, nome: ramalLimpo, funcao: "", situacao: "disponivel" });
          }}
        >
          <label className={estilos.busca}>
            <IconeFrontendV2 nome="team-line" />
            <input
              inputMode="numeric"
              aria-label={t.chamada.transferirRamal}
              placeholder={t.chamada.transferirRamal}
              value={ramalDigitado}
              onChange={(evento) => setRamalDigitado(evento.target.value.replace(/D/g, "").slice(0, 6))}
            />
          </label>
          <button type="submit" className={estilos.botaoPrincipal} disabled={!ramalLimpo}>
            <span>{t.chamada.transferirRamalBotao}</span>
          </button>
        </form>
      )}
    </div>
  );
}

function PainelNota() {
  const t = useTextosDaJanela();
  const nota = useJanelaDeLigacao((estado) => estado.nota);
  const anotar = useJanelaDeLigacao((estado) => estado.anotar);
  return (
    <div className={estilos.painel} data-painel="nota">
      <CabecalhoDoPainel titulo={t.chamada.notaTitulo} />
      <textarea
        autoFocus
        className={estilos.nota}
        value={nota}
        aria-label={t.chamada.notaTitulo}
        placeholder={t.chamada.notaPlaceholder}
        onChange={(evento) => anotar(evento.target.value)}
      />
      <p className={estilos.ajuda}>{t.chamada.notaAjuda}</p>
    </div>
  );
}

/** Janela minimizada durante a ligação: nome, status, mudo, abrir e desligar. */
export function BarraMinimizada({ chamada, segundos }: { chamada: ChamadaNaJanela; segundos: number }) {
  const t = useTextosDaJanela();
  const alternarMinimizada = useJanelaDeLigacao((estado) => estado.alternarMinimizada);
  const alternarMudo = useJanelaDeLigacao((estado) => estado.alternarMudo);
  const status = statusDaChamada(chamada, segundos, t);
  const abrir = preencher(t.barra.abrir, { nome: chamada.alvo.nome });
  return (
    <div className={estilos.barra}>
      <span className={estilos.pontoBarra} data-estado={status.estado} aria-hidden />
      <div className={estilos.barraTexto} data-relogio={status.estado !== "chamando"}>
        <div>{chamada.alvo.nome}</div>
        <div role="timer" aria-live="off">{status.texto}</div>
      </div>
      <button
        type="button"
        className={estilos.botaoBarra}
        aria-pressed={chamada.mudo}
        aria-label={t.chamada.mudo}
        title={t.chamada.mudo}
        onClick={alternarMudo}
      >
        <IconeFrontendV2 nome={chamada.mudo ? "mic-off-fill" : "mic-line"} />
      </button>
      <button
        type="button"
        className={estilos.botaoBarra}
        data-forma="quadrada"
        aria-label={abrir}
        title={abrir}
        onClick={alternarMinimizada}
      >
        <IconeFrontendV2 nome="expand-diagonal-line" />
      </button>
      <BotaoDesligar />
    </div>
  );
}
