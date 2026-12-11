"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { QueryClientContext, useMutation, useQueryClient } from "@tanstack/react-query";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { IconeFrontendV2, type NomeIconeFrontendV2 } from "@/components/shell/icone-frontend-v2";
import { ErroDeApi } from "@/lib/api/errors";
import { acoesOperacionaisPermitidas } from "@/lib/atendimento/acoes-do-atendimento";
import { definirMarcaDoCartao, type MarcaDoCartao } from "@/lib/atendimento/api";
import { atualizarPainelDeAtendimentos } from "@/lib/atendimento/atualizacao-do-painel";
import { aplicarMarcaNoCache, CHAVE_SILENCIADOS } from "@/lib/atendimento/marcas-do-cartao";
import type { AtendimentoResumo, ResultadoVenda, StatusAtendimento } from "@/lib/atendimento/types";
import { useFinalizarAtendimento } from "@/lib/atendimento/use-transferir-finalizar";
import { useTextos } from "@/lib/config/textos-provider";
import { useMeuUsuario } from "@/lib/equipe/use-equipe";
import { useCapacidades } from "@/lib/gestao/use-capacidades";
import { cn } from "@/lib/utils";

import { DialogoResultadoVenda } from "./dialogo-resultado-venda";

/** O atendimento sobre o qual o menu age: o mesmo que o card abre (o ativo, ou o próprio ciclo). */
export interface AlvoDoMenu {
  atendimentoId: string;
  leadNome: string;
  status: StatusAtendimento;
  naoLidas: number;
  marcadaNaoLida: boolean;
  fixado: boolean;
  silenciado: boolean;
  convitePendente: boolean;
  /** Ausente na fila operacional: aí o servidor decide e o 422 abre a mesma escolha de resultado. */
  emNegociacao?: boolean;
  resultadoVenda?: ResultadoVenda | null;
}

interface AcoesDoCartao {
  alternarMarca: (alvo: AlvoDoMenu, marca: MarcaDoCartao, ligada: boolean) => void;
  pedirTransferencia: (atendimentoId: string) => void;
  aoFinalizar: (resumo: AtendimentoResumo, alvo: AlvoDoMenu) => void;
  avisar: (texto: string, icone: NomeIconeFrontendV2) => void;
  /** Conta de teste é somente leitura: o servidor recusaria as marcas, então elas não aparecem. */
  podeMarcar: boolean;
}

const AcoesDoCartaoContext = createContext<AcoesDoCartao | null>(null);

/** Só a lista do layout V2 fornece o contexto: fora dele o card não mostra menu nem indicadores. */
export function useAcoesDoCartao(): AcoesDoCartao | null {
  return useContext(AcoesDoCartaoContext);
}

const DURACAO_DO_AVISO_MS = 2800;

/**
 * Ações do "⋮" de cada card (E244). Marcas pessoais (não lida, fixado, silenciado) vão ao servidor e atualizam o
 * cache na hora; Transferir e Finalizar reaproveitam os fluxos do cabeçalho da conversa.
 */
export function ProvedorDeAcoesDoCartao(props: PropsDoProvedor) {
  // Sem cliente de consultas ou sem o catálogo do menu não há como agir: o card fica exatamente como antes.
  const cliente = useContext(QueryClientContext);
  const textos = useTextos().atendimentos.cartao?.menu;
  if (!cliente || !textos) return <>{props.children}</>;
  return <ProvedorAtivo {...props} />;
}

type PropsDoProvedor = {
  children: ReactNode;
  onPedirTransferencia?: (atendimentoId: string) => void;
  onAtendimentoFinalizado?: (resumo: AtendimentoResumo) => void;
};

