"use client";

import type { ReactNode } from "react";
import { Check, Palette } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import lista from "@/components/shell/lista-v2.module.css";
import { cores, tamanhos, temas, usePreferenciasAparencia } from "@/lib/config/preferencias-aparencia";
import { useTextos } from "@/lib/config/textos-provider";
import { useCorDestaquePadrao } from "@/lib/config/cor-destaque-padrao";
import { COR_DE_DESTAQUE_PADRAO } from "@/lib/config/cores-de-destaque";

/** `densidade` entra ao lado do tamanho do texto, no mesmo cartão (protótipo). */
export function PreferenciasDeAparencia({ densidade }: { densidade?: ReactNode }) {
  const { aparencia: t } = useTextos().configuracoes;
  const { tema, cor, tamanho } = usePreferenciasAparencia();
  const corDaEmpresa = useCorDestaquePadrao();
  if (!t) return null;
  // A amostra da empresa mostra a cor da empresa mesmo com outra cor ativa: ou o destaque que o tema
  // pede (a regra do globals.css vale no próprio elemento), ou a primária da instância.
  const destaqueDaEmpresa = corDaEmpresa === COR_DE_DESTAQUE_PADRAO ? undefined : corDaEmpresa;

  return (
    <Card className="rounded-2xl">
      <CardHeader>
        <CardTitle className="flex items-center gap-3">
          <Palette aria-hidden className="size-9 rounded-full bg-muted p-2.5" />
          {t.titulo}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        <fieldset>
          <legend className="mb-2 text-sm font-medium">{t.tema}</legend>
          <div className="grid grid-cols-3 gap-2">
            {temas.map((opcao) => (
              <button key={opcao} type="button" aria-pressed={tema.valor === opcao}
                onClick={() => tema.definir(opcao)}
                data-slot="aparencia-tema"
                className="rounded-xl border p-2 text-start text-sm aria-pressed:border-primary aria-pressed:bg-accent">
                <span aria-hidden className="previa-de-tema mb-2 block h-16 rounded-lg border p-3" data-tema={opcao}>
                  <span className="block h-2 w-1/2 rounded-full" />
                  <span className="mt-2 block h-5 rounded-md border" />
                </span>
                <span data-slot="aparencia-tema-rotulo">{t.temas[opcao]}</span>
              </button>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend className="mb-2 text-sm font-medium">{t.cor}</legend>
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" data-slot="aparencia-cor-empresa" aria-pressed={cor.valor === "empresa"}
              onClick={() => cor.definir("empresa")}
              className="flex h-9 items-center gap-2 rounded-full border ps-1 pe-3 text-sm aria-pressed:border-primary aria-pressed:bg-[color-mix(in_srgb,var(--primary)_10%,transparent)]">
              <span aria-hidden data-amostra="empresa" data-cor-destaque={destaqueDaEmpresa}
                className={"grid size-7 place-items-center rounded-full text-white "
                  + (destaqueDaEmpresa ? "bg-[var(--cor-destaque)]" : "bg-[var(--cor-empresa,var(--primary))]")}>
                {cor.valor === "empresa" && <Check className="size-4" aria-hidden />}
              </span>
              {t.cores.empresa}
            </button>
            {cores.map((opcao) => (
              <button key={opcao} type="button" data-cor-destaque={opcao} aria-pressed={cor.valor === opcao}
                aria-label={t.cores[opcao]} title={t.cores[opcao]} onClick={() => cor.definir(opcao)}
                className="grid size-9 place-items-center rounded-full bg-[var(--cor-destaque)] text-white aria-pressed:ring-2 aria-pressed:ring-ring aria-pressed:ring-offset-2">
                {cor.valor === opcao && <Check className="size-4" aria-hidden />}
              </button>
            ))}
          </div>
        </fieldset>
        <div data-slot="aparencia-dupla" className="grid gap-5">
        <fieldset>
          <legend className="mb-2 text-sm font-medium">{t.tamanho}</legend>
          <div className={lista.opcoes}>
            {tamanhos.map((opcao) => (
              <button key={opcao} type="button" aria-pressed={tamanho.valor === opcao}
                onClick={() => tamanho.definir(opcao)}>{t.tamanhos[opcao]}</button>
            ))}
          </div>
        </fieldset>
        {densidade}
        </div>
      </CardContent>
    </Card>
  );
}
