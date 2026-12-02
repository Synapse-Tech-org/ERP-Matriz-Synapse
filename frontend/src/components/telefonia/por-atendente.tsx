"use client";

import { useState } from "react";

import { IconeFrontendV2 } from "@/components/shell/icone-frontend-v2";
import { atendidasDo, mediaDo, ordenarAtendentes, type CriterioDeAtendente } from "@/lib/telefonia/calculos";
import { formatarDuracao, formatarNumero } from "@/lib/telefonia/formatacao";
import type { DesempenhoDoAtendente } from "@/lib/telefonia/tipos";
import { cn, iniciaisDoNome } from "@/lib/utils";

import { EstadoVazio, estilos, preencher, useTextosTelefonia } from "./apoio";

/** Perdidas a partir de 10% do que o atendente recebeu ganham destaque. */
const PARCELA_DE_PERDIDAS_EM_ALERTA = 0.1;

export function PorAtendente({ atendentes }: { atendentes: DesempenhoDoAtendente[] }) {
  const textos = useTextosTelefonia();
  const t = textos.atendentes;
  const [criterio, setCriterio] = useState<CriterioDeAtendente>("atendidas");
  const ordenados = ordenarAtendentes(atendentes, criterio);
  const dur = (s: number) => formatarDuracao(s, textos.formatos);

  const ordenavel = (chave: CriterioDeAtendente, rotulo: string) => {
    const ativo = criterio === chave;
    return (
      <div role="columnheader" aria-sort={ativo ? "descending" : "none"}>
        <button type="button" data-ativo={ativo || undefined} onClick={() => setCriterio(chave)}>
          {rotulo}
          {ativo && <IconeFrontendV2 nome="arrow-down-s-fill" />}
        </button>
      </div>
    );
  };

  return (
    <section className={cn(estilos.cartao, estilos.atendentes)} aria-label={t.titulo}>
      <div className={estilos.cartaoCabecalho}>
        <div className="min-w-0 flex-1">
          <h2 className={estilos.cartaoTitulo}>{t.titulo}</h2>
          <p className={estilos.cartaoSub}>{t.subtitulo}</p>
        </div>
      </div>
      {atendentes.length === 0 ? (
        <EstadoVazio titulo={t.vazio} />
      ) : (
        <div className={estilos.atendentesRolagem}>
          <div role="table" aria-label={t.titulo}>
            <div role="row" className={cn(estilos.atendentesGrade, estilos.atendentesCabecalho)}>
              <div role="columnheader">{t.atendente}</div>
              {ordenavel("atendidas", t.atendidas)}
              <div role="columnheader">{t.divisao}</div>
              {ordenavel("perdidas", t.perdidas)}
              {ordenavel("falado", t.falado)}
              {ordenavel("media", t.media)}
            </div>
            {ordenados.map((atendente) => {
              const atendidas = atendidasDo(atendente);
              const soma = atendente.fixo + atendente.whatsapp || 1;
              const recebidas = atendidas + atendente.perdidas;
              const perdidasAltas = recebidas > 0 && atendente.perdidas / recebidas >= PARCELA_DE_PERDIDAS_EM_ALERTA;
              return (
                <div key={atendente.id} role="row" className={cn(estilos.atendentesGrade, estilos.atendenteLinha)}>
                  <div role="cell">
                    <span className={estilos.avatar} aria-hidden>{iniciaisDoNome(atendente.nome)}</span>
                    <div className="min-w-0">
                      <div className={cn(estilos.forte, estilos.reticencias)}>{atendente.nome}</div>
                      <div className={cn(estilos.texto2, estilos.mono)}>{preencher(t.ramal, { n: atendente.ramal })}</div>
                    </div>
                  </div>
                  <div role="cell" className={estilos.forte}>{formatarNumero(atendidas)}</div>
                  <div role="cell" className="flex min-w-0 items-center gap-2">
                    <div className={cn(estilos.divisaoBarra, "flex-1")} aria-hidden>
                      {atendente.fixo > 0 && <span data-canal="fixo" style={{ flex: atendente.fixo / soma }} />}
                      {atendente.whatsapp > 0 && <span data-canal="whatsapp" style={{ flex: atendente.whatsapp / soma }} />}
                    </div>
                    <span className={estilos.texto2}>{preencher(textos.comparativo.par, { a: atendente.fixo, b: atendente.whatsapp })}</span>
                  </div>
                  <div role="cell" className={perdidasAltas ? estilos.perdidasAltas : undefined}>{formatarNumero(atendente.perdidas)}</div>
                  <div role="cell">{dur(atendente.faladoSegundos)}</div>
                  <div role="cell">{dur(mediaDo(atendente))}</div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