function ProvedorAtivo({ children, onPedirTransferencia, onAtendimentoFinalizado }: PropsDoProvedor) {
  const cache = useQueryClient();
  const podeMarcar = useMeuUsuario().data?.usuarioTeste !== true;
  const textos = useTextos().atendimentos.cartao.menu;
  const [aviso, setAviso] = useState<{ texto: string; icone: NomeIconeFrontendV2; chave: number } | null>(null);
  const avisar = useCallback((texto: string, icone: NomeIconeFrontendV2) => {
    setAviso({ texto, icone, chave: Date.now() });
  }, []);
  useEffect(() => {
    if (!aviso) return;
    const temporizador = window.setTimeout(() => setAviso(null), DURACAO_DO_AVISO_MS);
    return () => window.clearTimeout(temporizador);
  }, [aviso]);

  const marcar = useMutation({
    mutationFn: ({ alvo, marca, ligada }: { alvo: AlvoDoMenu; marca: MarcaDoCartao; ligada: boolean }) =>
      definirMarcaDoCartao(alvo.atendimentoId, marca, ligada),
    onMutate: ({ alvo, marca, ligada }) => {
      void cache.cancelQueries({ queryKey: ["atendimentos"], predicate: (q) => q.queryKey[1] !== "estado" });
      aplicarMarcaNoCache(cache, alvo.atendimentoId, marca, ligada);
    },
    onSuccess: (_, { alvo, marca, ligada }) => {
      const texto = marca === "nao-lida"
        ? (ligada ? textos.marcadaNaoLida : textos.marcadaLida)
        : marca === "fixado"
          ? (ligada ? textos.fixada : textos.desafixada)
          : (ligada ? textos.silenciada : textos.reativada).replace("{nome}", alvo.leadNome);
      const icone: NomeIconeFrontendV2 = marca === "nao-lida" ? "mail-unread-line"
        : marca === "fixado" ? "pushpin-fill" : ligada ? "notification-off-line" : "notification-3-line";
      avisar(texto, icone);
    },
    onError: (erro) => {
      const limite = erro instanceof ErroDeApi && erro.status === 409 ? erro.problema?.limite : undefined;
      avisar(limite != null ? textos.limiteFixados.replace("{limite}", String(limite)) : textos.erro, "error-warning-line");
    },
    onSettled: () => {
      // A lista confirma o que o cache já mostra (e desfaz o otimista se o servidor recusou).
      atualizarPainelDeAtendimentos(cache, {});
      void cache.invalidateQueries({ queryKey: CHAVE_SILENCIADOS });
    },
  });

  const valor = useMemo<AcoesDoCartao>(() => ({
    alternarMarca: (alvo, marca, ligada) => marcar.mutate({ alvo, marca, ligada }),
    pedirTransferencia: (atendimentoId) => onPedirTransferencia?.(atendimentoId),
    aoFinalizar: (resumo, alvo) => {
      avisar(textos.finalizado.replace("{nome}", alvo.leadNome), "check-double-line");
      onAtendimentoFinalizado?.(resumo);
    },
    avisar,
    podeMarcar,
  }), [avisar, marcar, onAtendimentoFinalizado, onPedirTransferencia, podeMarcar, textos.finalizado]);

  return (
    <AcoesDoCartaoContext.Provider value={valor}>
      {children}
      {aviso && (
        <div
          key={aviso.chave}
          data-slot="aviso-do-cartao"
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed bottom-6 left-1/2 z-50 flex h-11.5 max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-2.5 rounded-[14px] bg-foreground pr-5 pl-4 text-[13.5px] font-medium text-background shadow-2xl"
        >
          <span className="shrink-0 text-lg text-primary-foreground/80"><IconeFrontendV2 nome={aviso.icone} /></span>
          <span className="truncate">{aviso.texto}</span>
        </div>
      )}
    </AcoesDoCartaoContext.Provider>
  );
}

/**
 * Botão "⋮" e menu do card. Fica fora do botão do card (botão dentro de botão não é HTML válido), então abrir o menu
 * nunca abre a conversa nem marca como lida. Sempre visível: no toque não existe hover.
 */
