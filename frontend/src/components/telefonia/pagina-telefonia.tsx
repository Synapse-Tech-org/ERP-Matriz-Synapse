"use client";

import { useEffect, useRef } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

import { CabecalhoListaV2 } from "@/components/shell/cabecalho-lista-v2";
import { IconeFrontendV2, type NomeIconeFrontendV2 } from "@/components/shell/icone-frontend-v2";
import listaV2 from "@/components/shell/lista-v2.module.css";
import { ErroDeCarregamento } from "@/components/ui/erro-de-carregamento";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuthStore } from "@/lib/auth/auth-store";
import { useTextos } from "@/lib/config/textos-provider";
import { FILTROS_DE_CANAL, FILTROS_DE_STATUS, type FiltroDeCanal, type FiltroDeStatus } from "@/lib/telefonia/calculos";
import { formatarNumero } from "@/lib/telefonia/formatacao";
import { periodoDaUrl, periodoParaUrl, type PeriodoDaTela } from "@/lib/telefonia/periodo";
import type { EstadoDaConexao } from "@/lib/telefonia/tipos";
import {
  useChamadasDaTelefonia,
  useConexaoDaTelefonia,
  useFonteDeTelefonia,
  useHoje,
  useRamaisDaTelefonia,
} from "@/lib/telefonia/use-telefonia";
import { cn } from "@/lib/utils";

import { AbaChamadas } from "./aba-chamadas";
import { AbaRamais } from "./aba-ramais";
import { AbaVisaoGeral } from "./aba-visao-geral";
import { estilos, podeOuvirGravacoes, preencher, useTextosTelefonia } from "./apoio";
import { ProvedorDeReproducao } from "./player-gravacao";
import { SeletorDePeriodo } from "./seletor-periodo";

export type AbaDaTelefonia = "geral" | "chamadas" | "ramais";
const ABAS: readonly AbaDaTelefonia[] = ["geral", "chamadas", "ramais"];
const ICONE_DA_ABA: Record<AbaDaTelefonia, NomeIconeFrontendV2> = {
  geral: "dashboard-3-line",
  chamadas: "voiceprint-line",
  ramais: "router-line",
};

function daLista<T extends string>(valor: string | null, opcoes: readonly T[], padrao: T): T {
  return valor !== null && (opcoes as readonly string[]).includes(valor) ? (valor as T) : padrao;
}

/** Aba, período e filtros vivem na URL: o link compartilhado abre a mesma visão. */
function useEstadoNaUrl() {
  const parametros = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const aba = daLista(parametros.get("aba"), ABAS, "geral");
  const periodo = periodoDaUrl(parametros.get("periodo"));
  const canal = daLista<FiltroDeCanal>(parametros.get("canal"), FILTROS_DE_CANAL, "todos");
  const status = daLista<FiltroDeStatus>(parametros.get("status"), FILTROS_DE_STATUS, "todas");

  function atualizar(mudancas: Record<string, string | null>) {
    const proximos = new URLSearchParams(parametros.toString());
    for (const [chave, valor] of Object.entries(mudancas)) {
      if (valor === null) proximos.delete(chave);
      else proximos.set(chave, valor);
    }
    const consulta = proximos.toString();
    router.replace(consulta ? `${pathname}?${consulta}` : pathname, { scroll: false });
  }

  return { aba, periodo, canal, status, atualizar };
}

export function PaginaTelefonia() {
  const textos = useTextos();
  const t = textos.telefonia;
  const hoje = useHoje();
  const estado = useEstadoNaUrl();
  const titulo = t.abas[estado.aba];

  return (
    <section className={cn(listaV2.pagina)} data-layout="v2">
      <CabecalhoListaV2 titulo={titulo} grupo={textos.menu.grupoPrincipal} trilha={[t.titulo]} busca={t.buscaGlobal} />
      <ProvedorDeReproducao>
        <ConteudoDaTelefonia estado={estado} hoje={hoje} />
      </ProvedorDeReproducao>
    </section>
  );
}

function textoDoPeriodoAnterior(periodo: PeriodoDaTela, hoje: Date, t: ReturnType<typeof useTextosTelefonia>["comparacao"]): string {
  switch (periodo.tipo) {
    case "hoje":
      return t.hoje;
    case "7d":
      return t.seteDias;
    case "30d":
      return t.trintaDias;
    case "ano":
      return preencher(t.ano, { ano: hoje.getFullYear() - 1 });
    case "intervalo":
      return t.intervalo;
  }
}

export function SeloDeConexao({ estado }: { estado: EstadoDaConexao }) {
  const t = useTextosTelefonia().conexao;
  const fixo = estado.fixo === "conectado";
  const whatsapp = estado.whatsapp === "conectado";
  const texto = fixo && whatsapp ? t.ambos : fixo ? t.soFixo : whatsapp ? t.soWhatsapp : t.nenhum;
  return (
    <span className={estilos.pilulaConectado} data-completo={fixo && whatsapp}>
      <span className={estilos.pontoConectado} aria-hidden />
      {texto}
    </span>
  );
}

