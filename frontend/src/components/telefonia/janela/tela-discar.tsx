"use client";

import { useEffect, useId, useState, type KeyboardEvent, type ReactNode } from "react";

import { IconeFrontendV2, type NomeIconeFrontendV2 } from "@/components/shell/icone-frontend-v2";
import { preencher, useTextosTelefonia } from "@/components/telefonia/apoio";
import { FILTROS_RAPIDOS_VAZIOS, type LeadDaAgenda } from "@/lib/agenda/types";
import { useLeadsDaAgenda } from "@/lib/agenda/use-agenda";
import { formatarHora } from "@/lib/telefonia/formatacao";
import {
  alvoDoNumeroDigitado,
  alvoEscolhido,
  chaveDoAlvo,
  ehRamal,
  limparNumeroDigitado,
  podeLigarPara,
  soDigitos,
  TECLAS_DO_TECLADO,
  useJanelaDeLigacao,
  type AbaDaJanela,
  type CanalDaJanela,
} from "@/lib/telefonia/janela-de-ligacao";
import type { AlvoDaLigacao, LigacaoRecente, MembroDaEquipe, ResultadoRecente } from "@/lib/telefonia/tipos";

import { Avatar, estilos, SeloRamal, TOM_DA_SITUACAO, useTextosDaJanela, type TextosDaJanela } from "./partes";

const ATRASO_DA_BUSCA_MS = 300;

function useValorAdiado(valor: string, atrasoMs: number): string {
  const [adiado, setAdiado] = useState(valor);
  useEffect(() => {
    const id = setTimeout(() => setAdiado(valor), atrasoMs);
    return () => clearTimeout(id);
  }, [valor, atrasoMs]);
  return adiado;
}

function contem(texto: string | null | undefined, busca: string): boolean {
  return (texto ?? "").toLocaleLowerCase("pt-BR").includes(busca.toLocaleLowerCase("pt-BR"));
}

function bateComABusca(campos: Array<string | null | undefined>, busca: string): boolean {
  const termo = busca.trim();
  if (!termo) return true;
  const digitos = soDigitos(termo);
  return campos.some((campo) => contem(campo, termo) || (digitos.length > 0 && soDigitos(campo).includes(digitos)));
}

export function alvoDoLead(lead: LeadDaAgenda): AlvoDaLigacao {
  return { nome: lead.nome, numero: lead.telefone, canal: "fixo", ramal: null, ehLead: true, leadId: lead.id, descricao: lead.empresa };
}

export function alvoDoMembro(membro: MembroDaEquipe): AlvoDaLigacao {
  return { nome: membro.nome, numero: null, canal: "interno", ramal: membro.ramal, ehLead: false, descricao: membro.funcao };
}

function alvoDoRecente(recente: LigacaoRecente): AlvoDaLigacao {
  return {
    nome: recente.nome,
    numero: recente.numero,
    canal: recente.canal,
    ramal: recente.ramal,
    ehLead: Boolean(recente.leadId),
    leadId: recente.leadId,
    descricao: recente.descricao,
  };
}

const ICONE_DO_RESULTADO: Record<ResultadoRecente, { icone: NomeIconeFrontendV2; tom?: "verde" | "vermelho" }> = {
  feita: { icone: "arrow-right-up-line" },
  recebida: { icone: "arrow-left-down-line", tom: "verde" },
  perdida: { icone: "arrow-left-down-line", tom: "vermelho" },
};

interface PropsDaTela {
  equipe: MembroDaEquipe[] | undefined;
  recentes: LigacaoRecente[] | undefined;
  meuRamal: string | null;
  erroNasListas: boolean;
}

