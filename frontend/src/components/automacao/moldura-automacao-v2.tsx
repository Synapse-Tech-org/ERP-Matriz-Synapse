"use client";

import Link from "next/link";
import type { ReactNode } from "react";

import { CabecalhoListaV2 } from "@/components/shell/cabecalho-lista-v2";
import { IconeFrontendV2 } from "@/components/shell/icone-frontend-v2";
import lista from "@/components/shell/lista-v2.module.css";
import { useCapacidades } from "@/lib/gestao/use-capacidades";
import { useTextos } from "@/lib/config/textos-provider";

import estilos from "./automacao-v2.module.css";

const GRUPOS = [
  { id: "grupoAssistente", abas: ["personalidade", "conhecimento", "produtos", "distribuicao", "geral"] },
  { id: "grupoMensagens", abas: ["sistema", "envio", "followUp", "fidelizacao"] },
] as const;

const ICONES = {
  personalidade: "sparkling-2-line",
  geral: "filter-2-line",
  conhecimento: "table-line",
  produtos: "shopping-bag-3-line",
  distribuicao: "user-shared-line",
  sistema: "chat-settings-line",
  envio: "mail-send-line",
  followUp: "repeat-line",
  fidelizacao: "heart-3-line",
  avancado: "tools-line",
  observacoesConsultas: "file-list-3-line",
  confirmacoesConsultas: "calendar-check-line",
} as const;

export type AbaAutomacaoV2 = keyof typeof ICONES;

export const ABA_PADRAO = "personalidade" satisfies AbaAutomacaoV2;

export function MolduraAutomacaoV2({ aba, clinica = false, administrador = false, produtos = false, contagens = {}, onSelecionar, resumo, children }: {
  aba: AbaAutomacaoV2;
  clinica?: boolean;
  /** Flag `automacao_produtos`: desligada, a aba Produtos não existe. */
  produtos?: boolean;
  /** Só administrador vê a aba Avançado. */
  administrador?: boolean;
  /** Números ao lado do item do menu; aba sem número não mostra nada. */
  contagens?: Partial<Record<AbaAutomacaoV2, string>>;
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
    ? rotuloClinico ?? v2.paginas[ABA_PADRAO]
    : v2.paginas[aba];
  const grupoAtual = GRUPOS.find(({ abas }) => abas.some((item) => item === aba));

  const botao = (item: Exclude<AbaAutomacaoV2, "observacoesConsultas" | "confirmacoesConsultas">) => (
    <button key={item} type="button" aria-current={aba === item ? "page" : undefined} onClick={() => onSelecionar(item)}>
      <IconeFrontendV2 nome={ICONES[item]} />
      {v2.menu[item]}
      {contagens[item] && <span className={estilos.contagemDoMenu} aria-hidden>{contagens[item]}</span>}
    </button>
  );

  return (
    <section data-layout="v2" className={lista.pagina + " " + estilos.pagina}>
      <CabecalhoListaV2 titulo={pagina.titulo} grupo={textos.menu.grupoGestao}
        trilha={grupoAtual ? [t.titulo, v2.menu[grupoAtual.id]] : [t.titulo]} busca={textos.gestao.v2.buscaGlobal} />
      <div className={estilos.grade}>
        <aside className={estilos.lateral}>
          <p className={estilos.titulo}>{t.titulo}</p>
          {resumo}
          <nav aria-label={t.titulo} className={estilos.menu}>
            {GRUPOS.map(({ id, abas }) => (
              <div key={id} className={estilos.grupo} role="group" aria-label={v2.menu[id]}>
                <p>{v2.menu[id]}</p>
                {abas.filter((item) => produtos || item !== "produtos").map(botao)}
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
