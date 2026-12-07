"use client";

import { Fragment } from "react";

import { IconeFrontendV2, type NomeIconeFrontendV2 } from "@/components/shell/icone-frontend-v2";
import type { TextosTelefonia } from "@/lib/config/schema-telefonia";
import { LIMIARES_DE_OCUPACAO, melhorDaLinha, resumirOcupacao, taxaDeAtendimento, type NivelDeOcupacao } from "@/lib/telefonia/calculos";
import { formatarDuracao, formatarNumero, formatarPercentual } from "@/lib/telefonia/formatacao";
import type { CanalDeCliente, MetricasDoCanal, OcupacaoDasLinhas } from "@/lib/telefonia/tipos";
import { cn } from "@/lib/utils";

import { estilos, preencher, useTextosTelefonia } from "./apoio";

interface LinhaDoComparativo {
  rotulo: string;
  fixo: string;
  whatsapp: string;
  melhor: CanalDeCliente | null;
}

export function ComparativoDeCanais({ metricas }: { metricas: Record<CanalDeCliente, MetricasDoCanal> }) {
  const textos = useTextosTelefonia();
  const t = textos.comparativo;
  const { fixo, whatsapp } = metricas;
  const dur = (s: number) => formatarDuracao(s, textos.formatos);
  const taxaFixo = taxaDeAtendimento(fixo);
  const taxaWhatsapp = taxaDeAtendimento(whatsapp);
  const linhas: LinhaDoComparativo[] = [
    { rotulo: t.ligacoes, fixo: formatarNumero(fixo.total), whatsapp: formatarNumero(whatsapp.total), melhor: melhorDaLinha(fixo.total, whatsapp.total, true) },
    {
      rotulo: t.recebidasFeitas,
      fixo: preencher(t.par, { a: formatarNumero(fixo.recebidas), b: formatarNumero(fixo.feitas) }),
      whatsapp: preencher(t.par, { a: formatarNumero(whatsapp.recebidas), b: formatarNumero(whatsapp.feitas) }),
      melhor: null,
    },
    {
      rotulo: t.atendimento,
      fixo: formatarPercentual(taxaFixo, textos.formatos),
      whatsapp: formatarPercentual(taxaWhatsapp, textos.formatos),
      melhor: melhorDaLinha(taxaFixo, taxaWhatsapp, true),
    },
    { rotulo: t.conversa, fixo: dur(fixo.conversaMediaSegundos), whatsapp: dur(whatsapp.conversaMediaSegundos), melhor: null },
    {
      rotulo: t.espera,
      fixo: dur(fixo.esperaMediaSegundos),
      whatsapp: dur(whatsapp.esperaMediaSegundos),
      melhor: melhorDaLinha(fixo.esperaMediaSegundos, whatsapp.esperaMediaSegundos, false),
    },
    { rotulo: t.gravadas, fixo: formatarNumero(fixo.gravadas), whatsapp: formatarNumero(whatsapp.gravadas), melhor: null },
    {
      rotulo: t.videos,
      fixo: fixo.videos === null ? t.semValor : formatarNumero(fixo.videos),
      whatsapp: whatsapp.videos === null ? t.semValor : formatarNumero(whatsapp.videos),
      melhor: null,
    },
  ];

  return (
    <section className={cn(estilos.cartao, estilos.comparativo)} aria-label={t.titulo}>
      <h2 className={estilos.cartaoTitulo}>{t.titulo}</h2>
      <p className={estilos.cartaoSub}>{t.subtitulo}</p>
      <div className={estilos.comparativoGrade}>
        <div />
        <div data-coluna data-cabecalho="fixo"><IconeFrontendV2 nome="phone-line" />{textos.canais.fixo}</div>
        <div data-coluna data-cabecalho="whatsapp"><IconeFrontendV2 nome="whatsapp-line" />{textos.canais.whatsapp}</div>
        {linhas.map((linha) => (
          <Fragment key={linha.rotulo}>
            <div>{linha.rotulo}</div>
            <div data-coluna data-melhor={linha.melhor === "fixo" || undefined}>{linha.fixo}</div>
            <div data-coluna data-melhor={linha.melhor === "whatsapp" || undefined}>{linha.whatsapp}</div>
          </Fragment>
        ))}
      </div>
    </section>
  );
}

type TextosDaOcupacao = TextosTelefonia["ocupacao"];

const ICONE_DO_NIVEL: Record<NivelDeOcupacao, NomeIconeFrontendV2> = {
  alto: "error-warning-line",
  medio: "alert-line",
  baixo: "checkbox-circle-line",
};

type UsoDaCelula = "livre" | "normal" | "quase" | "cheia";

export function usoDaCelula(linha: number, pico: number, capacidade: number): UsoDaCelula {
  if (linha > pico) return "livre";
  if (pico >= capacidade) return "cheia";
  return pico === capacidade - 1 ? "quase" : "normal";
}

