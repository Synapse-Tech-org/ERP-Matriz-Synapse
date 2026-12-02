"use client";

import { useId } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import type { TextosTelefonia } from "@/lib/config/schema-telefonia";
import { indiceDoPico, totalDoPonto } from "@/lib/telefonia/calculos";
import { formatarNumero } from "@/lib/telefonia/formatacao";
import type { PontoDaSerie, SerieDeLigacoes, UnidadeDaSerie } from "@/lib/telefonia/tipos";
import { cn } from "@/lib/utils";

import { EstadoVazio, estilos, preencher, useTextosTelefonia } from "./apoio";

const DIA_CURTO = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit" });
const DIA_LONGO = new Intl.DateTimeFormat("pt-BR", { weekday: "short", day: "2-digit", month: "short" });
const MES_CURTO = new Intl.DateTimeFormat("pt-BR", { month: "short" });
const MES_LONGO = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric" });
/** Até 16 rótulos no eixo, como no mockup. */
const ROTULOS_NO_EIXO = 16;

function dataDoPonto(inicio: string): Date {
  const [data, hora] = inicio.split("T");
  const [ano, mes, dia] = data.split("-").map(Number);
  return new Date(ano, mes - 1, dia ?? 1, hora ? Number(hora) : 0);
}

function semPonto(texto: string): string {
  return texto.replaceAll(".", "");
}

export function rotulosDoPonto(ponto: PontoDaSerie, unidade: UnidadeDaSerie, textos: TextosTelefonia["grafico"]) {
  const data = dataDoPonto(ponto.inicio);
  if (unidade === "hora") {
    const h = data.getHours();
    return { eixo: preencher(textos.hora, { h }), titulo: preencher(textos.intervaloHora, { h, proxima: h + 1 }), pico: preencher(textos.hora, { h }) };
  }
  if (unidade === "dia") {
    const longo = semPonto(DIA_LONGO.format(data));
    return { eixo: DIA_CURTO.format(data), titulo: longo, pico: longo };
  }
  const longo = MES_LONGO.format(data);
  return { eixo: semPonto(MES_CURTO.format(data)), titulo: longo, pico: longo };
}

/** Topo do eixo arredondado no passo do mockup (10/20/50/100) e quatro marcas. */
export function marcasDoEixo(maior: number): number[] {
  const bruto = Math.max(maior, 1);
  const passo = bruto <= 40 ? 10 : bruto <= 80 ? 20 : bruto <= 200 ? 50 : 100;
  const topo = Math.ceil(bruto / passo) * passo;
  return [0, Math.round(topo / 3), Math.round((topo * 2) / 3), topo];
}

interface LinhaDoGrafico {
  eixo: string;
  titulo: string;
  fixo: number;
  whatsapp: number;
  perdidas: number;
}

