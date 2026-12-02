"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ErroDeApi } from "@/lib/api/errors";
import { useTextos } from "@/lib/config/textos-provider";
import { useCapacidades } from "@/lib/gestao/use-capacidades";
import { atualizarPainelDeAtendimentos } from "./atualizacao-do-painel";
import { aprovarPedido, recusarPedido, invalidarParticipacao, useMeuPedido } from "./use-participacao";
import type { EstadoAtendimentoSelecionado } from "./types";

/** Um único controlador para os dois pontos de resposta; nunca libera envio por otimismo. */
export function useConviteRecebido(
  estado: EstadoAtendimentoSelecionado | null,
  reconciliar: () => Promise<unknown>,
  onAceiteConfirmado?: (atendimentoId: string) => void,
) {
  const id = estado?.cartao.atendimentoId ?? "";
  const pedido = useMeuPedido(id);
  const cache = useQueryClient();
  const textos = useTextos().atendimentos.cabecalho;
  const capacidades = useCapacidades();
  const acessoClientes = capacidades.pode("clientes.acessar");
  const trava = useRef(false);
  const [processando, setProcessando] = useState(false);
  const [selecao, setSelecao] = useState({ id });
  if (selecao.id !== id) setSelecao({ id });
  const selecaoVigente = useRef<typeof selecao | null>(selecao);
  useLayoutEffect(() => {
    selecaoVigente.current = selecao;
    return () => { selecaoVigente.current = null; };
  }, [selecao]);
  const [aceite, setAceite] = useState<{
    selecao: typeof selecao; pedidoId: string; confirmado: boolean;
  } | null>(null);
  const aceiteTratado = useRef<typeof aceite>(null);
  const aceiteVigente = aceite?.selecao === selecao && (!pedido || pedido.id === aceite.pedidoId) ? aceite : null;
  const aguardandoSnapshot = aceiteVigente?.confirmado === false;
  if (aceiteVigente && aguardandoSnapshot && estado?.usuarioAtualParticipa) {
    setAceite({ ...aceiteVigente, confirmado: true });
  }
  useEffect(() => {
    if (!acessoClientes || !aceiteVigente?.confirmado || !estado?.usuarioAtualParticipa
      || selecaoVigente.current !== selecao || aceiteTratado.current === aceiteVigente) return;
    aceiteTratado.current = aceiteVigente;
    onAceiteConfirmado?.(id);
  }, [acessoClientes, aceiteVigente, estado?.usuarioAtualParticipa, id, onAceiteConfirmado, selecao]);
  const [retorno, setRetorno] = useState<{ selecao: typeof selecao; tipo: "erro" | "sucesso"; texto: string } | null>(null);
  const pendente = Boolean(estado && !estado.usuarioAtualParticipa && (
    estado.cartao.convitePendente || (pedido?.tipo === "CONVITE" && pedido.status === "PENDENTE")
    || aguardandoSnapshot
  ));
  const podeResponder = Boolean(capacidades.pode("atendimentos.colaborar") && !aguardandoSnapshot
    && pedido?.tipo === "CONVITE" && pedido.status === "PENDENTE");

  async function responder(aceitar: boolean) {
    if (trava.current || !pendente || !podeResponder || !pedido) return;
    trava.current = true;
    setProcessando(true);
    setRetorno(null);
    try {
      await (aceitar ? aprovarPedido(pedido.id) : recusarPedido(pedido.id));
      if (selecaoVigente.current === selecao) {
        if (aceitar) setAceite({ selecao, pedidoId: pedido.id, confirmado: false });
        setRetorno({ selecao, tipo: "sucesso", texto: aceitar ? textos.sucessoConviteAceito : textos.sucessoConviteRecusado });
      }
      invalidarParticipacao(id);
      // A operação já foi confirmada. Falha de atualização não autoriza envio nem desfaz o aceite.
      // Listas paginadas e ficha não devem atrasar o snapshot que confirma a participação.
      atualizarPainelDeAtendimentos(cache, { atendimentoId: id });
      if (aceitar && estado?.cartao.leadId) {
        // Ficha/tags podem ter um 404 legítimo anterior ao aceite: revalidar só este lead.
        void cache.invalidateQueries({ queryKey: ["lead", estado.cartao.leadId] }).catch(() => undefined);
      }
      if (selecaoVigente.current === selecao) await reconciliar().catch(() => undefined);
    } catch (erro) {
      const status = erro instanceof ErroDeApi ? erro.status : undefined;
      if (selecaoVigente.current === selecao) {
        setRetorno({ selecao, tipo: "erro", texto: status === 409 ? textos.conviteAtualizado
          : status === 403 ? textos.erroSemPermissao
            : status === 404 ? textos.erroParticipacaoNaoEncontrada : textos.erroParticipacao });
      }
      if (status === 404 || status === 409) {
        invalidarParticipacao(id);
        void cache.invalidateQueries({ queryKey: ["atendimentos"] });
        if (selecaoVigente.current === selecao) await reconciliar().catch(() => undefined);
      }
    } finally {
      trava.current = false;
      setProcessando(false);
    }
  }
  return { pendente, processando, podeResponder,
    aceitar: () => responder(true), recusar: () => responder(false),
    feedback: retorno?.selecao === selecao ? retorno : null };
}

export type ConviteRecebido = ReturnType<typeof useConviteRecebido>;
