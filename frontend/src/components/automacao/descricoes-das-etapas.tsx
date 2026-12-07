"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { Button } from "@/components/ui/button";
import { ErroDeCarregamento } from "@/components/ui/erro-de-carregamento";
import { Textarea } from "@/components/ui/textarea";
import { useAuthStore } from "@/lib/auth/auth-store";
import { useTextos } from "@/lib/config/textos-provider";
import { atualizarEtapa, listarEtapas } from "@/lib/lead/api";
import type { EtapaAtendimento } from "@/lib/lead/types";

/** O mesmo limite do backend (EtapaAtendimento.DESCRICAO_MAXIMO) e do CHECK da V136. */
export const DESCRICAO_ETAPA_MAXIMO = 1000;
/** Mesma chave do Kanban e do painel do lead: salvar aqui atualiza as duas leituras. */
const CHAVE_ETAPAS = ["etapas"] as const;
/** Mesmos papéis do PUT /api/v1/etapas (GestaoDeEtapasUseCases.SO_GESTOR). */
const PAPEIS_QUE_EDITAM_ETAPA: readonly string[] = ["GESTOR", "ADMINISTRADOR"];

/**
 * E237: "Quando usar esta etapa", lido pela Automação em GET /internal/v1/etapas. Só edita a
 * descrição das etapas que já existem; criar, ordenar e remover etapa continua fora da tela.
 */
export function DescricoesDasEtapas() {
  const textos = useTextos().automacao;
  const t = textos.classificacaoFunil;
  const papel = useAuthStore((estado) => estado.papel);
  const podeEditar = papel != null && PAPEIS_QUE_EDITAM_ETAPA.includes(papel);
  const etapas = useQuery({ queryKey: CHAVE_ETAPAS, queryFn: listarEtapas });

  return (
    <div className="mt-6 border-t pt-5">
      <h3 className="text-sm font-bold">{t.etapasTitulo}</h3>
      <p className="mt-1 text-sm text-muted-foreground">{t.etapasAjuda}</p>
      {!podeEditar && <p className="mt-1 text-xs text-muted-foreground">{t.somenteGestor}</p>}
      {etapas.isLoading ? (
        <p className="mt-4 text-sm text-muted-foreground">{textos.carregando}</p>
      ) : etapas.isError ? (
        <div className="mt-4"><ErroDeCarregamento mensagem={t.erroEtapas} onTentarNovamente={() => etapas.refetch()} /></div>
      ) : !etapas.data?.length ? (
        <p className="mt-4 text-sm text-muted-foreground">{t.semEtapas}</p>
      ) : (
        <ul className="mt-4 space-y-4">
          {etapas.data.map((etapa) => (
            <li key={etapa.id}>
              <DescricaoDaEtapa key={`${etapa.id}-${etapa.descricao ?? ""}`} etapa={etapa} podeEditar={podeEditar} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function DescricaoDaEtapa({ etapa, podeEditar }: { etapa: EtapaAtendimento; podeEditar: boolean }) {
  const textos = useTextos().automacao;
  const t = textos.classificacaoFunil;
  const cache = useQueryClient();
  const original = etapa.descricao ?? "";
  const [valor, setValor] = useState(original);
  // Reenvia nome, ordem e cor sem mudança; sem `resultado`, o backend preserva o atual.
  const salvar = useMutation({
    mutationFn: (descricao: string) =>
      atualizarEtapa(etapa.id, { nome: etapa.nome, ordem: etapa.ordem, corVisual: etapa.corVisual, descricao }),
    onSuccess: () => cache.invalidateQueries({ queryKey: CHAVE_ETAPAS }),
  });
  const id = `etapa-descricao-${etapa.id}`;
  const alterado = valor.trim() !== original;
  const contador = t.contador.replace("{atual}", String(valor.length)).replace("{maximo}", String(DESCRICAO_ETAPA_MAXIMO));

  return (
    <div className="rounded-lg border p-4">
      <p className="text-sm font-medium">{etapa.nome}</p>
      <label htmlFor={id} className="mt-2 block text-xs font-bold tracking-wider text-muted-foreground">
        {t.quandoUsar}<span className="sr-only"> — {etapa.nome}</span>
      </label>
      <Textarea
        id={id}
        value={valor}
        rows={3}
        maxLength={DESCRICAO_ETAPA_MAXIMO}
        disabled={!podeEditar}
        onChange={(evento) => setValor(evento.target.value)}
        className="mt-2 resize-y leading-relaxed"
      />
      <div className="mt-1.5 flex flex-wrap items-center gap-3">
        <span className="text-xs text-muted-foreground" aria-live="polite">{contador}</span>
        {salvar.isError && <p role="alert" className="text-xs text-destructive">{textos.erroSalvar}</p>}
        {podeEditar && (
          <Button size="sm" disabled={!alterado || salvar.isPending} onClick={() => salvar.mutate(valor)} className="ml-auto">
            {salvar.isPending ? textos.salvando : textos.salvar}
          </Button>
        )}
      </div>
    </div>
  );
}
