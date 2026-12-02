"use client";

import { IconeFrontendV2 } from "@/components/shell/icone-frontend-v2";
import { MINUTOS_DE_RETORNO_ATRASADO } from "@/lib/telefonia/calculos";
import { formatarIdade, minutosDesde } from "@/lib/telefonia/formatacao";
import type { RetornoPendente } from "@/lib/telefonia/tipos";
import { cn } from "@/lib/utils";

import { BotaoLigar, ChipCanal, EstadoVazio, estilos, preencher, SeloLead, useTextosTelefonia } from "./apoio";

export function RetornosPendentes({ retornos, agora }: { retornos: RetornoPendente[]; agora: Date }) {
  const textos = useTextosTelefonia();
  const t = textos.retornos;

  return (
    <section className={cn(estilos.cartao, estilos.retornos)} aria-label={t.titulo}>
      <div className={estilos.cartaoCabecalho}>
        <div className="min-w-0 flex-1">
          <h2 className={estilos.cartaoTitulo}>{t.titulo}</h2>
          <p className={estilos.cartaoSub}>{t.subtitulo}</p>
        </div>
        <span className={estilos.contadorPerdidas}>{retornos.length}</span>
      </div>
      {retornos.length === 0 ? (
        <EstadoVazio titulo={t.vazio} ajuda={t.vazioAjuda} />
      ) : (
        <ul className={estilos.retornosLista}>
          {retornos.map((retorno) => {
            const minutos = minutosDesde(retorno.perdidaEm, agora);
            const nome = retorno.nome ?? retorno.numero;
            return (
              <li key={retorno.id} className={estilos.retorno}>
                <ChipCanal canal={retorno.canal} />
                <div className={estilos.retornoTexto}>
                  <div className={estilos.retornoNome}>
                    <span>{nome}</span>
                    {retorno.ehLead && <SeloLead />}
                  </div>
                  <div className={estilos.retornoMeta}>
                    {retorno.nome ? `${retorno.numero} · ${retorno.nota}` : retorno.nota}
                  </div>
                </div>
                <span className={estilos.idade} data-atrasado={minutos >= MINUTOS_DE_RETORNO_ATRASADO || undefined}>
                  {formatarIdade(minutos, textos.formatos)}
                </span>
                <BotaoLigar
                  alvo={{ nome, numero: retorno.numero, canal: retorno.canal, ramal: null, ehLead: retorno.ehLead }}
                  rotulo={preencher(t.ligarRotulo, { nome })}
                >
                  <IconeFrontendV2 nome={retorno.canal === "whatsapp" ? "whatsapp-line" : "phone-line"} />
                  {t.ligar}
                </BotaoLigar>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
