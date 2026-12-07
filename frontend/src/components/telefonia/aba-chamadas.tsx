"use client";

import { useState } from "react";

import { IconeFrontendV2 } from "@/components/shell/icone-frontend-v2";
import {
  contarPorStatus,
  filtrarChamadas,
  FILTROS_DE_CANAL,
  FILTROS_DE_STATUS,
  META_DE_ESPERA_SEGUNDOS,
  statusNoFiltro,
  type FiltroDeCanal,
  type FiltroDeStatus,
} from "@/lib/telefonia/calculos";
import { formatarDuracao, formatarHora, formatarNumero } from "@/lib/telefonia/formatacao";
import type { PeriodoDaTela } from "@/lib/telefonia/periodo";
import type { FonteDeTelefonia } from "@/lib/telefonia/porta";
import type { Chamada } from "@/lib/telefonia/tipos";
import { useChamadasDaTelefonia } from "@/lib/telefonia/use-telefonia";
import { cn } from "@/lib/utils";

import { BlocoComEstado, ChipCanal, EstadoVazio, estilos, PilulaStatus, preencher, SeloLead, useTextosTelefonia } from "./apoio";
import { DrawerDaChamada } from "./drawer-chamada";
import { PlayerDeGravacao } from "./player-gravacao";

type Props = {
  fonte: FonteDeTelefonia;
  periodo: PeriodoDaTela;
  hoje: Date;
  canal: FiltroDeCanal;
  status: FiltroDeStatus;
  podeOuvir: boolean;
  onFiltros: (filtros: { canal?: FiltroDeCanal; status?: FiltroDeStatus }) => void;
};

export function AbaChamadas(props: Props) {
  const consulta = useChamadasDaTelefonia(props.fonte, props.periodo, props.hoje);
  return (
    <BlocoComEstado consulta={consulta} linhas={8} className={estilos.log}>
      {(lista) => <LogDeChamadas {...props} chamadas={lista.itens} total={lista.total} />}
    </BlocoComEstado>
  );
}

function LogDeChamadas({
  fonte,
  periodo,
  hoje,
  canal,
  status,
  podeOuvir,
  onFiltros,
  chamadas,
  total,
}: Props & { chamadas: Chamada[]; total: number }) {
  const textos = useTextosTelefonia();
  const t = textos.chamadas;
  const [busca, setBusca] = useState("");
  const [soComGravacao, setSoComGravacao] = useState(false);
  const [selecionadaId, setSelecionadaId] = useState<string | null>(null);
  const filtradas = filtrarChamadas(chamadas, { busca, canal, soComGravacao });
  const contagens = contarPorStatus(filtradas);
  const visiveis = filtradas.filter((chamada) => statusNoFiltro(chamada.status, status));
  const selecionada = chamadas.find((chamada) => chamada.id === selecionadaId) ?? null;
  const rotulosDeCanal: Record<FiltroDeCanal, string> = {
    todos: t.todos,
    fixo: textos.canais.fixo,
    whatsapp: textos.canais.whatsapp,
    interno: textos.canais.interno,
  };
  const rotulosDeStatus: Record<FiltroDeStatus, string> = { todas: t.todas, atendidas: t.atendidas, perdidas: t.perdidas, caixa: t.caixa };
  const descricaoDoPeriodo = {
    hoje: t.rodapeHoje,
    "7d": t.rodapeSeteDias,
    "30d": t.rodapeTrintaDias,
    ano: preencher(t.rodapeAno, { ano: hoje.getFullYear() }),
    intervalo: t.rodapeIntervalo,
  }[periodo.tipo];

  return (
    <section className={cn(estilos.cartao, estilos.log)} aria-label={textos.abas.chamadas}>
      <div className={estilos.logFiltros}>
        <label className={estilos.busca}>
          <IconeFrontendV2 nome="search-line" />
          <input
            type="search"
            value={busca}
            placeholder={t.busca}
            aria-label={t.buscaRotulo}
            onChange={(evento) => setBusca(evento.target.value)}
          />
        </label>
        <div className={estilos.segmentado} role="group" aria-label={t.canalRotulo}>
          {FILTROS_DE_CANAL.map((opcao) => (
            <button key={opcao} type="button" aria-pressed={canal === opcao} onClick={() => onFiltros({ canal: opcao })}>
              {opcao !== "todos" && <span className={estilos.pontoCanal} data-canal={opcao} />}
              {rotulosDeCanal[opcao]}
            </button>
          ))}
        </div>
        <div className={estilos.segmentado} role="group" aria-label={t.statusRotulo}>
          {FILTROS_DE_STATUS.map((opcao) => (
            <button key={opcao} type="button" aria-pressed={status === opcao} onClick={() => onFiltros({ status: opcao })}>
              {rotulosDeStatus[opcao]}
              <span className={estilos.contador}>{formatarNumero(contagens[opcao])}</span>
            </button>
          ))}
        </div>
        <button
          type="button"
          className={estilos.botaoContorno}
          aria-pressed={soComGravacao}
          onClick={() => setSoComGravacao((atual) => !atual)}
        >
          <span className={estilos.interruptor} aria-hidden />
          {t.soComGravacao}
        </button>
        <span className={estilos.espacador} />
        <button type="button" className={estilos.botaoContorno} disabled title={t.exportarIndisponivel}>
          <IconeFrontendV2 nome="download-2-line" />
          {t.exportar}
        </button>
      </div>
      <div className={estilos.tabelaRolagem}>
        <div role="table" aria-label={textos.abas.chamadas}>
          <div role="row" className={cn(estilos.chamadasGrade, estilos.chamadasCabecalho)}>
            <div role="columnheader">{t.canal}</div>
            <div role="columnheader">{t.contato}</div>
            <div role="columnheader">{t.atendente}</div>
            <div role="columnheader">{t.inicio}</div>
            <div role="columnheader">{t.espera}</div>
            <div role="columnheader">{t.duracao}</div>
            <div role="columnheader">{t.resultado}</div>
            <div role="columnheader">{t.gravacao}</div>
            <div role="columnheader" />
          </div>
          {visiveis.map((chamada) => (
            <LinhaDaChamada
              key={chamada.id}
              chamada={chamada}
              fonte={fonte}
              podeOuvir={podeOuvir}
              selecionada={chamada.id === selecionadaId}
              onAbrir={() => setSelecionadaId(chamada.id)}
            />
          ))}
        </div>
        {visiveis.length === 0 && <EstadoVazio titulo={t.vazio} ajuda={t.vazioAjuda} />}
      </div>
      <div className={estilos.logRodape}>
        <span>{preencher(t.rodape, { n: formatarNumero(visiveis.length), total: formatarNumero(total), periodo: descricaoDoPeriodo })}</span>
        <span className={estilos.espacador} />
        <IconeFrontendV2 nome="lock-line" />
        <span>{t.aviso}</span>
      </div>
      <DrawerDaChamada chamada={selecionada} fonte={fonte} podeOuvir={podeOuvir} hoje={hoje} onFechar={() => setSelecionadaId(null)} />
    </section>
  );
}

