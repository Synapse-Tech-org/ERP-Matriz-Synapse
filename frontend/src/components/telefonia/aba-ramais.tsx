"use client";

import { IconeFrontendV2 } from "@/components/shell/icone-frontend-v2";
import { formatarDuracao, formatarHora, formatarIdade, formatarNumero, minutosDesde } from "@/lib/telefonia/formatacao";
import type { Periodo } from "@/lib/telefonia/periodo";
import type { FonteDeTelefonia } from "@/lib/telefonia/porta";
import type { GrupoDeToque, PainelDeRamais, Ramal, RecadoDeCaixaPostal } from "@/lib/telefonia/tipos";
import { useRamaisDaTelefonia } from "@/lib/telefonia/use-telefonia";
import { cn } from "@/lib/utils";

import { BlocoComEstado, EstadoVazio, estilos, preencher, useTextosTelefonia } from "./apoio";
import { PlayerDeGravacao } from "./player-gravacao";

/** Registro SIP acima disso fica destacado (áudio pode picotar). */
const LATENCIA_ALTA_MS = 80;

type Props = { fonte: FonteDeTelefonia; periodo: Periodo; hoje: Date; podeOuvir: boolean };

export function AbaRamais({ fonte, periodo, hoje, podeOuvir }: Props) {
  const consulta = useRamaisDaTelefonia(fonte, periodo, hoje);
  return (
    <BlocoComEstado consulta={consulta} linhas={6}>
      {(painel) => <PainelRamais painel={painel} fonte={fonte} podeOuvir={podeOuvir} agora={hoje} />}
    </BlocoComEstado>
  );
}

function PainelRamais({ painel, fonte, podeOuvir, agora }: { painel: PainelDeRamais; fonte: FonteDeTelefonia; podeOuvir: boolean; agora: Date }) {
  const t = useTextosTelefonia().ramais;
  const registrados = painel.ramais.filter((ramal) => ramal.registrado).length;

  return (
    <div className={estilos.ramaisLayout}>
      <div className={estilos.ramaisPrincipal}>
        <div className={estilos.ramaisResumo}>
          <span>
            <span className={estilos.pontoConectado} aria-hidden />
            {preencher(t.registrados, { n: registrados, total: painel.ramais.length })}
          </span>
          <span>{t.nota}</span>
        </div>
        {painel.ramais.length === 0 ? (
          <div className={estilos.cartao}><EstadoVazio titulo={t.vazio} /></div>
        ) : (
          <div className={estilos.ramaisGrade}>
            {painel.ramais.map((ramal) => <CartaoDoRamal key={ramal.numero} ramal={ramal} />)}
          </div>
        )}
      </div>
      <aside className={estilos.ramaisLateral}>
        <GruposDeToque grupos={painel.grupos} ramais={painel.ramais} />
        <CaixaPostal recados={painel.recados} fonte={fonte} podeOuvir={podeOuvir} agora={agora} />
      </aside>
    </div>
  );
}

function CartaoDoRamal({ ramal }: { ramal: Ramal }) {
  const textos = useTextosTelefonia();
  const t = textos.ramais;
  const dur = (s: number) => formatarDuracao(s, textos.formatos);
  const latenciaAlta = ramal.latenciaMs !== null && ramal.latenciaMs > LATENCIA_ALTA_MS;
  const aparelho = !ramal.registrado && ramal.offlineDesde
    ? preencher(t.offlineDesde, { aparelho: ramal.aparelho, hora: formatarHora(ramal.offlineDesde) })
    : ramal.aparelho;
  const estatisticas = [
    { rotulo: t.chamadas, valor: ramal.contagens.total },
    { rotulo: t.recebidas, valor: ramal.contagens.recebidas },
    { rotulo: t.feitas, valor: ramal.contagens.feitas },
    { rotulo: t.perdidas, valor: ramal.contagens.perdidas, ruim: ramal.contagens.perdidas > 0 },
  ];

  return (
    <article className={cn(estilos.cartao, estilos.ramal)} data-offline={!ramal.registrado || undefined} aria-label={ramal.posicao}>
      <div className={estilos.ramalTopo}>
        <span className={estilos.ramalNumero}>{ramal.numero}</span>
        <div>
          <div className={estilos.cartaoTitulo}>{ramal.posicao}</div>
          <div className={cn(estilos.cartaoSub, estilos.reticencias)}>{ramal.usuario}</div>
        </div>
        <span className={estilos.registro} data-registrado={String(ramal.registrado)}>
          {ramal.registrado ? t.registrado : t.offline}
        </span>
      </div>
      <div className={estilos.ramalAparelho}>
        <IconeFrontendV2 nome="phone-line" />
        <span className={estilos.reticencias}>{aparelho}</span>
        <span className={estilos.espacador} />
        {ramal.latenciaMs !== null && (
          <span className={cn(estilos.mono, latenciaAlta && estilos.latenciaAlta)} title={t.latenciaRotulo}>
            {preencher(t.latencia, { ms: ramal.latenciaMs })}
          </span>
        )}
      </div>
      <div className={estilos.ramalStats}>
        {estatisticas.map((item) => (
          <div key={item.rotulo}>
            <span>{item.rotulo}</span>
            <strong data-ruim={item.ruim || undefined}>{formatarNumero(item.valor)}</strong>
          </div>
        ))}
      </div>
      <div className={estilos.ramalRodape}>
        <span>{t.falado} <strong>{dur(ramal.faladoSegundos)}</strong></span>
        <span aria-hidden>·</span>
        <span>{t.media} <strong>{dur(ramal.mediaSegundos)}</strong></span>
        {ramal.recados > 0 && (
          <span className={estilos.recadosPilula}>
            <IconeFrontendV2 nome="mail-volume-line" />
            {preencher(ramal.recados === 1 ? t.recado : t.recados, { n: ramal.recados })}
          </span>
        )}
      </div>
    </article>
  );
}

