"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { useAtualizarParametroAutomacao } from "@/lib/automacao/use-automacao";
import type { ParametroAutomacao } from "@/lib/automacao/types";
import { useTextos } from "@/lib/config/textos-provider";

import { DescricoesDasEtapas } from "./descricoes-das-etapas";
import { SeloDeAssunto } from "./v2/selo-de-assunto";

export const CHAVE_CLASSIFICACAO_HABILITADA = "funil.classificacao.habilitada";
export const CHAVE_CLASSIFICACAO_INATIVIDADE = "funil.classificacao.inatividade_minutos";
/** Editadas neste card; ficam fora dos "Parâmetros avançados" para não existirem em dois lugares. */
export const CHAVES_CLASSIFICACAO_DO_FUNIL: readonly string[] = [
  CHAVE_CLASSIFICACAO_HABILITADA,
  CHAVE_CLASSIFICACAO_INATIVIDADE,
];

interface ClassificacaoDoFunilProps {
  parametros: ParametroAutomacao[];
  podeEditar: boolean;
  visualV2?: boolean;
}

/**
 * E237: liga a classificação do funil feita pela Automação (n8n) e define a inatividade do cliente
 * antes de classificar. O CRM só guarda as chaves; nenhuma regra roda aqui.
 */
export function ClassificacaoDoFunil({ parametros, podeEditar, visualV2 = false }: ClassificacaoDoFunilProps) {
  const textos = useTextos().automacao;
  const t = textos.classificacaoFunil;
  const atualizar = useAtualizarParametroAutomacao();
  const habilitada = parametros.find((p) => p.chave === CHAVE_CLASSIFICACAO_HABILITADA && p.tipo === "BOOLEAN");
  const inatividade = parametros.find((p) => p.chave === CHAVE_CLASSIFICACAO_INATIVIDADE && p.tipo === "INT");
  // Instância sem a migration não ganha controle fantasma.
  if (!habilitada || !inatividade) return null;
  const ligada = habilitada.valor === "true";

  return (
    <section aria-labelledby="automacao-classificacao-funil" className="rounded-xl border bg-card p-6" data-slot="automacao-cartao">
      <div className="flex items-start justify-between gap-3">
        {visualV2 && <SeloDeAssunto assunto="funil" />}
        <div className="min-w-0 flex-1">
          <h2 id="automacao-classificacao-funil" className="text-base font-bold">{t.titulo}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{t.ajuda}</p>
        </div>
        <Switch
          checked={ligada}
          disabled={!podeEditar || atualizar.isPending}
          aria-label={t.titulo}
          onCheckedChange={(proximo) => atualizar.mutate({ chave: habilitada.chave, valor: String(proximo) })}
        />
      </div>
      {atualizar.isError && <p role="alert" className="mt-1.5 text-xs text-destructive">{textos.erroSalvar}</p>}
      <TempoDeInatividade key={inatividade.valor} parametro={inatividade} habilitado={ligada && podeEditar} />
      <DescricoesDasEtapas />
    </section>
  );
}

function TempoDeInatividade({ parametro, habilitado }: { parametro: ParametroAutomacao; habilitado: boolean }) {
  const textos = useTextos().automacao;
  const t = textos.classificacaoFunil;
  const atualizar = useAtualizarParametroAutomacao();
  const [valor, setValor] = useState(parametro.valor);
  const foraDaFaixa = !inteiroNaFaixa(valor, parametro.valorMin, parametro.valorMax);
  const podeSalvar = habilitado && valor !== parametro.valor && !foraDaFaixa && !atualizar.isPending;

  return (
    <fieldset disabled={!habilitado} className="mt-4 flex flex-wrap items-center gap-3">
      <label htmlFor="classificacao-funil-inatividade" className="text-sm font-medium">{t.tempo}</label>
      <Input
        id="classificacao-funil-inatividade"
        type="number"
        inputMode="numeric"
        step="1"
        min={parametro.valorMin ?? undefined}
        max={parametro.valorMax ?? undefined}
        value={valor}
        onChange={(evento) => setValor(evento.target.value)}
        className="w-28"
      />
      <span className="text-sm text-muted-foreground">{t.unidade}</span>
      <Button size="sm" disabled={!podeSalvar} onClick={() => atualizar.mutate({ chave: parametro.chave, valor: valor.trim() })} className="ml-auto">
        {atualizar.isPending ? textos.salvando : textos.salvar}
      </Button>
      {foraDaFaixa && <p role="alert" className="w-full text-xs text-destructive">{textos.erroFaixa}</p>}
      {atualizar.isError && <p role="alert" className="w-full text-xs text-destructive">{textos.erroSalvar}</p>}
    </fieldset>
  );
}

/** Mesma regra do backend (tipo INT com valor_min/valor_max): só inteiro dentro da faixa. */
function inteiroNaFaixa(valor: string, minimo: number | null, maximo: number | null): boolean {
  const limpo = valor.trim();
  if (!/^\d+$/.test(limpo)) return false;
  const numero = Number(limpo);
  return (minimo == null || numero >= minimo) && (maximo == null || numero <= maximo);
}