export function MenuDoCartao({ alvo, onAbrir, className }: { alvo: AlvoDoMenu; onAbrir: () => void; className?: string }) {
  const acoes = useAcoesDoCartao();
  const catalogo = useTextos();
  const textos = catalogo.atendimentos.cartao.menu;
  const capacidades = useCapacidades();
  const [escolhaDeResultado, setEscolhaDeResultado] = useState(false);
  const [erroDoResultado, setErroDoResultado] = useState<string | null>(null);
  const enviando = useRef(false);
  const finalizar = useFinalizarAtendimento((resumo) => acoes?.aoFinalizar(resumo, alvo));
  if (!acoes) return null;

  const permitidas = acoesOperacionaisPermitidas(capacidades.pode, {
    status: alvo.status,
    aguardandoAceite: alvo.convitePendente,
  });
  const lida = alvo.naoLidas === 0 && !alvo.marcadaNaoLida;
  if (!acoes.podeMarcar && !permitidas.transferir && !permitidas.finalizar) return null;

  function finalizarAgora() {
    if (alvo.emNegociacao && !alvo.resultadoVenda) {
      setErroDoResultado(null);
      setEscolhaDeResultado(true);
      return;
    }
    finalizar.mutate(alvo.atendimentoId, {
      onError: (erro) => {
        // A fila operacional não traz a negociação; o servidor recusa com 422 e a escolha é a mesma do cabeçalho.
        if (erro instanceof ErroDeApi && erro.status === 422) setEscolhaDeResultado(true);
        else acoes?.avisar(catalogo.atendimentos.finalizar.erro, "error-warning-line");
      },
    });
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          data-slot="cartao-menu"
          aria-label={textos.acoes}
          title={textos.acoes}
          onClick={(evento) => evento.stopPropagation()}
          onKeyDown={(evento) => evento.stopPropagation()}
          className={cn(
            "inline-flex size-6 shrink-0 items-center justify-center rounded-[7px] text-[15px] text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring data-popup-open:bg-muted data-popup-open:text-foreground",
            className,
          )}
        >
          <IconeFrontendV2 nome="more-2-fill" />
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          data-slot="cartao-menu-conteudo"
          className="w-58 rounded-[14px] p-1.5 shadow-xl"
          onClick={(evento) => evento.stopPropagation()}
        >
          {acoes.podeMarcar && (
            <>
              <DropdownMenuItem className={CLASSE_ITEM} onClick={() => acoes.alternarMarca(alvo, "nao-lida", lida)}>
                <span className={CLASSE_ICONE}><IconeFrontendV2 nome="mail-unread-line" /></span>
                {lida ? textos.marcarNaoLida : textos.marcarLida}
              </DropdownMenuItem>
              <DropdownMenuItem className={CLASSE_ITEM} onClick={() => acoes.alternarMarca(alvo, "fixado", !alvo.fixado)}>
                <span className={CLASSE_ICONE}><IconeFrontendV2 nome={alvo.fixado ? "unpin-line" : "pushpin-line"} /></span>
                {alvo.fixado ? textos.desafixar : textos.fixar}
              </DropdownMenuItem>
              <DropdownMenuItem
                className={CLASSE_ITEM}
                onClick={() => acoes.alternarMarca(alvo, "silenciado", !alvo.silenciado)}
              >
                <span className={CLASSE_ICONE}>
                  <IconeFrontendV2 nome={alvo.silenciado ? "notification-3-line" : "notification-off-line"} />
                </span>
                {alvo.silenciado ? textos.reativar : textos.silenciar}
              </DropdownMenuItem>
            </>
          )}
          {permitidas.transferir && (
            <DropdownMenuItem
              className={CLASSE_ITEM}
              onClick={() => {
                onAbrir();
                acoes.pedirTransferencia(alvo.atendimentoId);
              }}
            >
              <span className={CLASSE_ICONE}><IconeFrontendV2 nome="arrow-left-right-line" /></span>
              {textos.transferir}
            </DropdownMenuItem>
          )}
          {permitidas.finalizar && (
            <>
              {(acoes.podeMarcar || permitidas.transferir) && <DropdownMenuSeparator className="mx-2 my-1.25" />}
              <DropdownMenuItem
                variant="destructive"
                className={CLASSE_ITEM}
                disabled={finalizar.isPending}
                onClick={finalizarAgora}
              >
                <span className="shrink-0 text-base"><IconeFrontendV2 nome="check-double-line" /></span>
                {textos.finalizar}
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {permitidas.finalizar && (
        <DialogoResultadoVenda
          aberto={escolhaDeResultado}
          modo="finalizacao"
          processando={finalizar.isPending}
          erro={erroDoResultado}
          onFechar={() => {
            if (enviando.current) return;
            setEscolhaDeResultado(false);
            setErroDoResultado(null);
          }}
          onSelecionar={(resultadoVenda) => {
            if (enviando.current) return;
            enviando.current = true;
            setErroDoResultado(null);
            finalizar.mutate({ atendimentoId: alvo.atendimentoId, resultadoVenda }, {
              onError: () => {
                enviando.current = false;
                setErroDoResultado(catalogo.atendimentos.finalizar.erro);
              },
              onSuccess: () => {
                enviando.current = false;
                setEscolhaDeResultado(false);
              },
            });
          }}
        />
      )}
    </>
  );
}

const CLASSE_ITEM = "h-9 gap-2.5 rounded-[10px] px-2.5 text-[12.5px] font-medium";
const CLASSE_ICONE = "shrink-0 text-base text-muted-foreground";

/**
 * Indicadores pessoais do card (não previstos no mockup; ver relatório E244): alfinete quando fixado, sino cortado
 * quando silenciado e ponto azul, sem número, quando marcado como não lido sem mensagem nova.
 */
export function IndicadoresDoCartao({ fixado, silenciado }: { fixado: boolean; silenciado: boolean }) {
  const textos = useTextos().atendimentos.cartao.menu;
  if (!fixado && !silenciado) return null;
  return (
    <span data-slot="cartao-indicadores" className="inline-flex shrink-0 items-center gap-1 text-[13px] text-muted-foreground">
      {fixado && (
        <span data-slot="cartao-fixado" role="img" aria-label={textos.indicadorFixado} title={textos.indicadorFixado}>
          <IconeFrontendV2 nome="pushpin-fill" />
        </span>
      )}
      {silenciado && (
        <span data-slot="cartao-silenciado" role="img" aria-label={textos.indicadorSilenciado} title={textos.indicadorSilenciado}>
          <IconeFrontendV2 nome="notification-off-line" />
        </span>
      )}
    </span>
  );
}

export function PontoDeNaoLida() {
  const textos = useTextos().atendimentos.cartao.menu;
  return (
    <span
      data-slot="cartao-ponto-nao-lida"
      role="img"
      aria-label={textos.indicadorNaoLida}
      title={textos.indicadorNaoLida}
      className="inline-block size-2.5 shrink-0 rounded-full bg-primary"
    />
  );
}
