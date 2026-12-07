"use client";

import type { ReactElement, ReactNode, RefObject } from "react";
import { Popover as PopoverPrimitive } from "@base-ui/react/popover";

import { IconeFrontendV2 } from "@/components/shell/icone-frontend-v2";
import { AvatarIniciais } from "@/components/ui/avatar-iniciais";
import { Seletor } from "@/components/ui/seletor";
import type { OpcaoDeFiltro, OpcoesDaJanela } from "@/lib/atendimento/opcoes-da-janela-filtros";
import { useTextos } from "@/lib/config/textos-provider";

import estilos from "./janela-filtros.module.css";

export type EtapaDaJanela = {
  valor: string;
  opcoes: { valor: string; rotulo: string }[];
  onChange: (valor: string) => void;
};

type Props = {
  aberto: boolean;
  onAbertoChange: (aberto: boolean) => void;
  /** O botão Filtros do header; o "+" dos chips abre a mesma janela pelo estado `aberto`. */
  gatilho: ReactElement;
  /** A janela centraliza sob a linha do header, como no mockup. */
  ancora?: RefObject<HTMLElement | null>;
  /** Montadas só com a janela aberta: fechada, nada da janela é calculado. */
  opcoes: () => OpcoesDaJanela;
  /** Etapa não está no mockup; continua aqui para o filtro existente não sumir do V2. */
  etapa?: EtapaDaJanela;
  onLimpar: () => void;
};

/** Janela Filtros do header de Atendimentos V2 (E236 §6). Só apresenta: quem filtra é a lista. */
export function JanelaDeFiltros({ aberto, onAbertoChange, gatilho, ancora, opcoes, etapa, onLimpar }: Props) {
  return (
    <PopoverPrimitive.Root open={aberto} onOpenChange={onAbertoChange}>
      <PopoverPrimitive.Trigger render={gatilho} />
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Positioner anchor={ancora} side="bottom" align="center" sideOffset={8} collisionPadding={12} className={estilos.posicionador}>
          <ConteudoDaJanela opcoes={opcoes} etapa={etapa} onLimpar={onLimpar} onFechar={() => onAbertoChange(false)} />
        </PopoverPrimitive.Positioner>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}

function ConteudoDaJanela({ opcoes, etapa, onLimpar, onFechar }: Pick<Props, "opcoes" | "etapa" | "onLimpar"> & { onFechar: () => void }) {
  const catalogo = useTextos();
  const t = catalogo.atendimentos.janelaFiltros;
  const { situacoes, atendentes } = opcoes();

  function escolher(opcao: OpcaoDeFiltro) {
    opcao.aoEscolher();
    onFechar();
  }

  return (
    <PopoverPrimitive.Popup data-slot="janela-filtros" aria-label={t.titulo} className={estilos.janela}>
      <Secao titulo={t.situacao}>
        {situacoes.map((opcao) => <Linha key={opcao.chave} opcao={opcao} onEscolher={escolher} />)}
      </Secao>
      <hr className={estilos.divisor} />
      <Secao titulo={t.atendente}>
        <div className={estilos.rolagem}>
          {atendentes.length === 0
            ? <p className={estilos.vazio}>{t.vazio}</p>
            : atendentes.map((opcao) => <Linha key={opcao.chave} opcao={opcao} onEscolher={escolher} />)}
        </div>
      </Secao>
      {etapa && etapa.opcoes.length > 0 && (
        <>
          <hr className={estilos.divisor} />
          <Secao titulo={t.etapa}>
            <div className={estilos.etapa}>
              <Seletor className="w-full" valor={etapa.valor} placeholder={t.etapa} ariaLabel={t.etapa}
                opcoes={etapa.opcoes} onChange={etapa.onChange} />
            </div>
          </Secao>
        </>
      )}
      <hr className={estilos.divisor} />
      <button type="button" data-slot="janela-filtros-limpar" className={estilos.limpar}
        onClick={() => { onLimpar(); onFechar(); }}>
        <IconeFrontendV2 nome="filter-off-line" />
        {catalogo.painelOperacional.limpar}
      </button>
    </PopoverPrimitive.Popup>
  );
}

function Secao({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={titulo}>
      <div className={estilos.secao} aria-hidden>{titulo}</div>
      {children}
    </div>
  );
}

function Linha({ opcao, onEscolher }: { opcao: OpcaoDeFiltro; onEscolher: (opcao: OpcaoDeFiltro) => void }) {
  return (
    <button
      type="button"
      className={estilos.linha}
      data-pessoa={opcao.pessoa ? true : undefined}
      aria-pressed={opcao.ativo}
      disabled={opcao.indisponivel !== undefined}
      title={opcao.indisponivel}
      onClick={() => onEscolher(opcao)}
    >
      {opcao.pessoa
        ? <AvatarIniciais id={opcao.pessoa.id} nome={opcao.rotulo} fotoUrl={opcao.pessoa.fotoUrl} className={estilos.avatar} />
        : opcao.icone && <IconeFrontendV2 nome={opcao.icone} />}
      <span className={estilos.rotulo}>{opcao.rotulo}</span>
      {opcao.contagem !== undefined && <span className={estilos.contagem}>{opcao.contagem}</span>}
    </button>
  );
}
