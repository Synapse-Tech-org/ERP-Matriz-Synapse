"use client";

import { useEffect, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";

import { pedirExportacao } from "./api";
import type { FiltroDeProdutos, FormatoDeExportacao } from "./types";
import { useProgressoDaExportacao } from "./use-produtos";

/** Baixa pelo navegador a URL assinada (o servidor manda `Content-Disposition: attachment`). */
function baixar(url: string) {
  const ancora = document.createElement("a");
  ancora.href = url;
  ancora.rel = "noopener";
  document.body.append(ancora);
  ancora.click();
  ancora.remove();
}

/** Exportação sempre assíncrona (§3.5): pede, acompanha e baixa uma vez quando fica pronta. */
export function useExportacaoDeProdutos() {
  const [id, setId] = useState<string | null>(null);
  const pedido = useMutation({
    mutationFn: ({ formato, filtro }: { formato: FormatoDeExportacao; filtro: FiltroDeProdutos }) => pedirExportacao(formato, filtro),
    onSuccess: (exportacao) => setId(exportacao.id),
  });
  const progresso = useProgressoDaExportacao(id);
  const baixadas = useRef(new Set<string>());
  const url = progresso.data?.status === "CONCLUIDA" ? progresso.data.url ?? null : null;

  useEffect(() => {
    if (!id || !url || baixadas.current.has(id)) return;
    baixadas.current.add(id);
    baixar(url);
  }, [id, url]);

  return {
    exportar: (formato: FormatoDeExportacao, filtro: FiltroDeProdutos) => pedido.mutate({ formato, filtro }),
    pedindo: pedido.isPending,
    falhou: pedido.isError || progresso.isError || progresso.data?.status === "FALHOU",
    progresso: id ? progresso.data ?? null : null,
    url,
  };
}