export function GraficoDeLigacoes({ serie, className }: { serie: SerieDeLigacoes; className?: string }) {
  const textos = useTextosTelefonia().grafico;
  const hachura = `hachura-${useId().replaceAll(":", "")}`;
  const linhas: LinhaDoGrafico[] = serie.pontos.map((ponto) => {
    const { eixo, titulo } = rotulosDoPonto(ponto, serie.unidade, textos);
    return {
      eixo,
      titulo,
      fixo: ponto.fixoAtendidas,
      whatsapp: ponto.whatsappAtendidas,
      perdidas: ponto.fixoPerdidas + ponto.whatsappPerdidas,
    };
  });
  const totais = serie.pontos.map(totalDoPonto);
  const vazio = totais.every((total) => total === 0);
  const titulo = serie.unidade === "hora" ? textos.porHora : serie.unidade === "dia" ? textos.porDia : textos.porMes;
  const pico = vazio ? null : serie.pontos[indiceDoPico(serie.pontos)];
  const modeloDoPico = serie.unidade === "hora" ? textos.picoHora : serie.unidade === "dia" ? textos.picoDia : textos.picoMes;
  const textoDoPico = pico
    ? preencher(modeloDoPico, { rotulo: rotulosDoPonto(pico, serie.unidade, textos).pico, n: formatarNumero(totalDoPonto(pico)) })
    : textos.vazio;
  const marcas = marcasDoEixo(Math.max(0, ...totais));
  const intervaloDosRotulos = Math.max(0, Math.ceil(linhas.length / ROTULOS_NO_EIXO) - 1);

  return (
    <section className={cn(estilos.cartao, estilos.grafico, className)} aria-label={titulo}>
      <div className={estilos.graficoTopo}>
        <div className="min-w-0 flex-1">
          <h2 className={estilos.cartaoTitulo}>{titulo}</h2>
          <p className={estilos.cartaoSub}>{textoDoPico}</p>
        </div>
        <div className={estilos.legenda}>
          <span><i className={estilos.amostra} data-serie="fixo" />{textos.fixo}</span>
          <span><i className={estilos.amostra} data-serie="whatsapp" />{textos.whatsapp}</span>
          <span><i className={estilos.amostra} data-serie="perdidas" />{textos.perdidas}</span>
        </div>
      </div>
      {vazio ? (
        <EstadoVazio titulo={textos.vazio} />
      ) : (
        <div className={estilos.graficoArea} role="img" aria-label={`${titulo}. ${textoDoPico}`}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={linhas} margin={{ top: 4, right: 0, bottom: 0, left: -18 }} barCategoryGap={linhas.length > 24 ? 1 : "18%"}>
              <defs>
                <pattern id={hachura} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                  <rect width="6" height="6" fill="var(--chamada-perdida)" />
                  <line x1="0" y1="0" x2="0" y2="6" stroke="var(--telefonia-faixa-texto)" strokeOpacity={0.35} strokeWidth={3} />
                </pattern>
              </defs>
              <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="eixo"
                tickLine={false}
                axisLine={false}
                interval={intervaloDosRotulos}
                tick={{ fontSize: 11.5, fill: "var(--muted-foreground)" }}
              />
              <YAxis
                ticks={marcas}
                domain={[0, marcas[marcas.length - 1]]}
                tickLine={false}
                axisLine={false}
                tick={{ fontSize: 11.5, fill: "var(--muted-foreground)" }}
              />
              <Tooltip cursor={{ fill: "var(--muted)", opacity: 0.6 }} content={<DicaDoGrafico textos={textos} />} />
              <Bar dataKey="fixo" stackId="ligacoes" fill="var(--canal-fixo)" radius={3} isAnimationActive={false} />
              <Bar dataKey="whatsapp" stackId="ligacoes" fill="var(--canal-whatsapp)" radius={3} isAnimationActive={false} />
              <Bar dataKey="perdidas" stackId="ligacoes" fill={`url(#${hachura})`} radius={3} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </section>
  );
}

type PropsDaDica = {
  textos: TextosTelefonia["grafico"];
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: LinhaDoGrafico }>;
};

function DicaDoGrafico({ textos, active, payload }: PropsDaDica) {
  const linha = payload?.[0]?.payload;
  if (!active || !linha) return null;
  const total = linha.fixo + linha.whatsapp + linha.perdidas;
  const itens = [
    { serie: "fixo", rotulo: textos.fixoAtendidas, valor: linha.fixo },
    { serie: "whatsapp", rotulo: textos.whatsappAtendidas, valor: linha.whatsapp },
    { serie: "perdidas", rotulo: textos.perdidas, valor: linha.perdidas },
  ];
  return (
    <div className={estilos.dica}>
      <strong>{preencher(textos.dicaTitulo, { rotulo: linha.titulo, n: formatarNumero(total) })}</strong>
      {itens.map((item) => (
        <div key={item.serie} className={estilos.dicaLinha}>
          <i className={estilos.amostra} data-serie={item.serie} />
          <span>{item.rotulo}</span>
          <strong>{formatarNumero(item.valor)}</strong>
        </div>
      ))}
    </div>
  );
}
