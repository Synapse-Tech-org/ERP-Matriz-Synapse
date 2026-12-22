"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, GripVertical, Lock, Pencil } from "lucide-react";

import { preencher } from "@/components/gestao/apoio";
import { Button } from "@/components/ui/button";
import { useTextos } from "@/lib/config/textos-provider";
import { mover, separarColunas } from "@/lib/produtos/ordem-das-colunas";
import { mensagemDoProblema } from "@/lib/produtos/problemas";
import type { ColunaDoProduto } from "@/lib/produtos/types";
import { useAtivacaoDeColuna, useOrdenarColunas } from "@/lib/produtos/use-produtos";

import { FormularioDeColuna } from "./formulario-de-coluna";
import { IconeDoTipo } from "./icone-do-tipo";
import { PainelLateral } from "./painel-lateral";
import estilos from "./produtos.module.css";

export function PainelDeColunas({ aberto, colunas, onFechar }: { aberto: boolean; colunas: readonly ColunaDoProduto[]; onFechar: () => void }) {
  const textos = useTextos().automacao.v2.produtos;
  const c = textos.colunasPainel;
  const ordenar = useOrdenarColunas();
  const ativacao = useAtivacaoDeColuna();
  const [editando, setEditando] = useState<string | null>(null);
  const [criando, setCriando] = useState(false);
  const [arrastada, setArrastada] = useState<string | null>(null);
  const [alvo, setAlvo] = useState<string | null>(null);
  const { fixas, moveis, inativas } = separarColunas(colunas);
  const idsMoveis = moveis.map(({ id }) => id);

  function reordenar(id: string, destino: number) {
    const novos = mover(idsMoveis, id, destino);
    if (novos.join() !== idsMoveis.join()) ordenar.mutate([...fixas.map(({ id: fixa }) => fixa), ...novos]);
  }

  const item = (coluna: ColunaDoProduto, posicao: number | null) => (
    <ItemDeColuna
      key={coluna.id}
      coluna={coluna}
      posicao={posicao}
      total={idsMoveis.length}
      editando={editando === coluna.id}
      arrastando={arrastada === coluna.id}
      alvo={alvo === coluna.id && arrastada !== coluna.id}
      ocupado={ordenar.isPending || ativacao.isPending}
      onEditar={() => setEditando(editando === coluna.id ? null : coluna.id)}
      onMover={(destino) => reordenar(coluna.id, destino)}
      onAtivar={(ativa) => ativacao.mutate({ id: coluna.id, ativa })}
      onArrastar={(inicio) => setArrastada(inicio ? coluna.id : null)}
      onAlvo={() => setAlvo(coluna.id)}
      onSoltar={() => {
        if (arrastada && posicao !== null) reordenar(arrastada, posicao);
        setArrastada(null);
        setAlvo(null);
      }}
    />
  );

  return (
    <PainelLateral aberto={aberto} onFechar={onFechar} titulo={c.titulo} descricao={c.descricao}>
      <section className={estilos.listaDeColunas} aria-label={c.ativas}>
        <h3>{c.ativas}</h3>
        {fixas.map((coluna) => item(coluna, null))}
        {moveis.map((coluna, indice) => item(coluna, indice))}
      </section>
      {(ordenar.isError || ativacao.isError) && (
        <p role="alert" className={estilos.mensagemDeErro}>
          {mensagemDoProblema(ordenar.error ?? ativacao.error, ordenar.isError ? c.erroOrdem : c.erro)}
        </p>
      )}
      {criando
        ? <FormularioDeColuna onSalvo={() => setCriando(false)} onCancelar={() => setCriando(false)} />
        : <Button type="button" variant="outline" className="self-start" onClick={() => setCriando(true)}>{c.nova}</Button>}
      {inativas.length > 0 && (
        <section className={estilos.listaDeColunas} aria-label={c.inativas}>
          <h3>{c.inativas}</h3>
          <p className={estilos.ajuda}>{c.inativasAjuda}</p>
          {inativas.map((coluna) => item(coluna, null))}
        </section>
      )}
    </PainelLateral>
  );
}

function ItemDeColuna({ coluna, posicao, total, editando, arrastando, alvo, ocupado, onEditar, onMover, onAtivar, onArrastar, onAlvo, onSoltar }: {
  coluna: ColunaDoProduto;
  /** Posição entre as colunas que podem mudar de lugar; `null` nas fixas e desativadas. */
  posicao: number | null;
  total: number;
  editando: boolean;
  arrastando: boolean;
  alvo: boolean;
  ocupado: boolean;
  onEditar: () => void;
  onMover: (destino: number) => void;
  onAtivar: (ativa: boolean) => void;
  onArrastar: (inicio: boolean) => void;
  onAlvo: () => void;
  onSoltar: () => void;
}) {
  const textos = useTextos().automacao.v2.produtos;
  const c = textos.colunasPainel;
  const movel = posicao !== null;
  const marcas = [
    coluna.obrigatoria && c.obrigatoria,
    coluna.pesquisavel && c.pesquisavel,
    coluna.visivelParaIa && c.usadaPelaIa,
  ].filter((marca): marca is string => Boolean(marca));

  return (
    <div
      className={estilos.itemDeColuna}
      data-arrastando={arrastando}
      data-alvo={alvo}
      draggable={movel && !editando}
      onDragStart={(evento) => { evento.dataTransfer.effectAllowed = "move"; onArrastar(true); }}
      onDragEnd={() => onArrastar(false)}
      onDragOver={(evento) => { if (movel) { evento.preventDefault(); onAlvo(); } }}
      onDrop={(evento) => { evento.preventDefault(); onSoltar(); }}
    >
      <div className={estilos.itemTopo}>
        {movel
          ? <span className={estilos.puxador} title={preencher(c.arrastar, { coluna: coluna.rotulo })}><GripVertical aria-hidden /></span>
          : coluna.fixa ? <span className={estilos.puxador} title={c.fixa}><Lock aria-label={c.fixa} /></span> : <span className={estilos.puxador} />}
        <IconeDoTipo tipo={coluna.tipo} />
        <div className={estilos.itemNome}>
          <strong>{coluna.rotulo}</strong>
          <div className={estilos.marcas}>
            <span>{textos.tipos[coluna.tipo]}</span>
            {marcas.map((marca) => <span key={marca}>{marca}</span>)}
          </div>
        </div>
        <div className={estilos.itemAcoes}>
          {movel && (
            <>
              <button type="button" aria-label={preencher(c.subir, { coluna: coluna.rotulo })} disabled={ocupado || posicao === 0}
                onClick={() => onMover(posicao - 1)}><ArrowUp aria-hidden /></button>
              <button type="button" aria-label={preencher(c.descer, { coluna: coluna.rotulo })} disabled={ocupado || posicao === total - 1}
                onClick={() => onMover(posicao + 1)}><ArrowDown aria-hidden /></button>
            </>
          )}
          <button type="button" aria-label={preencher(c.editar, { coluna: coluna.rotulo })} aria-expanded={editando} onClick={onEditar}>
            <Pencil aria-hidden />
          </button>
          {!coluna.fixa && (
            <Button type="button" variant="ghost" size="sm" disabled={ocupado} onClick={() => onAtivar(!coluna.ativa)}>
              {coluna.ativa ? c.desativar : c.reativar}
            </Button>
          )}
        </div>
      </div>
      {editando && <FormularioDeColuna coluna={coluna} onSalvo={onEditar} onCancelar={onEditar} />}
    </div>
  );
}
