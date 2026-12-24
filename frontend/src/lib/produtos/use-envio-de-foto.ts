"use client";

import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { confirmarFoto, pedirEnvioDeFoto, removerFoto } from "./api";
import { enviarAoArmazenamento } from "./envio-de-foto";
import { mensagemDoProblema } from "./problemas";
import type { FotoDoProduto } from "./types";
import { chavesDeProdutos, useFotoDoProduto } from "./use-produtos";

export type FaseDoEnvio = { fase: "ocioso" } | { fase: "enviando"; porcentagem: number } | { fase: "erro"; mensagem: string };

/**
 * Foto do produto (§3.4): pede a política, envia direto ao storage, confirma e acompanha até as
 * miniaturas ficarem prontas. Quando fica pronta, a lista é refeita para mostrar a miniatura nova.
 */
export function useEnvioDeFoto(produtoId: string | null, textos: { erro: string; erroRemover: string }) {
  const cache = useQueryClient();
  const foto = useFotoDoProduto(produtoId);
  const [envio, setEnvio] = useState<FaseDoEnvio>({ fase: "ocioso" });
  const [removendo, setRemovendo] = useState(false);
  const aguardandoMiniatura = useRef(false);
  const status = foto.data?.status;

  useEffect(() => {
    if (!aguardandoMiniatura.current || (status !== "PRONTA" && status !== "RECUSADA")) return;
    aguardandoMiniatura.current = false;
    void cache.invalidateQueries({ queryKey: chavesDeProdutos.listas });
  }, [cache, status]);

  async function enviar(arquivo: File) {
    if (!produtoId) return;
    setEnvio({ fase: "enviando", porcentagem: 0 });
    try {
      const politica = await pedirEnvioDeFoto(produtoId, { tipo: arquivo.type, bytes: arquivo.size });
      await enviarAoArmazenamento(politica, arquivo, (porcentagem) => setEnvio({ fase: "enviando", porcentagem }));
      await confirmarFoto(produtoId, politica.imagemId);
      aguardandoMiniatura.current = true;
      cache.setQueryData<FotoDoProduto | null>(chavesDeProdutos.foto(produtoId), (atual) => ({
        imagemId: politica.imagemId, status: "PROCESSANDO", motivo: null,
        miniaturaUrl: null, ampliadaUrl: atual?.ampliadaUrl ?? null, largura: null, altura: null,
      }));
      void cache.invalidateQueries({ queryKey: chavesDeProdutos.foto(produtoId) });
      setEnvio({ fase: "ocioso" });
    } catch (erro) {
      setEnvio({ fase: "erro", mensagem: mensagemDoProblema(erro, textos.erro) });
    }
  }

  async function remover() {
    if (!produtoId) return;
    setRemovendo(true);
    try {
      await removerFoto(produtoId);
      cache.setQueryData(chavesDeProdutos.foto(produtoId), null);
      void cache.invalidateQueries({ queryKey: chavesDeProdutos.listas });
      setEnvio({ fase: "ocioso" });
    } catch (erro) {
      setEnvio({ fase: "erro", mensagem: mensagemDoProblema(erro, textos.erroRemover) });
    } finally {
      setRemovendo(false);
    }
  }

  return { foto, envio, removendo, enviar, remover };
}
