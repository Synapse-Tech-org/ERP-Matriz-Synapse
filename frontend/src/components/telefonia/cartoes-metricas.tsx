"use client";

import { IconeFrontendV2, type NomeIconeFrontendV2 } from "@/components/shell/icone-frontend-v2";
import { META_DE_ESPERA_SEGUNDOS, somarCanais, taxaDeAtendimento } from "@/lib/telefonia/calculos";
import {
  formatarDuracao,
  formatarNumero,
  formatarPercentual,
  formatarVariacao,
  type TipoDeVariacao,
} from "@/lib/telefonia/formatacao";
import type { MetricasDoCanal, PainelDaTelefonia } from "@/lib/telefonia/tipos";
import { cn } from "@/lib/utils";

import { estilos, preencher, useTextosTelefonia } from "./apoio";

type TomDoIcone = "fixo" | "atendida" | "perdida" | "interna" | "caixa";

interface DivisaoPorCanal {
  fixo: number;
  whatsapp: number;
  rotuloFixo: string;
  rotuloWhatsapp: string;
}

interface Cartao {
  chave: string;
  rotulo: string;
  icone: NomeIconeFrontendV2;
  tom: TomDoIcone;
  valor: string;
  unidade?: string;
  apoio: string;
  apoioEmAlerta?: boolean;
  variacao: number;
  tipoDaVariacao: TipoDeVariacao;
  /** `true`: subir é bom; `false`: cair é bom (perdidas, espera); `null`: sem juízo (volume, duração). */
  subirEhBom: boolean | null;
  divisao: DivisaoPorCanal;
  acao?: { rotulo: string; executar: () => void };
}

type Props = {
  painel: PainelDaTelefonia;
  anterior: string;
  onVerPerdidas: () => void;
};

export function CartoesDeMetricas({ painel, anterior, onVerPerdidas }: Props) {
  const { cartoes, canais, formatos } = useTextosTelefonia();
  const { fixo, whatsapp } = painel.metricas;
  const total = somarCanais(fixo, whatsapp);
  const atendidasDo = (m: MetricasDoCanal) => m.recebidas - m.perdidas;
  const pct = (m: MetricasDoCanal) => formatarPercentual(taxaDeAtendimento(m), formatos);
  const dur = (s: number) => formatarDuracao(s, formatos);
  const divisao = (a: number, b: number, ra: string, rb: string): DivisaoPorCanal => ({
    fixo: a,
    whatsapp: b,
    rotuloFixo: preencher(cartoes.divisao, { canal: canais.fixo, valor: ra }),
    rotuloWhatsapp: preencher(cartoes.divisao, { canal: canais.whatsapp, valor: rb }),
  });

  const lista: Cartao[] = [
    {
      chave: "ligacoes",
      rotulo: cartoes.ligacoes,
      icone: "phone-line",
      tom: "fixo",
      valor: formatarNumero(total.total),
      apoio: preencher(cartoes.ligacoesApoio, { recebidas: formatarNumero(total.recebidas), feitas: formatarNumero(total.feitas) }),
      variacao: painel.variacao.totalPercentual,
      tipoDaVariacao: "percentual",
      subirEhBom: null,
      divisao: divisao(fixo.total, whatsapp.total, formatarNumero(fixo.total), formatarNumero(whatsapp.total)),
    },
    {
      chave: "atendidas",
      rotulo: cartoes.atendidas,
      icone: "customer-service-2-line",
      tom: "atendida",
      valor: pct(total),
      apoio: preencher(cartoes.atendidasApoio, { atendidas: formatarNumero(atendidasDo(total)), recebidas: formatarNumero(total.recebidas) }),
      variacao: painel.variacao.atendimentoPontos,
      tipoDaVariacao: "pontos",
      subirEhBom: true,
      divisao: divisao(atendidasDo(fixo), atendidasDo(whatsapp), pct(fixo), pct(whatsapp)),
    },
    {
      chave: "perdidas",
      rotulo: cartoes.perdidas,
      icone: "phone-find-line",
      tom: "perdida",
      valor: formatarNumero(total.perdidas),
      apoio: preencher(cartoes.perdidasApoio, { n: painel.retornos.length }),
      apoioEmAlerta: painel.retornos.length > 0,
      variacao: painel.variacao.perdidas,
      tipoDaVariacao: "quantidade",
      subirEhBom: false,
      divisao: divisao(fixo.perdidas, whatsapp.perdidas, formatarNumero(fixo.perdidas), formatarNumero(whatsapp.perdidas)),
      acao: { rotulo: cartoes.perdidasAcao, executar: onVerPerdidas },
    },
    {
      chave: "duracao",
      rotulo: cartoes.duracao,
      icone: "time-line",
      tom: "interna",
      valor: dur(total.conversaMediaSegundos),
      apoio: cartoes.duracaoApoio,
      variacao: painel.variacao.conversaSegundos,
      tipoDaVariacao: "segundos",
      subirEhBom: null,
      divisao: divisao(fixo.conversaMediaSegundos, whatsapp.conversaMediaSegundos, dur(fixo.conversaMediaSegundos), dur(whatsapp.conversaMediaSegundos)),
    },
    {
      chave: "espera",
      rotulo: cartoes.espera,
      icone: "timer-flash-line",
      tom: "caixa",
      valor: dur(total.esperaMediaSegundos),
      unidade: cartoes.esperaUnidade,
      apoio: preencher(cartoes.esperaApoio, { meta: dur(META_DE_ESPERA_SEGUNDOS) }),
      variacao: painel.variacao.esperaSegundos,
      tipoDaVariacao: "segundos",
      subirEhBom: false,
      divisao: divisao(fixo.esperaMediaSegundos, whatsapp.esperaMediaSegundos, dur(fixo.esperaMediaSegundos), dur(whatsapp.esperaMediaSegundos)),
    },
  ];

  const dicaDaVariacao = preencher(cartoes.variacao, { anterior });
  return (
    <div className={estilos.cartoes}>
      {lista.map((cartao) => <CartaoDeMetrica key={cartao.chave} cartao={cartao} dicaDaVariacao={dicaDaVariacao} />)}
    </div>
  );
}