/** Tela "Nova ligação": canal, busca, abas, lista e o botão grande que liga (E236 §5). */
export function TelaDiscar({ equipe, recentes, meuRamal, erroNasListas }: PropsDaTela) {
  const t = useTextosDaJanela();
  const canal = useJanelaDeLigacao((estado) => estado.canal);
  const aba = useJanelaDeLigacao((estado) => estado.aba);
  const busca = useJanelaDeLigacao((estado) => estado.busca);
  const selecionado = useJanelaDeLigacao((estado) => estado.selecionado);
  const digitarBusca = useJanelaDeLigacao((estado) => estado.digitarBusca);
  const ligar = useJanelaDeLigacao((estado) => estado.ligar);
  const idDaLista = useId();
  const alvo = alvoEscolhido({ canal, busca, selecionado });
  const prontoParaLigar = alvo !== null && podeLigarPara(alvo);
  const rotuloDaBusca = canal === "ramal" ? t.busca.ramal : t.busca.clientes;

  function ligarEscolhido() {
    if (alvo && prontoParaLigar) ligar(alvo);
  }

  function aoTeclarNaBusca(evento: KeyboardEvent<HTMLInputElement>) {
    if (evento.key !== "Enter") return;
    evento.preventDefault();
    ligarEscolhido();
  }

  return (
    <>
      <SeletorDeCanal />
      {aba !== "teclado" && (
        <div className={estilos.blocoBusca}>
          <label className={estilos.busca}>
            <IconeFrontendV2 nome="search-line" />
            <input
              autoFocus
              type="search"
              value={busca}
              placeholder={rotuloDaBusca}
              aria-label={rotuloDaBusca}
              aria-controls={idDaLista}
              onChange={(evento) => digitarBusca(evento.target.value)}
              onKeyDown={aoTeclarNaBusca}
            />
            {busca && (
              <button type="button" className={estilos.botaoIcone} aria-label={t.busca.limpar} onClick={() => digitarBusca("")}>
                <IconeFrontendV2 nome="close-circle-fill" />
              </button>
            )}
          </label>
        </div>
      )}
      <Abas canal={canal} aba={aba} idDaLista={idDaLista} />
      <div id={idDaLista} role="tabpanel" className={estilos.lista} data-aba={aba}>
        {aba === "teclado" ? (
          <Teclado canal={canal} aoLigar={ligarEscolhido} />
        ) : (
          <>
            <LinhaDoNumeroDigitado canal={canal} busca={busca} />
            <ConteudoDaAba
              aba={aba}
              canal={canal}
              busca={busca}
              equipe={equipe}
              recentes={recentes}
              meuRamal={meuRamal}
              erroNasListas={erroNasListas}
            />
          </>
        )}
      </div>
      <div className={estilos.rodape}>
        {alvo && prontoParaLigar ? (
          <button type="button" className={estilos.botaoPrincipal} onClick={() => ligar(alvo)}>
            <IconeFrontendV2 nome="phone-fill" />
            <span>{rotuloDoBotaoLigar(alvo, t)}</span>
          </button>
        ) : (
          <div className={estilos.botaoVazio} role="status">
            <IconeFrontendV2 nome="information-line" />
            {t.escolha}
          </div>
        )}
      </div>
    </>
  );
}

function ConteudoDaAba({
  aba,
  canal,
  busca,
  equipe,
  recentes,
  meuRamal,
  erroNasListas,
}: PropsDaTela & { aba: AbaDaJanela; canal: CanalDaJanela; busca: string }) {
  const t = useTextosDaJanela();
  if (aba === "recentes") {
    return erroNasListas
      ? <p className={estilos.ajuda}>{t.erroLista}</p>
      : <ListaDeRecentes canal={canal} busca={busca} recentes={recentes} />;
  }
  if (canal === "ramal") return <ListaDaEquipe busca={busca} equipe={equipe} meuRamal={meuRamal} erro={erroNasListas} />;
  return <ListaDeContatos busca={busca} />;
}

function rotuloDoBotaoLigar(alvo: AlvoDaLigacao, t: TextosDaJanela): string {
  if (ehRamal(alvo) && alvo.nome === alvo.ramal) return preencher(t.ligarParaRamal, { ramal: alvo.ramal ?? "" });
  return preencher(t.ligarPara, { alvo: alvo.nome });
}

