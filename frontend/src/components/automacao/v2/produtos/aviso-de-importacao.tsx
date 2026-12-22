"use client";

import { LoaderCircle } from "lucide-react";

import { preencher } from "@/components/gestao/apoio";
import { useTextos } from "@/lib/config/textos-provider";
import { useImportacaoAtiva } from "@/lib/produtos/use-produtos";

import estilos from "./produtos.module.css";

/** Aviso no topo enquanto houver importação rodando, mesmo depois de fechar o assistente (§5.1, passo 7). */
export function AvisoDeImportacao({ onAcompanhar }: { onAcompanhar: (id: string) => void }) {
  const t = useTextos().automacao.v2.produtos.importacao;
  const { data: ativa } = useImportacaoAtiva();
  if (!ativa) return null;
  const texto = ativa.total
    ? preencher(t.aviso, { processadas: ativa.processadas.toLocaleString("pt-BR"), total: ativa.total.toLocaleString("pt-BR") })
    : t.avisoSemTotal;
  return (
    <div className={estilos.importacaoAtiva} role="status">
      <LoaderCircle aria-hidden className="size-4 animate-spin motion-reduce:animate-none" />
      <span>{texto}</span>
      <button type="button" className={estilos.botao} onClick={() => onAcompanhar(ativa.id)}>{t.acompanhar}</button>
    </div>
  );
}