function GruposDeToque({ grupos, ramais }: { grupos: GrupoDeToque[]; ramais: Ramal[] }) {
  const t = useTextosTelefonia().ramais;
  const porNumero = new Map(ramais.map((ramal) => [ramal.numero, ramal]));

  return (
    <section className={estilos.cartao} aria-label={t.gruposTitulo}>
      <div className={estilos.cartaoCabecalho}>
        <div className="min-w-0 flex-1">
          <h2 className={estilos.cartaoTitulo}>{t.gruposTitulo}</h2>
          <p className={estilos.cartaoSub}>{t.gruposSubtitulo}</p>
        </div>
      </div>
      <div className={estilos.ramaisLateralCorpo}>
        {grupos.length === 0 && <EstadoVazio titulo={t.gruposVazio} />}
        {grupos.map((grupo) => (
          <div key={grupo.numero} className={estilos.grupo}>
            <div className={estilos.grupoTopo}>
              <strong className="flex-1">{grupo.nome}</strong>
              <span className={estilos.grupoNumero}>{grupo.numero}</span>
            </div>
            <div className={estilos.grupoMeta}>
              {grupo.modo === "simultaneo"
                ? preencher(t.simultaneo, { s: grupo.toqueSegundos ?? 0 })
                : preencher(t.sequencial, { numero: grupo.numeroPrincipal ?? "" })}
            </div>
            <div className={estilos.membros}>
              {grupo.membros.map((numero) => {
                const ramal = porNumero.get(numero);
                const nome = ramal?.usuario.split(" ")[0] ?? "";
                return (
                  <span key={numero} className={estilos.membro} data-registrado={ramal?.registrado || undefined}>
                    {nome ? preencher(t.membro, { ramal: numero, nome }) : numero}
                  </span>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function CaixaPostal({
  recados,
  fonte,
  podeOuvir,
  agora,
}: {
  recados: RecadoDeCaixaPostal[];
  fonte: FonteDeTelefonia;
  podeOuvir: boolean;
  agora: Date;
}) {
  const textos = useTextosTelefonia();
  const t = textos.ramais;
  const novos = recados.filter((recado) => recado.novo).length;

  return (
    <section className={estilos.cartao} aria-label={t.caixaPostal}>
      <div className={estilos.cartaoCabecalho}>
        <div className="min-w-0 flex-1">
          <h2 className={estilos.cartaoTitulo}>{t.caixaPostal}</h2>
          <p className={estilos.cartaoSub}>{t.caixaPostalSubtitulo}</p>
        </div>
        {novos > 0 && <span className={estilos.recadosPilula}>{preencher(t.novos, { n: novos })}</span>}
      </div>
      <div className={estilos.ramaisLateralCorpo}>
        {recados.length === 0 && <EstadoVazio titulo={t.recadosVazio} />}
        {recados.map((recado) => (
          <div key={recado.id} className={estilos.recado}>
            <div className={estilos.recadoTopo}>
              <span>{recado.de}</span>
              <span className={estilos.texto2}>
                {preencher(t.recadoDe, { ramal: recado.ramal, quando: formatarIdade(minutosDesde(recado.recebidoEm, agora), textos.formatos) })}
              </span>
            </div>
            {podeOuvir ? (
              <PlayerDeGravacao
                gravacaoId={recado.id}
                duracaoSegundos={recado.duracaoSegundos}
                fonte={fonte}
                variante="recado"
                rotuloOuvir={textos.player.ouvirRecado}
                rotuloPausar={textos.player.pausarRecado}
              />
            ) : (
              <span className={estilos.semGravacao}>
                <IconeFrontendV2 nome="lock-line" /> {textos.chamadas.gravacaoRestrita}
              </span>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
