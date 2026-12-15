"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { Button } from "@/components/ui/button";
import { SeletorData } from "@/components/ui/seletor-data";
import { statusHttpDoErro } from "@/lib/atendimento/abertura-atendimento";
import {
  agendarFerias,
  cancelarFerias,
  CHAVE_FERIAS_VIGENTES,
  consultarFerias,
  type FichaDeFerias,
} from "@/lib/equipe/ferias";
import type { TextosGestao } from "./apoio";

type Textos = TextosGestao["ferias"];

const dataCurta = (data: string) => data.split("-").reverse().join("/");

export function PainelFerias({ usuarioId, textos }: { usuarioId: string; textos: Textos }) {
  const cache = useQueryClient();
  const chave = ["equipe", "ferias", usuarioId] as const;
  const consulta = useQuery({ queryKey: chave, queryFn: ({ signal }) => consultarFerias(usuarioId, signal) });
  const [agendando, setAgendando] = useState(false);
  const [inicio, setInicio] = useState("");
  const [fim, setFim] = useState("");

  function aoSalvar(ficha: FichaDeFerias) {
    cache.setQueryData(chave, ficha);
    void cache.invalidateQueries({ queryKey: CHAVE_FERIAS_VIGENTES });
  }

  const agendar = useMutation({
    mutationFn: () => agendarFerias(usuarioId, inicio, fim),
    onSuccess: (ficha) => {
      aoSalvar(ficha);
      setAgendando(false);
    },
  });
  const cancelar = useMutation({
    mutationFn: (periodoId: string) => cancelarFerias(usuarioId, periodoId),
    onSuccess: aoSalvar,
  });

  if (consulta.isError) return <div role="alert">
    {textos.erro} <Button variant="ghost" onClick={() => void consulta.refetch()}>{textos.tentar}</Button>
  </div>;
  // CRM anterior pode responder com as férias desligadas; nesse caso a ficha não ganha bloco nenhum.
  if (!consulta.data?.habilitada) return null;

  const { periodos } = consulta.data;
  const datasValidas = Boolean(inicio && fim && fim >= inicio);
  const erroAoAgendar = statusHttpDoErro(agendar.error) === 409 ? textos.erroSobreposicao : textos.erroSalvar;

  return (
    <section aria-label={textos.titulo} className="space-y-3 rounded-md border border-border p-4">
      <h3 className="font-semibold">{textos.titulo}</h3>
      {periodos.length === 0 ? <p className="text-sm text-muted-foreground">{textos.vazio}</p> : (
        <ul className="space-y-1 text-sm">
          {periodos.map((periodo) => {
            const preencher = (modelo: string) => modelo
              .replace("{inicio}", dataCurta(periodo.dataInicio))
              .replace("{fim}", dataCurta(periodo.dataFim));
            return (
              <li key={periodo.id} className="flex flex-wrap items-center justify-between gap-2">
                <span>{preencher(textos.periodo)} · {textos.situacoes[periodo.situacao]}</span>
                {periodo.situacao !== "PASSADO" && (
                  <Button variant="ghost" size="sm" disabled={cancelar.isPending}
                    aria-label={preencher(textos.cancelarRotulo)} onClick={() => cancelar.mutate(periodo.id)}>
                    {textos.cancelar}
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {cancelar.isError && <p role="alert" className="text-sm text-destructive">{textos.erroSalvar}</p>}
      {agendando ? (
        <form className="grid gap-3" onSubmit={(evento) => {
          evento.preventDefault();
          if (datasValidas && !agendar.isPending) agendar.mutate();
        }}>
          <SeletorData valor={inicio} onChange={setInicio} placeholder={textos.inicio} ariaLabel={textos.inicio} obrigatorio />
          <SeletorData valor={fim} onChange={setFim} placeholder={textos.fim} ariaLabel={textos.fim} obrigatorio />
          {agendar.isError && <p role="alert" className="text-sm text-destructive">{erroAoAgendar}</p>}
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" disabled={agendar.isPending} onClick={() => setAgendando(false)}>{textos.desistir}</Button>
            <Button type="submit" disabled={!datasValidas || agendar.isPending}>{agendar.isPending ? textos.salvando : textos.salvar}</Button>
          </div>
        </form>
      ) : (
        <Button variant="outline" onClick={() => { agendar.reset(); setInicio(""); setFim(""); setAgendando(true); }}>
          {textos.agendar}
        </Button>
      )}
    </section>
  );
}
