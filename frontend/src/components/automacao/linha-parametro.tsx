"use client";

import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SeloEmBreve } from "@/components/ui/selo-em-breve";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import type { ParametroAutomacao } from "@/lib/automacao/types";
import { useAtualizarParametroAutomacao } from "@/lib/automacao/use-automacao";
import { useTextos } from "@/lib/config/textos-provider";

/**
 * Parâmetros gravados mas sem leitor: nem o CRM nem a Automação usam o valor (o follow-up usa as
 * próprias regras e chaves followup.limite_*, a fidelização usa os dias de cada regra). Ficam só
 * leitura com o selo "Em breve" até existir quem os aplique.
 */
export const PARAMETROS_SEM_EFEITO = new Set([
  "followup.primeiro.minutos", "followup.segundo.minutos", "followup.tentativas.maximo",
  "fidelizacao.dias_sem_contato", "campanha.intervalo_padrao_dias", "ia.resumo.a_cada_mensagens",
]);

export function ErroCampo({ texto }: { texto: string }) {
  return <p role="alert" className="mt-1.5 text-xs text-destructive">{texto}</p>;
}

/** Editor de linha com o nome técnico: parâmetros avançados (V1) e aba Avançado (V2). */
export function LinhaParametro({ parametro, editavel, emBreve = false, onPendencia }: {
  parametro: ParametroAutomacao;
  editavel: boolean;
  emBreve?: boolean;
  onPendencia?: (chave: string, pendente: boolean) => void;
}) {
  const t = useTextos().automacao;
  const atualizar = useAtualizarParametroAutomacao();
  const [valor, setValor] = useState(parametro.valor);
  const alterado = valor !== parametro.valor;
  const foraDaFaixa = valorForaDaFaixa(parametro, valor);
  const podeSalvar = alterado && !foraDaFaixa && !atualizar.isPending;
  const temFaixa = parametro.valorMin != null || parametro.valorMax != null;
  useEffect(() => {
    if (!onPendencia) return;
    onPendencia(parametro.chave, alterado);
    return () => onPendencia(parametro.chave, false);
  }, [alterado, onPendencia, parametro.chave]);
  return (
    <div className="rounded-lg border p-4"><div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><p className="flex flex-wrap items-center gap-2 text-sm font-medium">{parametro.descricao ?? parametro.chave}{emBreve && t.emBreve && <SeloEmBreve texto={t.emBreve.selo} />}</p>{emBreve && t.emBreve && <p className="text-xs text-muted-foreground">{t.emBreve.parametro}</p>}<p className="break-all font-mono text-xs text-muted-foreground">{parametro.chave}</p></div>{parametro.tipo !== "BOOLEAN" && temFaixa && <p className="shrink-0 text-xs text-muted-foreground">{t.faixaLabel}: {parametro.valorMin ?? "—"}–{parametro.valorMax ?? "—"}{parametro.unidade ? ` ${parametro.unidade}` : ""}</p>}</div><fieldset disabled={emBreve} className="mt-3 flex flex-wrap items-center gap-3"><CampoValor parametro={parametro} valor={valor} onChange={setValor} />{foraDaFaixa && <ErroCampo texto={t.erroFaixa} />}{atualizar.isError && <ErroCampo texto={t.erroSalvar} />}{editavel && <Button size="sm" disabled={!podeSalvar} onClick={() => atualizar.mutate({ chave: parametro.chave, valor })} className="ml-auto">{atualizar.isPending ? t.salvando : t.salvar}</Button>}</fieldset></div>
  );
}

function CampoValor({ parametro, valor, onChange }: { parametro: ParametroAutomacao; valor: string; onChange: (valor: string) => void }) {
  const t = useTextos().automacao;
  if (parametro.tipo === "BOOLEAN") {
    const ligado = valor === "true";
    return (
      <div className="flex items-center gap-2 text-sm">
        <Switch
          checked={ligado}
          aria-label={parametro.descricao ?? parametro.chave}
          onCheckedChange={(proximo) => onChange(proximo ? "true" : "false")}
        />
        <span>{ligado ? t.ativado : t.desativado}</span>
      </div>
    );
  }
  if (parametro.tipo === "TEXT") return <Textarea aria-label={parametro.descricao ?? parametro.chave} value={valor} onChange={(evento) => onChange(evento.target.value)} rows={2} className="min-w-64 flex-1" />;
  return <Input aria-label={parametro.descricao ?? parametro.chave} type="number" inputMode="decimal" step={parametro.tipo === "DECIMAL" ? "any" : "1"} min={parametro.valorMin ?? undefined} max={parametro.valorMax ?? undefined} value={valor} onChange={(evento) => onChange(evento.target.value)} className="w-32" />;
}

function valorForaDaFaixa(parametro: ParametroAutomacao, valor: string): boolean {
  if (parametro.tipo !== "INT" && parametro.tipo !== "DECIMAL") return false;
  const numero = Number(valor);
  if (Number.isNaN(numero)) return true;
  if (parametro.valorMin != null && numero < parametro.valorMin) return true;
  return parametro.valorMax != null && numero > parametro.valorMax;
}