function LinhaDaChamada({
  chamada,
  fonte,
  podeOuvir,
  selecionada,
  onAbrir,
}: {
  chamada: Chamada;
  fonte: FonteDeTelefonia;
  podeOuvir: boolean;
  selecionada: boolean;
  onAbrir: () => void;
}) {
  const textos = useTextosTelefonia();
  const t = textos.chamadas;
  const dur = (s: number) => formatarDuracao(s, textos.formatos);
  const direcao = { recebida: t.recebida, feita: t.feita, interna: t.interna }[chamada.direcao];
  const iconeDaDirecao = chamada.direcao === "recebida" ? "arrow-left-down-line" : chamada.direcao === "feita" ? "arrow-right-up-line" : "arrow-left-right-line";
  const quemAtendeu = chamada.atendente ?? t.ninguem;
  const detalheDoAtendente = chamada.ramal
    ? preencher(chamada.canal === "whatsapp" ? t.ramalCrm : t.ramal, { n: chamada.ramal })
    : chamada.grupoDeToque
      ? preencher(t.tocouGrupo, { grupo: chamada.grupoDeToque })
      : chamada.canal === "whatsapp" ? t.tocouEquipe : "";

  return (
    <div
      role="row"
      className={cn(estilos.chamadasGrade, estilos.chamadaLinha)}
      data-selecionada={selecionada || undefined}
      onClick={onAbrir}
    >
      <div role="cell" className={estilos.direcao} data-direcao={chamada.direcao}>
        <ChipCanal canal={chamada.canal} />
        <span title={direcao}>
          <IconeFrontendV2 nome={iconeDaDirecao} />
        </span>
      </div>
      <div role="cell" className="min-w-0">
        <div className={estilos.retornoNome}>
          <button
            type="button"
            className={cn(estilos.forte, estilos.reticencias, "text-left")}
            aria-label={preencher(t.abrir, { nome: chamada.contato.nome })}
            onClick={(evento) => {
              evento.stopPropagation();
              onAbrir();
            }}
          >
            {chamada.contato.nome}
          </button>
          {chamada.contato.ehLead && <SeloLead />}
          {chamada.video && <span className={estilos.seloVideo}>{t.video}</span>}
        </div>
        <div className={cn(estilos.texto2, estilos.mono, estilos.reticencias)}>{chamada.contato.numero}</div>
      </div>
      <div role="cell" className="min-w-0">
        <div className={estilos.reticencias}>{quemAtendeu}</div>
        {detalheDoAtendente && <div className={estilos.texto2}>{detalheDoAtendente}</div>}
      </div>
      <div role="cell">{formatarHora(chamada.inicio)}</div>
      <div role="cell" className={chamada.esperaSegundos > META_DE_ESPERA_SEGUNDOS ? estilos.esperaAlta : undefined}>
        {dur(chamada.esperaSegundos)}
      </div>
      <div role="cell" className="font-medium">{chamada.duracaoSegundos > 0 ? dur(chamada.duracaoSegundos) : textos.detalhe.semValor}</div>
      <div role="cell"><PilulaStatus status={chamada.status} /></div>
      <div role="cell" className="min-w-0">
        <CelulaDaGravacao chamada={chamada} fonte={fonte} podeOuvir={podeOuvir} />
      </div>
      <div role="cell" className={estilos.seta} aria-hidden>
        <IconeFrontendV2 nome="arrow-right-s-line" />
      </div>
    </div>
  );
}

function CelulaDaGravacao({ chamada, fonte, podeOuvir }: { chamada: Chamada; fonte: FonteDeTelefonia; podeOuvir: boolean }) {
  const t = useTextosTelefonia().chamadas;
  if (chamada.canal === "interno") return <span className={estilos.semGravacao}>{t.semGravacaoInterna}</span>;
  if (!chamada.temGravacao) return <span className={estilos.semGravacao}>{t.semAudio}</span>;
  if (!podeOuvir) {
    return (
      <span className={estilos.semGravacao}>
        <IconeFrontendV2 nome="lock-line" /> {t.gravacaoRestrita}
      </span>
    );
  }
  return <PlayerDeGravacao gravacaoId={chamada.id} duracaoSegundos={chamada.duracaoSegundos} fonte={fonte} canal={chamada.canal} />;
}
