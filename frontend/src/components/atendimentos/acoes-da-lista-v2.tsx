"use client";

import type { RefObject } from "react";
import Link from "next/link";

import { CentralDeAvisos } from "@/components/notificacoes/central-de-avisos";
import { IconeFrontendV2 } from "@/components/shell/icone-frontend-v2";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { OpcoesDaJanela } from "@/lib/atendimento/opcoes-da-janela-filtros";
import { useTextos } from "@/lib/config/textos-provider";

import { JanelaDeFiltros, type EtapaDaJanela } from "./janela-filtros";

type Props = {
  menu: {
    /** Mesma condição do menu antigo: some quando Finalizados já é uma aba da faixa (sem acesso duplicado). */
    mostrarFinalizados: boolean;
    podeFinalizarEmLote: boolean;
    /** Gestão › Configurações gerais: só para quem consegue abrir aquela aba (E243). */
    mostrarConfiguracoes: boolean;
    finalizarDesabilitado: boolean;
    onVerFinalizados: () => void;
    onFinalizarEmMassa: () => void;
  };
  /** Ausente na aba Interno, como o botão Filtros de antes. */
  filtros?: {
    aberto: boolean;
    onAbertoChange: (aberto: boolean) => void;
    ancora: RefObject<HTMLElement | null>;
    opcoes: () => OpcoesDaJanela;
    etapa?: EtapaDaJanela;
    onLimpar: () => void;
  };
  grupos?: { onNovaConversa: () => void; onNovoGrupo: () => void };
  /** Mesmo destino do antigo clique no título: `onVoltarPainel` da página. */
  onPainel?: () => void;
  onNovaLigacao?: () => void;
  onNovoAtendimento?: () => void;
};

const CLASSE_BOTAO = "min-h-10 min-w-10";

/**
 * Header da lista no V2 (E236 §6): à esquerda ⋯ e sino; à direita Filtros, Grupos internos,
 * Painel de atendimentos, Nova ligação e + Novo atendimento. O V1 não passa por aqui.
 */
export function AcoesDaListaV2({ menu, filtros, grupos, onPainel, onNovaLigacao, onNovoAtendimento }: Props) {
  const catalogo = useTextos();
  const textos = catalogo.atendimentos;
  const temAcoesDaLista = menu.mostrarFinalizados || menu.podeFinalizarEmLote;

  return (
    <div data-slot="lista-conversas-acoes" data-layout="v2" className="flex w-full min-w-0 items-center">
      {/* Sem item nenhum para o perfil, o ⋯ não aparece: abriria um menu vazio. */}
      {(temAcoesDaLista || menu.mostrarConfiguracoes) && (
        <DropdownMenu>
          <DropdownMenuTrigger data-slot="lista-conversas-menu" aria-label={textos.finalizar.todosMenu} title={textos.lista.maisOpcoes}>
            <IconeFrontendV2 nome="more-fill" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="min-w-64">
            {temAcoesDaLista && (
              <DropdownMenuGroup>
                <DropdownMenuLabel>{textos.lista.menuTitulo}</DropdownMenuLabel>
                {menu.mostrarFinalizados && (
                  <DropdownMenuItem onClick={menu.onVerFinalizados}>
                    <IconeFrontendV2 nome="archive-line" />
                    {textos.lista.finalizados}
                  </DropdownMenuItem>
                )}
                {menu.podeFinalizarEmLote && (
                  <DropdownMenuItem onClick={menu.onFinalizarEmMassa} disabled={menu.finalizarDesabilitado}>
                    <IconeFrontendV2 nome="checkbox-multiple-line" />
                    {textos.finalizar.todos}
                  </DropdownMenuItem>
                )}
              </DropdownMenuGroup>
            )}
            {temAcoesDaLista && menu.mostrarConfiguracoes && <DropdownMenuSeparator />}
            {menu.mostrarConfiguracoes && (
              <DropdownMenuItem render={<Link href="/gestao?aba=geral" />}>
                <IconeFrontendV2 nome="settings-3-line" />
                {textos.lista.configuracoes}
                <span className="ml-auto text-muted-foreground"><IconeFrontendV2 nome="arrow-right-up-line" /></span>
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      <CentralDeAvisos mostrarContagem />
      <span data-slot="lista-conversas-espaco" aria-hidden className="min-w-0 flex-1" />
      {filtros && (
        <JanelaDeFiltros
          aberto={filtros.aberto}
          onAbertoChange={filtros.onAbertoChange}
          ancora={filtros.ancora}
          opcoes={filtros.opcoes}
          etapa={filtros.etapa}
          onLimpar={filtros.onLimpar}
          gatilho={(
            <Button type="button" data-slot="lista-filtros" variant="outline" size="icon-sm" className={CLASSE_BOTAO}
              aria-label={textos.lista.filtros}>
              <IconeFrontendV2 nome="filter-3-line" />
            </Button>
          )}
        />
      )}
      {grupos && (
        <DropdownMenu>
          <DropdownMenuTrigger data-slot="lista-grupos-internos" aria-label={textos.lista.gruposInternos} title={textos.lista.gruposInternos}>
            <IconeFrontendV2 nome="group-line" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-60">
            <DropdownMenuItem onClick={grupos.onNovaConversa}>
              <IconeFrontendV2 nome="chat-new-line" />
              {catalogo.chatInterno.novaConversa}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={grupos.onNovoGrupo}>
              <IconeFrontendV2 nome="group-line" />
              {textos.lista.novoGrupoInterno}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      {onPainel && (
        <Button type="button" data-slot="lista-visao-geral" variant="outline" size="icon-sm" className={CLASSE_BOTAO}
          aria-label={catalogo.painelOperacional.voltar} title={textos.lista.painel} onClick={onPainel}>
          <IconeFrontendV2 nome="line-chart-line" />
        </Button>
      )}
      {onNovaLigacao && (
        <Button type="button" data-slot="nova-ligacao" variant="outline" size="icon-sm" className={CLASSE_BOTAO}
          aria-label={catalogo.telefonia.janela.entrada.novaLigacao} title={catalogo.telefonia.janela.entrada.novaLigacao}
          onClick={onNovaLigacao}>
          <IconeFrontendV2 nome="phone-line" />
        </Button>
      )}
      {onNovoAtendimento && (
        <Button type="button" data-slot="novo-atendimento" variant="outline" size="icon-sm" className={CLASSE_BOTAO}
          aria-label={textos.novoContato.botao} title={textos.novoContato.botao} onClick={onNovoAtendimento}>
          <IconeFrontendV2 nome="add-line" />
        </Button>
      )}
    </div>
  );
}
