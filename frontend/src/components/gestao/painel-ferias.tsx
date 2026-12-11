"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { Button } from "@/components/ui/button";
import { Seletor } from "@/components/ui/seletor";
import { SeletorData } from "@/components/ui/seletor-data";
import { statusHttpDoErro } from "@/lib/atendimento/abertura-atendimento";
import {
  agendarFerias,
  cancelarFerias,
  CHAVE_FERIAS_VIGENTES,
  consultarFerias,
  definirSubstitutoEmFerias,
  type FichaDeFerias,
} from "@/lib/equipe/ferias";
import type { TextosGestao } from "./apoio";

type Textos = TextosGestao["ferias"];

const NINGUEM = "NINGUEM";
const RODIZIO = "RODIZIO";

const dataCurta = (data: string) => data.split("-").reverse().join("/");

export function PainelFerias({ usuarioId, textos, colegas }: {
  usuarioId: string;
  textos: Textos;
  /** Quem pode ser escolhido para assumir. */
  colegas: { id: string; nome: string }[];
}) {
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
  const substituir = useMutation({
    mutationFn: (valor: string) => {
      if (valor === NINGUEM) return definirSubstitutoEmFerias(usuarioId, null, null);
      if (valor === RODIZIO) return definirSubstitutoEmFerias(usuarioId, "RODIZIO", null);
      return definirSubstitutoEmFerias(usuarioId, "USUARIO", valor);
    },
    onSuccess: aoSalvar,
  });

  if (consulta.isError) return <div role="alert">
    {textos.erro} <Button variant="ghost" onClick={() => void consulta.refetch()}>{textos.tentar}</Button>
  </div>;
  // Com a funcionalidade desligada a ficha não ganha bloco nenhum, nem enquanto carrega.
  if (!consulta.data?.habilitada) return null;

  const { periodos, substituto } = consulta.data;
  const escolhido = !substituto ? NINGUEM : substituto.substitutoId ?? RODIZIO;
  const opcoes = [
    { valor: NINGUEM, rotulo: textos.ninguem },
    { valor: RODIZIO, rotulo: textos.rodizio },
    ...colegas.map((colega) => ({ valor: colega.id, rotulo: colega.nome })),
  ];
  if (!opcoes.some((opcao) => opcao.valor === escolhido)) {
    opcoes.push({ valor: escolhido, rotulo: textos.indisponivel });
  }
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
      <div className="space-y-1 text-sm">
        <p className="font-medium">{textos.quemAssume}</p>
        <Seletor valor={escolhido} onChange={(valor) => substituir.mutate(valor)} placeholder={textos.quemAssume}
          ariaLabel={textos.quemAssume} opcoes={opcoes} desabilitado={substituir.isPending} />
        {substituir.isError && <p role="alert" className="text-destructive">{textos.erroSalvar}</p>}
      </div>
    </section>
  );
}