function ConteudoDaTelefonia({ estado, hoje }: { estado: ReturnType<typeof useEstadoNaUrl>; hoje: Date }) {
  const t = useTextosTelefonia();
  const papel = useAuthStore((auth) => auth.papel);
  const fonte = useFonteDeTelefonia();
  const conexao = useConexaoDaTelefonia(fonte.data);
  const abasRef = useRef<HTMLDivElement>(null);
  const chamadas = useChamadasDaTelefonia(fonte.data, estado.periodo, hoje);
  const ramais = useRamaisDaTelefonia(fonte.data, estado.periodo, hoje);
  const { aba, periodo, canal, status, atualizar } = estado;
  const anterior = textoDoPeriodoAnterior(periodo, hoje, t.comparacao);
  const subtitulo = aba === "geral" ? preencher(t.subtitulos.geral, { anterior }) : t.subtitulos[aba];
  // Em tela estreita as abas rolam na horizontal: a ativa sempre volta para a área visível,
  // inclusive quando a página abre direto numa aba pela URL. A aba cresce depois do primeiro
  // desenho (o contador chega com os dados e a fonte de ícones carrega depois), então ela volta
  // para a vista a cada mudança de tamanho, não só na troca de aba.
  useEffect(() => {
    const ativa = abasRef.current?.querySelector<HTMLElement>("[aria-selected='true']");
    if (!ativa) return;
    const mostrar = () => ativa.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    mostrar();
    if (typeof ResizeObserver === "undefined") return;
    const observador = new ResizeObserver(mostrar);
    observador.observe(ativa);
    return () => observador.disconnect();
  }, [aba]);
  const contadores: Record<AbaDaTelefonia, number | undefined> = {
    geral: undefined,
    chamadas: chamadas.data?.total,
    ramais: ramais.data?.ramais.length,
  };

  return (
    <div className={estilos.corpo}>
      <div className={estilos.cabecalho}>
        <div className={estilos.cabecalhoTexto}>
          <h1 className={estilos.titulo}>
            {t.titulo}
            {conexao.data && <SeloDeConexao estado={conexao.data} />}
          </h1>
          <p className={estilos.subtitulo}>{subtitulo}</p>
        </div>
        <div className={estilos.controles}>
          <div ref={abasRef} className={estilos.segmentado} role="tablist" aria-label={t.abas.rotulo}>
            {ABAS.map((opcao) => (
              <button
                key={opcao}
                type="button"
                role="tab"
                id={`telefonia-aba-${opcao}`}
                aria-controls="telefonia-painel"
                aria-selected={aba === opcao}
                onClick={() => atualizar({ aba: opcao === "geral" ? null : opcao })}
              >
                <IconeFrontendV2 nome={ICONE_DA_ABA[opcao]} />
                {t.abas[opcao]}
                {contadores[opcao] !== undefined && <span className={estilos.contador}>{formatarNumero(contadores[opcao])}</span>}
              </button>
            ))}
          </div>
          <SeletorDePeriodo periodo={periodo} hoje={hoje} onChange={(novo) => atualizar({ periodo: periodoParaUrl(novo) })} />
        </div>
      </div>

      {fonte.data?.modo === "demonstracao" && (
        <div className={estilos.banner} role="note">
          <IconeFrontendV2 nome="error-warning-line" />
          <span>
            <strong>{t.demonstracao.titulo}.</strong> {t.demonstracao.descricao}
          </span>
        </div>
      )}

      <div id="telefonia-painel" role="tabpanel" aria-labelledby={`telefonia-aba-${aba}`} className={estilos.painelDaAba}>
        {fonte.isError && <ErroDeCarregamento mensagem={t.erro} onTentarNovamente={() => fonte.refetch()} />}
        {fonte.isPending && <Skeleton className="h-64 w-full rounded-2xl" />}
        {fonte.data && aba === "geral" && (
          <AbaVisaoGeral
            fonte={fonte.data}
            periodo={periodo}
            hoje={hoje}
            anterior={anterior}
            onVerPerdidas={() => atualizar({ aba: "chamadas", status: "perdidas", canal: null })}
          />
        )}
        {fonte.data && aba === "chamadas" && (
          <AbaChamadas
            fonte={fonte.data}
            periodo={periodo}
            hoje={hoje}
            canal={canal}
            status={status}
            podeOuvir={podeOuvirGravacoes(papel)}
            onFiltros={(filtros) => atualizar({
              ...(filtros.canal !== undefined && { canal: filtros.canal === "todos" ? null : filtros.canal }),
              ...(filtros.status !== undefined && { status: filtros.status === "todas" ? null : filtros.status }),
            })}
          />
        )}
        {fonte.data && aba === "ramais" && (
          <AbaRamais fonte={fonte.data} periodo={periodo} hoje={hoje} podeOuvir={podeOuvirGravacoes(papel)} />
        )}
      </div>
    </div>
  );
}