function SeletorDeCanal() {
  const t = useTextosDaJanela();
  const canal = useJanelaDeLigacao((estado) => estado.canal);
  const escolherCanal = useJanelaDeLigacao((estado) => estado.escolherCanal);
  const opcoes: Array<{ valor: CanalDaJanela; icone: NomeIconeFrontendV2; rotulo: string }> = [
    { valor: "clientes", icone: "phone-line", rotulo: t.canal.clientes },
    { valor: "ramal", icone: "team-line", rotulo: t.canal.ramal },
  ];
  return (
    <div className={estilos.blocoCanal}>
      <div className={estilos.segmentado} role="radiogroup" aria-label={t.canal.rotulo}>
        {opcoes.map((opcao) => (
          <button
            key={opcao.valor}
            type="button"
            role="radio"
            aria-checked={canal === opcao.valor}
            data-canal={opcao.valor}
            className={estilos.segmento}
            onClick={() => escolherCanal(opcao.valor)}
          >
            <IconeFrontendV2 nome={opcao.icone} />
            {opcao.rotulo}
          </button>
        ))}
      </div>
      <p className={estilos.dica}>
        <IconeFrontendV2 nome="information-line" />
        {canal === "ramal" ? t.canal.dicaRamal : t.canal.dicaClientes}
      </p>
    </div>
  );
}

function Abas({ canal, aba, idDaLista }: { canal: CanalDaJanela; aba: AbaDaJanela; idDaLista: string }) {
  const t = useTextosDaJanela();
  const escolherAba = useJanelaDeLigacao((estado) => estado.escolherAba);
  const abas: Array<{ valor: AbaDaJanela; icone: NomeIconeFrontendV2; rotulo: string }> = [
    canal === "ramal"
      ? { valor: "contatos", icone: "team-line", rotulo: t.abas.equipe }
      : { valor: "contatos", icone: "contacts-book-line", rotulo: t.abas.contatos },
    { valor: "recentes", icone: "history-line", rotulo: t.abas.recentes },
    { valor: "teclado", icone: "keyboard-line", rotulo: t.abas.teclado },
  ];
  return (
    <div className={estilos.abas} role="tablist" aria-label={t.abas.rotulo}>
      {abas.map((item) => (
        <button
          key={item.valor}
          type="button"
          role="tab"
          aria-selected={aba === item.valor}
          aria-controls={idDaLista}
          className={estilos.aba}
          onClick={() => escolherAba(item.valor)}
        >
          <IconeFrontendV2 nome={item.icone} />
          {item.rotulo}
        </button>
      ))}
    </div>
  );
}

/** Uma linha da lista: clicar seleciona (o botão grande liga); o telefone à direita liga direto. */
function Linha({ alvo, subtitulo, direita }: { alvo: AlvoDaLigacao; subtitulo: ReactNode; direita?: ReactNode }) {
  const t = useTextosDaJanela();
  const selecionado = useJanelaDeLigacao((estado) => estado.selecionado);
  const selecionar = useJanelaDeLigacao((estado) => estado.selecionar);
  const ligar = useJanelaDeLigacao((estado) => estado.ligar);
  const marcado = selecionado !== null && chaveDoAlvo(selecionado) === chaveDoAlvo(alvo);
  const ligavel = podeLigarPara(alvo);
  const rotuloLigar = preencher(t.ligarLinha, { nome: alvo.nome });
  return (
    <li className={estilos.linha} data-selecionada={marcado}>
      <button
        type="button"
        className={estilos.linhaSelecionar}
        aria-pressed={marcado}
        disabled={!ligavel}
        onClick={() => selecionar(alvo)}
      >
        <Avatar alvo={alvo} />
        <span className={estilos.linhaTexto}>
          <span className={estilos.linhaNome}>
            {ehRamal(alvo) && alvo.ramal && <SeloRamal ramal={alvo.ramal} />}
            <span>{alvo.nome}</span>
          </span>
          <span className={estilos.linhaSub}>{subtitulo}</span>
        </span>
        {direita}
      </button>
      <button
        type="button"
        className={estilos.botaoLinha}
        aria-label={rotuloLigar}
        title={rotuloLigar}
        disabled={!ligavel}
        onClick={() => ligar(alvo)}
      >
        <IconeFrontendV2 nome="phone-fill" />
      </button>
    </li>
  );
}

