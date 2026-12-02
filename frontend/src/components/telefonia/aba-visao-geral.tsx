"use client";

import type { Periodo } from "@/lib/telefonia/periodo";
import type { FonteDeTelefonia } from "@/lib/telefonia/porta";
import { useAgoraDaTelefonia, usePainelDaTelefonia } from "@/lib/telefonia/use-telefonia";

import { BlocoComEstado, estilos } from "./apoio";
import { CartoesDeMetricas } from "./cartoes-metricas";
import { ComparativoDeCanais, OcupacaoDeLinhas } from "./comparativo-ocupacao";
import { FaixaAgora } from "./faixa-agora";
import { GraficoDeLigacoes } from "./grafico-ligacoes";
import { PorAtendente } from "./por-atendente";
import { RetornosPendentes } from "./retornos-pendentes";

type Props = {
  fonte: FonteDeTelefonia;
  periodo: Periodo;
  hoje: Date;
  anterior: string;
  onVerPerdidas: () => void;
};

export function AbaVisaoGeral({ fonte, periodo, hoje, anterior, onVerPerdidas }: Props) {
  const agora = useAgoraDaTelefonia(fonte);
  const painel = usePainelDaTelefonia(fonte, periodo, hoje);

  return (
    <>
      <BlocoComEstado consulta={agora} linhas={1}>
        {(dados) => <FaixaAgora dados={dados} />}
      </BlocoComEstado>
      <BlocoComEstado consulta={painel} linhas={10}>
        {(dados) => (
          <>
            <CartoesDeMetricas painel={dados} anterior={anterior} onVerPerdidas={onVerPerdidas} />
            <div className={estilos.linhaGrafico}>
              <GraficoDeLigacoes serie={dados.serie} />
              <RetornosPendentes retornos={dados.retornos} agora={hoje} />
            </div>
            <div className={estilos.linhaAnalise}>
              <ComparativoDeCanais metricas={dados.metricas} />
              <OcupacaoDeLinhas ocupacao={dados.ocupacao} recebidasNoFixo={dados.metricas.fixo.recebidas} />
              <PorAtendente atendentes={dados.atendentes} />
            </div>
          </>
        )}
      </BlocoComEstado>
    </>
  );
}
