"use client";

import { useEffect, useState, type KeyboardEvent, type PointerEvent } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";

import { preencher } from "@/components/gestao/apoio";
import { useTextos } from "@/lib/config/textos-provider";
import type { useNavegacaoDaPlanilha } from "@/lib/planilha/use-navegacao-da-planilha";
import type { useEdicaoDeProdutos } from "@/lib/produtos/use-edicao-de-produtos";
import { LARGURA_MAXIMA, LARGURA_MINIMA, useLargurasDasColunas } from "@/lib/produtos/use-larguras-das-colunas";
import type { ColunaDoProduto, Produto } from "@/lib/produtos/types";

import { colunasDaTabela, gradeDaTabela, larguraDaTabela, LARGURA_MARCAR, type ColunaDaTabela } from "./colunas-da-tabela";
import { IconeDoTipo } from "./icone-do-tipo";
import { LinhaDeProduto } from "./linha-de-produto";
import estilos from "./produtos.module.css";

export const ALTURA_DA_LINHA = 52;
const ALTURA_DO_CABECALHO = 40;
/** Linhas antes do fim que já pedem a próxima página. */
const FOLGA_PARA_CARREGAR = 15;
const PASSO_DA_LARGURA = 16;

export interface LinhaDaTabela {
  id: string;
  produto: Produto | null;
  novo: boolean;
}

interface Props {
  linhas: readonly LinhaDaTabela[];
  colunas: readonly ColunaDoProduto[];
  edicao: ReturnType<typeof useEdicaoDeProdutos>;
  navegacao: ReturnType<typeof useNavegacaoDaPlanilha<string>>;
  podeEditar: boolean;
  selecionados: ReadonlySet<string>;
  todosMarcados: boolean;
  temMais: boolean;
  carregandoMais: boolean;
  onCarregarMais: () => void;
  onSelecionar: (id: string, selecionado: boolean) => void;
  onSelecionarTodos: (selecionados: boolean) => void;
  onAbrirFoto: (produto: Produto) => void;
}