function LinhaDoNumeroDigitado({ canal, busca }: { canal: CanalDaJanela; busca: string }) {
  const t = useTextosDaJanela();
  const selecionado = useJanelaDeLigacao((estado) => estado.selecionado);
  const selecionar = useJanelaDeLigacao((estado) => estado.selecionar);
  const alvo = alvoDoNumeroDigitado(busca, canal);
  if (!alvo) return null;
  const titulo = canal === "ramal"
    ? preencher(t.ligarParaRamal, { ramal: alvo.ramal ?? "" })
    : preencher(t.ligarPara, { alvo: alvo.nome });
  const marcado = selecionado !== null && chaveDoAlvo(selecionado) === chaveDoAlvo(alvo);
  return (
    <button
      type="button"
      className={estilos.linhaNumero}
      aria-pressed={marcado}
      onClick={() => { if (!marcado) selecionar(alvo); }}
    >
      <span><IconeFrontendV2 nome="phone-fill" /></span>
      <span className={estilos.linhaTexto}>
        <span className={estilos.linhaNome}><span>{titulo}</span></span>
        <span className={estilos.linhaSub}>{canal === "ramal" ? t.ramalDigitado : t.foraDaAgenda}</span>
      </span>
    </button>
  );
}

function Vazio({ titulo, ajuda }: { titulo: string; ajuda: string }) {
  return (
    <div className={estilos.vazio}>
      <span><IconeFrontendV2 nome="search-line" /></span>
      <strong>{titulo}</strong>
      <p>{ajuda}</p>
    </div>
  );
}

/** Contatos = espelho da Agenda (mesmo endpoint e mesma busca por nome, telefone e CPF). */
function ListaDeContatos({ busca }: { busca: string }) {
  const t = useTextosDaJanela();
  const textos = useTextosTelefonia();
  const termo = useValorAdiado(busca.trim(), ATRASO_DA_BUSCA_MS);
  const consulta = useLeadsDaAgenda({ ...FILTROS_RAPIDOS_VAZIOS, busca: termo }, [], [], 0);
  if (consulta.isPending) return <p className={estilos.ajuda} role="status">{t.carregando}</p>;
  if (consulta.isError) {
    return (
      <div className={estilos.vazio}>
        <strong>{t.erroLista}</strong>
        <button type="button" className={estilos.botaoTexto} onClick={() => consulta.refetch()}>{t.tentarNovamente}</button>
      </div>
    );
  }
  const leads = consulta.data.leads;
  if (leads.length === 0) return <Vazio titulo={t.vazio.contatos} ajuda={t.vazio.contatosAjuda} />;
  return (
    <>
      <ul aria-label={t.abas.contatos}>
        {leads.map((lead) => (
          <Linha
            key={lead.id}
            alvo={alvoDoLead(lead)}
            subtitulo={<span>{[lead.telefone ?? t.semTelefone, lead.empresa].filter(Boolean).join(" · ")}</span>}
            direita={<span className={estilos.linhaDireita}>{textos.retornos.lead}</span>}
          />
        ))}
      </ul>
      {consulta.data.temMais && <p className={estilos.ajuda}>{preencher(t.maisContatos, { n: leads.length })}</p>}
    </>
  );
}

