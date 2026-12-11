"use client";

import { useEffect, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { useQueryClient } from "@tanstack/react-query";

import { useJanelaDeLigacao } from "@/lib/telefonia/janela-de-ligacao";
import { chaveDoControle, useControleDeChamada, useSoftphoneReal } from "@/lib/telefonia/use-controle-de-chamada";
import { AberturaDeLigacaoContext } from "@/lib/telefonia/use-telefonia";

// A janela inteira (e o controle de demonstração) só é baixada depois do primeiro "Ligar".
const JanelaDeLigacao = dynamic(() => import("./janela-de-ligacao").then((modulo) => modulo.JanelaDeLigacao), {
  ssr: false,
});

/**
 * Montado no shell (E236 §5): fica acima das rotas, então a ligação não cai ao trocar de página.
 * Com a flag `telefonia` desligada não publica a abertura (os botões "Ligar" nem aparecem) e não
 * renderiza nada — Atendimentos, Agenda e header ficam idênticos.
 *
 * Com a flag e a capacidade `telefonia.ligar` (E239), o softphone real registra o ramal assim que o
 * shell monta, para tocar mesmo com a janela fechada.
 */
export function ProvedorDeLigacao({ ligada, children }: { ligada: boolean; children: ReactNode }) {
  const abrir = useJanelaDeLigacao((estado) => estado.abrir);
  const aberta = useJanelaDeLigacao((estado) => estado.aberta);
  const real = useSoftphoneReal();
  return (
    <AberturaDeLigacaoContext.Provider value={ligada ? abrir : null}>
      {children}
      {ligada && real && <ConexaoDoSoftphone />}
      {ligada && aberta && <JanelaDeLigacao />}
    </AberturaDeLigacaoContext.Provider>
  );
}

/**
 * Liga o controle real à store: ligações recebidas abrem a janela e o estado do registro aparece no
 * cabeçalho. Ao desmontar (logout, perda da flag ou da capacidade) derruba o registro e tira o
 * controle — e com ele a credencial — do cache.
 */
function ConexaoDoSoftphone() {
  const cache = useQueryClient();
  const controle = useControleDeChamada(true).data;

  useEffect(() => {
    if (!controle) return;
    const loja = useJanelaDeLigacao.getState();
    loja.definirControle(controle);
    const pararDeReceber = controle.aoReceber?.((aviso) => useJanelaDeLigacao.getState().receber(aviso));
    const pararDeOuvirLinha = controle.aoMudarLinha?.((linha) => useJanelaDeLigacao.getState().definirLinha(linha));
    return () => {
      pararDeReceber?.();
      pararDeOuvirLinha?.();
    };
  }, [controle]);

  useEffect(
    () => () => {
      const chave = chaveDoControle(true);
      cache.getQueryData<{ encerrar?: () => void }>(chave)?.encerrar?.();
      cache.removeQueries({ queryKey: chave, exact: true });
      useJanelaDeLigacao.setState({ controle: null, linha: null });
    },
    [cache],
  );
  return null;
}