export function TabelaDeProdutos(props: Props) {
  const { linhas, edicao, navegacao, podeEditar, temMais, carregandoMais, onCarregarMais } = props;
  const t = useTextos().automacao.v2.produtos;
  const { larguras, ajustar } = useLargurasDasColunas();
  const [provisoria, setProvisoria] = useState<{ chave: string; largura: number } | null>(null);
  const colunas = colunasDaTabela(props.colunas, provisoria ? { ...larguras, [provisoria.chave]: provisoria.largura } : larguras);
  const grade = gradeDaTabela(colunas);
  const largura = larguraDaTabela(colunas);

  const virtualizador = useVirtualizer({
    count: linhas.length,
    getScrollElement: () => navegacao.folha.current,
    getItemKey: (indice) => linhas[indice]?.id ?? indice,
    estimateSize: () => ALTURA_DA_LINHA,
    overscan: 8,
    paddingStart: ALTURA_DO_CABECALHO,
    scrollPaddingStart: ALTURA_DO_CABECALHO,
  });
  const itens = virtualizador.getVirtualItems();
  const ultimoVisivel = itens.at(-1)?.index ?? -1;

  useEffect(() => {
    if (temMais && !carregandoMais && ultimoVisivel >= linhas.length - FOLGA_PARA_CARREGAR) onCarregarMais();
  }, [ultimoVisivel, linhas.length, temMais, carregandoMais, onCarregarMais]);

  const teclas = navegacao.teclado({
    ids: linhas.map(({ id }) => id),
    colunas: colunas.map(({ chave }) => chave),
    enter: true,
    rolarAte: (indice) => virtualizador.scrollToIndex(indice, { align: "auto" }),
  });

  function aoTeclarNaEdicao(evento: KeyboardEvent, id: string, coluna: ColunaDaTabela) {
    // No texto longo Enter quebra linha; só Tab e Esc saem.
    if (coluna.tipo === "TEXTO_LONGO" && evento.key === "Enter") return;
    teclas.naEdicao(evento, { id, coluna: coluna.chave });
  }

  return (
    <div ref={navegacao.folha} className={estilos.folha}>
      <div role="table" aria-label={t.tabela} aria-rowcount={temMais ? -1 : linhas.length + 1}
        className={estilos.tabela} style={{ width: largura, height: virtualizador.getTotalSize() }}>
        <div role="rowgroup" className={estilos.cabecalho}>
          <div role="row" aria-rowindex={1} style={{ gridTemplateColumns: grade, width: largura }}>
            <span role="columnheader" className={`${estilos.titulo} ${estilos.fixa} ${estilos.marcar}`} style={{ left: 0 }}>
              <input type="checkbox" aria-label={t.selecionarTodos} checked={props.todosMarcados}
                disabled={linhas.every(({ produto }) => !produto)}
                onChange={(evento) => props.onSelecionarTodos(evento.target.checked)} />
            </span>
            <span role="columnheader" className={`${estilos.titulo} ${estilos.fixa}`} style={{ left: LARGURA_MARCAR }} data-centro="true">
              {t.colunaFoto}
            </span>
            {colunas.map((coluna) => (
              <span key={coluna.chave} role="columnheader" style={coluna.fixaNaTela ? { left: coluna.esquerda } : undefined}
                className={`${estilos.titulo} ${coluna.fixaNaTela ? `${estilos.fixa} ${estilos.ultimaFixa}` : ""}`}>
                <IconeDoTipo tipo={coluna.tipo} />
                <span>{coluna.rotulo}</span>
                <span className={estilos.somenteLeitor}>{preencher(t.aria.tipoDaColuna, { tipo: t.tipos[coluna.tipo] })}</span>
                <AlcaDeLargura coluna={coluna} arrastando={provisoria?.chave === coluna.chave}
                  onArrastar={(nova) => setProvisoria({ chave: coluna.chave, largura: nova })}
                  onAjustar={(nova) => { setProvisoria(null); ajustar(coluna.chave, nova); }} />
              </span>
            ))}
            <span role="columnheader" className={estilos.titulo} data-centro="true">{t.colunaAtivo}</span>
            <span role="columnheader" className={estilos.titulo}>{t.colunaSituacao}</span>
          </div>
        </div>
        <div role="rowgroup">
          {itens.map((item) => {
            const linha = linhas[item.index];
            if (!linha) return null;
            const { id, produto, novo } = linha;
            return (
              <LinhaDeProduto
                key={id}
                id={id}
                produto={produto}
                novo={novo}
                dados={edicao.dadosDaLinha(id, produto)}
                edicao={edicao.edicoes[id]}
                colunas={colunas}
                colunaEmEdicao={navegacao.celula?.id === id ? navegacao.celula.coluna : null}
                selecionada={produto !== null && props.selecionados.has(produto.id)}
                podeEditar={podeEditar}
                indice={item.index}
                estilo={{ top: item.start, height: ALTURA_DA_LINHA, width: largura, gridTemplateColumns: grade }}
                onSelecionar={(selecionado) => produto && props.onSelecionar(produto.id, selecionado)}
                onAbrirFoto={() => produto && props.onAbrirFoto(produto)}
                onEditar={(coluna) => navegacao.editar({ id, coluna })}
                onAlterar={(coluna, valor) => edicao.alterar(id, produto, coluna, valor)}
                onSair={() => edicao.aoSairDaCelula(id)}
                onAtivar={(ativo) => edicao.alternarAtivo(id, produto, ativo)}
                onDescartar={() => edicao.descartarNovo(id)}
                onTeclaNaEdicao={(evento, chave) => aoTeclarNaEdicao(evento, id, colunas.find((coluna) => coluna.chave === chave)!)}
                onTeclaNaGrade={(evento, coluna) => teclas.naGrade(evento, { id, coluna })}
              />
            );
          })}
        </div>
      </div>
      {carregandoMais && <p role="status" className={estilos.mais}>{t.carregandoMais}</p>}
    </div>
  );
}

/** Alça entre títulos: arrastar com o ponteiro ou setas com o teclado. A largura fica no navegador. */
function AlcaDeLargura({ coluna, arrastando, onArrastar, onAjustar }: {
  coluna: ColunaDaTabela;
  arrastando: boolean;
  onArrastar: (largura: number) => void;
  onAjustar: (largura: number) => void;
}) {
  const t = useTextos().automacao.v2.produtos;
  const [inicio, setInicio] = useState<{ x: number; largura: number } | null>(null);
  const larguraDoPonteiro = (evento: PointerEvent) => (inicio ? inicio.largura + evento.clientX - inicio.x : coluna.largura);

  return (
    <span
      role="separator"
      tabIndex={0}
      aria-orientation="vertical"
      aria-label={preencher(t.ajustarLargura, { coluna: coluna.rotulo })}
      aria-valuenow={coluna.largura}
      aria-valuemin={LARGURA_MINIMA}
      aria-valuemax={LARGURA_MAXIMA}
      className={estilos.alca}
      data-arrastando={arrastando}
      onPointerDown={(evento) => {
        evento.currentTarget.setPointerCapture(evento.pointerId);
        setInicio({ x: evento.clientX, largura: coluna.largura });
      }}
      onPointerMove={(evento) => inicio && onArrastar(Math.max(LARGURA_MINIMA, Math.min(LARGURA_MAXIMA, larguraDoPonteiro(evento))))}
      onPointerUp={(evento) => {
        if (!inicio) return;
        onAjustar(larguraDoPonteiro(evento));
        setInicio(null);
      }}
      onKeyDown={(evento) => {
        const passo = evento.shiftKey ? PASSO_DA_LARGURA * 4 : PASSO_DA_LARGURA;
        if (evento.key === "ArrowRight") onAjustar(coluna.largura + passo);
        else if (evento.key === "ArrowLeft") onAjustar(coluna.largura - passo);
        else return;
        evento.preventDefault();
      }}
    />
  );
}