function ListaDaEquipe({
  busca,
  equipe,
  meuRamal,
  erro,
}: {
  busca: string;
  equipe: MembroDaEquipe[] | undefined;
  meuRamal: string | null;
  erro: boolean;
}) {
  const t = useTextosDaJanela();
  if (erro) return <p className={estilos.ajuda}>{t.erroLista}</p>;
  if (!equipe) return <p className={estilos.ajuda} role="status">{t.carregando}</p>;
  const membros = equipe.filter((membro) => membro.ramal !== meuRamal && bateComABusca([membro.nome, membro.ramal, membro.funcao], busca));
  if (membros.length === 0) return <Vazio titulo={t.vazio.equipe} ajuda={t.vazio.equipeAjuda} />;
  return (
    <ul aria-label={t.abas.equipe}>
      {membros.map((membro) => (
        <Linha
          key={membro.ramal}
          alvo={alvoDoMembro(membro)}
          subtitulo={<span>{membro.funcao}</span>}
          direita={(
            <span className={estilos.linhaDireita} data-tom={TOM_DA_SITUACAO[membro.situacao]}>
              {t.situacao[membro.situacao]}
            </span>
          )}
        />
      ))}
    </ul>
  );
}

function ListaDeRecentes({
  canal,
  busca,
  recentes,
}: {
  canal: CanalDaJanela;
  busca: string;
  recentes: LigacaoRecente[] | undefined;
}) {
  const t = useTextosDaJanela();
  if (!recentes) return <p className={estilos.ajuda} role="status">{t.carregando}</p>;
  const doCanal = recentes.filter((recente) => (canal === "ramal") === (recente.canal === "interno")
    && bateComABusca([recente.nome, recente.numero, recente.ramal], busca));
  if (doCanal.length === 0) return <Vazio titulo={t.vazio.recentes} ajuda={t.vazio.recentesAjuda} />;
  return (
    <ul aria-label={t.abas.recentes}>
      {doCanal.map((recente) => {
        const { icone, tom } = ICONE_DO_RESULTADO[recente.resultado];
        return (
          <Linha
            key={recente.id}
            alvo={alvoDoRecente(recente)}
            subtitulo={(
              <>
                <span className={estilos.icone} data-tom={tom}><IconeFrontendV2 nome={icone} /></span>
                <span>{[t.recente[recente.resultado], recente.numero ?? recente.descricao].filter(Boolean).join(" · ")}</span>
              </>
            )}
            direita={<span className={estilos.linhaDireita}>{formatarHora(recente.inicio)}</span>}
          />
        );
      })}
    </ul>
  );
}

function Teclado({ canal, aoLigar }: { canal: CanalDaJanela; aoLigar: () => void }) {
  const t = useTextosDaJanela();
  const busca = useJanelaDeLigacao((estado) => estado.busca);
  const digitarBusca = useJanelaDeLigacao((estado) => estado.digitarBusca);
  const teclar = useJanelaDeLigacao((estado) => estado.teclar);
  const apagar = useJanelaDeLigacao((estado) => estado.apagar);
  // "|ABC|DEF|…": as letras de cada tecla, na ordem de TECLAS_DO_TECLADO.
  const letras = t.teclado.letras.split("|");
  const rotulo = canal === "ramal" ? t.teclado.visorRamal : t.teclado.visor;
  return (
    <div className={estilos.teclado}>
      <div className={estilos.visorTeclado}>
        <input
          autoFocus
          inputMode="tel"
          value={busca}
          aria-label={rotulo}
          placeholder={t.teclado.digite}
          data-preenchido={busca.length > 0}
          onChange={(evento) => digitarBusca(limparNumeroDigitado(evento.target.value))}
          onKeyDown={(evento) => {
            if (evento.key !== "Enter") return;
            evento.preventDefault();
            aoLigar();
          }}
        />
        {busca && (
          <button type="button" className={estilos.botaoIcone} aria-label={t.teclado.apagar} title={t.teclado.apagar} onClick={apagar}>
            <IconeFrontendV2 nome="delete-back-2-line" />
          </button>
        )}
      </div>
      <div className={estilos.grade}>
        {TECLAS_DO_TECLADO.map((tecla, indice) => (
          <button key={tecla} type="button" className={estilos.tecla} aria-label={tecla} onClick={() => teclar(tecla)}>
            <span>{tecla}</span>
            <span aria-hidden>{letras[indice] ?? ""}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
