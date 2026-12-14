"use client";

import Link from "next/link";
import type { ReactNode } from "react";

import { CabecalhoListaV2 } from "@/components/shell/cabecalho-lista-v2";
import { IconeFrontendV2 } from "@/components/shell/icone-frontend-v2";
import { SeloEmBreve } from "@/components/ui/selo-em-breve";
import lista from "@/components/shell/lista-v2.module.css";
import { useCapacidades } from "@/lib/gestao/use-capacidades";
import { useTextos } from "@/lib/config/textos-provider";

import estilos from "./automacao-v2.module.css";

const GRUPOS = [
  { id: "grupoAssistente", abas: ["geral", "personalidade", "conhecimento", "distribuicao"] },
  { id: "grupoMensagens", abas: ["sistema", "followUp", "fidelizacao", "finalizacao"] },
] as const;

const ICONES = {
  geral: "sparkling-2-line",
  personalidade: "sparkling-2-line",
  conhecimento: "table-line",
  distribuicao: "user-shared-line",
  sistema: "chat-settings-line",
  followUp: "repeat-line",
  fidelizacao: "heart-3-line",
  finalizacao: "chat-settings-line",
  avancado: "chat-settings-line",
  observacoesConsultas: "calendar-line",
  confirmacoesConsultas: "calendar-line",
} as const;

export type AbaAutomacaoV2 = keyof typeof ICONES;

export function MolduraAutomacaoV2({ aba, clinica = false, administrador = false, onSelecionar, resumo, children }: {
  aba: AbaAutomacaoV2;
  clinica?: boolean;
  /** Só administrador vê a aba Avançado. */
  administrador?: boolean;
  onSelecionar: (aba: AbaAutomacaoV2) => void;
  resumo: ReactNode;
  children: ReactNode;
}) {
  const textos = useTextos();
  const t = textos.automacao;
  const v2 = t.v2;
  const capacidades = useCapacidades();
  const abaClinica = aba === "observacoesConsultas" || aba === "confirmacoesConsultas";
  const rotuloClinico = abaClinica ? t[aba] : undefined;
  const pagina = abaClinica
    ? rotuloClinico ?? { rotulo: v2.menu.geral, ...v2.paginas.geral }
    : { rotulo: v2.menu[aba], ...v2.paginas[aba] };
  const grupoAtual = GRUPOS.find(({ abas }) => abas.some((item) => item === aba));

  const botao = (item: Exclude<AbaAutomacaoV2, "observacoesConsultas" | "confirmacoesConsultas">) => (
    <button key={item} type="button" aria-current={aba === item ? "page" : undefined} onClick={() => onSelecionar(item)}>
      <IconeFrontendV2 nome={ICONES[item]} />
      {v2.menu[item]}
      {item === "personalidade" && t.emBreve && <SeloEmBreve texto={t.emBreve.selo} className="ml-auto" />}
    </button>
  );

  return (
    <section data-layout="v2" className={lista.pagina + " " + estilos.pagina}>
      <CabecalhoListaV2 titulo={pagina.rotulo} grupo={textos.menu.grupoGestao}
        trilha={grupoAtual ? [t.titulo, v2.menu[grupoAtual.id]] : [t.titulo]} busca={textos.gestao.v2.buscaGlobal} />
      <div className={estilos.grade}>
        <aside className={estilos.lateral}>
          <p className={estilos.titulo}>{t.titulo}</p>
          {resumo}
          <nav aria-label={t.titulo} className={estilos.menu}>
            {GRUPOS.map(({ id, abas }) => (
              <div key={id} className={estilos.grupo} role="group" aria-label={v2.menu[id]}>
                <p>{v2.menu[id]}</p>
                {abas.map(botao)}
              </div>
            ))}
            {clinica && (
              <div className={estilos.grupo}>
                {(["confirmacoesConsultas", "observacoesConsultas"] as const).map((item) => {
                  const rotulo = t[item]?.rotulo;
                  return rotulo && (
                    <button key={item} type="button" aria-current={aba === item ? "page" : undefined}
                      onClick={() => onSelecionar(item)}>
                      <IconeFrontendV2 nome={ICONES[item]} />{rotulo}
                    </button>
                  );
                })}
              </div>
            )}
            {administrador && <div className={`${estilos.grupo} ${estilos.grupoAvancado}`}>{botao("avancado")}</div>}
          </nav>
        </aside>
        <div className={estilos.conteudo}>
          <header className={estilos.cabecalho}>
            <div>
              <h1 className={estilos.titulo}>{pagina.titulo}</h1>
              <p>{pagina.descricao}</p>
            </div>
            {aba === "distribuicao" && capacidades.pode("equipe.ver") && (
              <Link href="/gestao">{v2.distribuicao.verEquipe} <IconeFrontendV2 nome="arrow-right-up-line" /></Link>
            )}
          </header>
          {children}
        </div>
      </div>
    </section>
  );
}
