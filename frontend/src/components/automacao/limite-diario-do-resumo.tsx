"use client";

import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { ParametroAutomacao } from "@/lib/automacao/types";
import { useAtualizarParametroAutomacao } from "@/lib/automacao/use-automacao";
import { useTextos } from "@/lib/config/textos-provider";

import { useTextoDaChave } from "./v2/cartao-de-ajustes";
import { erroDoValor, limitesDe } from "./v2/valor-do-parametro";

/**
 * Limite diário em Recursos de IA (layout V1). No V2 a chave aparece pelo mapa de chaves, com os mesmos
 * textos e a mesma validação. O CRM só grava o valor: quem conta as execuções é a automação.
 */
export function LimiteDiarioDoResumo({ parametro, podeEditar }: { parametro: ParametroAutomacao; podeEditar: boolean }) {
  const t = useTextos().automacao;
  const { rotulo, ajuda, unidade } = useTextoDaChave()(parametro.chave);
  const atualizar = useAtualizarParametroAutomacao();
  const [valor, setValor] = useState(parametro.valor);
  const id = useId();
  const { min, max } = limitesDe(parametro);
  const alterado = valor !== parametro.valor;
  const erroDeValor = alterado ? erroDoValor(parametro, valor, t.v2.comum) : null;
  const erro = erroDeValor ?? (atualizar.isError ? t.erroSalvar : null);

  return (
    <div className="py-4 last:pb-1">
      <label htmlFor={id} className="text-sm font-semibold">{rotulo}</label>
      <p id={`${id}-ajuda`} className="mt-1 text-xs leading-relaxed text-muted-foreground">{ajuda}</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Input
          id={id}
          type="number"
          inputMode="numeric"
          step="1"
          min={min}
          max={max}
          value={valor}
          disabled={!podeEditar || atualizar.isPending}
          aria-invalid={erro !== null}
          aria-describedby={`${id}-ajuda ${id}-faixa${erro ? ` ${id}-erro` : ""}`}
          onChange={(evento) => setValor(evento.target.value)}
          className="w-28"
        />
        {unidade && <span className="text-sm text-muted-foreground">{unidade}</span>}
        <span id={`${id}-faixa`} className="text-xs text-muted-foreground">{t.faixaLabel}: {min ?? "—"}–{max ?? "—"}</span>
        {podeEditar && (
          <Button type="button" size="sm" className="ml-auto" disabled={!alterado || erroDeValor !== null || atualizar.isPending}
            onClick={() => atualizar.mutate({ chave: parametro.chave, valor: valor.trim() })}>
            {atualizar.isPending ? t.salvando : t.salvar}
          </Button>
        )}
      </div>
      {erro && <p id={`${id}-erro`} role="alert" className="mt-1.5 text-xs text-destructive">{erro}</p>}
    </div>
  );
}