/** Verde quando a mudança é boa (ou neutra de juízo, como no mockup), vermelho quando piora. */
export function qualidadeDaVariacao(valor: number, subirEhBom: boolean | null): "true" | "false" | "neutro" {
  if (valor === 0) return "neutro";
  if (subirEhBom === null) return "true";
  return (valor > 0) === subirEhBom ? "true" : "false";
}

function CartaoDeMetrica({ cartao, dicaDaVariacao }: { cartao: Cartao; dicaDaVariacao: string }) {
  const { formatos } = useTextosTelefonia();
  const soma = cartao.divisao.fixo + cartao.divisao.whatsapp || 1;
  const conteudo = (
    <>
      <div className={estilos.metricaTopo}>
        <span className={estilos.metricaIcone} data-tom={cartao.tom}>
          <IconeFrontendV2 nome={cartao.icone} />
        </span>
        <span className={estilos.metricaRotulo}>{cartao.rotulo}</span>
        <span className={estilos.variacao} data-bom={qualidadeDaVariacao(cartao.variacao, cartao.subirEhBom)} title={dicaDaVariacao}>
          <IconeFrontendV2 nome={cartao.variacao < 0 ? "arrow-right-down-line" : "arrow-right-up-line"} />
          {formatarVariacao(cartao.variacao, cartao.tipoDaVariacao, formatos)}
        </span>
      </div>
      <div className={estilos.metricaValor}>
        <strong>{cartao.valor}</strong>
        {cartao.unidade && <span>{cartao.unidade}</span>}
      </div>
      <div className={estilos.metricaApoio} data-alerta={cartao.apoioEmAlerta || undefined}>{cartao.apoio}</div>
      <div className={estilos.divisao}>
        <div className={estilos.divisaoBarra} aria-hidden>
          {cartao.divisao.fixo > 0 && <span data-canal="fixo" style={{ flex: cartao.divisao.fixo / soma }} />}
          {cartao.divisao.whatsapp > 0 && <span data-canal="whatsapp" style={{ flex: cartao.divisao.whatsapp / soma }} />}
        </div>
        <div className={estilos.divisaoLegenda}>
          <span>{cartao.divisao.rotuloFixo}</span>
          <span>{cartao.divisao.rotuloWhatsapp}</span>
        </div>
      </div>
    </>
  );

  if (cartao.acao) {
    return (
      <button type="button" className={cn(estilos.cartao, estilos.metrica)} title={cartao.acao.rotulo} onClick={cartao.acao.executar}>
        {conteudo}
      </button>
    );
  }
  return <div className={cn(estilos.cartao, estilos.metrica)}>{conteudo}</div>;
}