export function OcupacaoDeLinhas({ ocupacao, recebidasNoFixo }: { ocupacao: OcupacaoDasLinhas; recebidasNoFixo: number }) {
  const textos = useTextosTelefonia();
  const t = textos.ocupacao;
  const { capacidade } = ocupacao;
  const resumo = resumirOcupacao(ocupacao, recebidasNoFixo);
  const linhasDeCima = Array.from({ length: capacidade }, (_, i) => capacidade - i);
  const veredito = {
    alto: { chip: t.chipAlto, titulo: t.tituloAlto },
    medio: { chip: t.chipMedio, titulo: t.tituloMedio },
    baixo: { chip: t.chipBaixo, titulo: t.tituloBaixo },
  }[resumo.nivel];

  return (
    <section className={cn(estilos.cartao, estilos.ocupacao)} aria-label={t.titulo}>
      <h2 className={estilos.cartaoTitulo}>{t.titulo}</h2>
      <p className={estilos.cartaoSub}>{preencher(t.subtitulo, { n: capacidade })}</p>
      <div className={estilos.ocupacaoGrade} role="img" aria-label={t.rotuloGrade}>
        {ocupacao.horas.map((hora) => {
          const dica = preencher(t.dica, { h: hora.hora, pico: hora.pico, capacidade });
          return (
            <div
              key={hora.hora}
              className={estilos.ocupacaoColuna}
              title={hora.bloqueios ? preencher(t.dicaBloqueios, { dica, n: hora.bloqueios }) : dica}
            >
              <span className={estilos.ocupacaoBloqueio}>{hora.bloqueios > 0 ? hora.bloqueios : ""}</span>
              {linhasDeCima.map((linha) => (
                <span key={linha} className={estilos.ocupacaoCelula} data-uso={usoDaCelula(linha, hora.pico, capacidade)} />
              ))}
              <span className={estilos.ocupacaoHora}>{preencher(t.hora, { h: hora.hora })}</span>
            </div>
          );
        })}
      </div>
      <div className={estilos.ocupacaoLegenda}>
        <span><span className={estilos.ocupacaoCelula} data-uso="livre" />{t.livre}</span>
        <span><span className={estilos.ocupacaoCelula} data-uso="normal" />{t.emUso}</span>
        <span><span className={estilos.ocupacaoCelula} data-uso="cheia" />{t.lotada}</span>
        <span><strong>{t.marcadorBloqueio}</strong>{t.bloqueios}</span>
      </div>
      <div className={estilos.tiles}>
        <Tile
          rotulo={t.lotadaTile}
          valor={formatarPercentual(ocupacao.percentualDoExpedienteLotado, textos.formatos)}
          apoio={preencher(t.lotadaApoio, { n: capacidade })}
          ruim={ocupacao.percentualDoExpedienteLotado >= LIMIARES_DE_OCUPACAO.lotadoAlto}
        />
        <Tile
          rotulo={t.bloqueiosTile}
          valor={formatarNumero(resumo.bloqueios)}
          apoio={preencher(t.bloqueiosApoio, { valor: formatarPercentual(resumo.percentualBloqueado, textos.formatos) })}
          ruim={resumo.percentualBloqueado >= LIMIARES_DE_OCUPACAO.bloqueioAlto}
        />
        <Tile
          rotulo={t.mediaTile}
          valor={formatarPercentual(ocupacao.ocupacaoMediaPercentual, textos.formatos)}
          apoio={preencher(t.mediaApoio, { linhas: ocupacao.linhasMediasEmUso.toLocaleString("pt-BR"), capacidade })}
        />
      </div>
      <div className={estilos.veredito}>
        <span className={estilos.chipVeredito} data-nivel={resumo.nivel}>
          <IconeFrontendV2 nome={ICONE_DO_NIVEL[resumo.nivel]} />
          {veredito.chip}
        </span>
        <span>
          <strong className="font-semibold">{veredito.titulo}.</strong>{" "}
          {textoDoVeredito(resumo.nivel, resumo.horasLotadas, resumo.bloqueios, capacidade, t)}
        </span>
      </div>
    </section>
  );
}

function listarHoras(horas: number[], t: TextosDaOcupacao): string {
  const rotulos = horas.map((h) => preencher(t.hora, { h }));
  if (rotulos.length <= 1) return rotulos[0] ?? "";
  return preencher(t.ultimaHora, { lista: rotulos.slice(0, -1).join(", "), ultima: rotulos[rotulos.length - 1] });
}

export function textoDoVeredito(
  nivel: NivelDeOcupacao,
  horasLotadas: number[],
  bloqueios: number,
  capacidade: number,
  t: TextosDaOcupacao,
): string {
  if (nivel === "baixo") return preencher(t.textoBaixo, { n: capacidade - 1 });
  const complemento = nivel === "alto" ? t.complementoAlto : t.complementoMedio;
  if (horasLotadas.length === 0) return complemento;
  const lotado = preencher(t.textoLotado, {
    capacidade,
    horas: listarHoras(horasLotadas, t),
    bloqueios: formatarNumero(bloqueios),
  });
  return `${lotado} ${complemento}`;
}

function Tile({ rotulo, valor, apoio, ruim }: { rotulo: string; valor: string; apoio: string; ruim?: boolean }) {
  return (
    <div className={estilos.tile}>
      <span>{rotulo}</span>
      <strong data-ruim={ruim || undefined}>{valor}</strong>
      <small>{apoio}</small>
    </div>
  );
}
