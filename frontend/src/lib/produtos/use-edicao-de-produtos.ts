"use client";

import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { atualizarProduto, criarProduto } from "./api";
import { errosDeCampo, mensagemDoProblema, produtoAtualDoConflito } from "./problemas";
import type { ColunaDoProduto, DadosDoProduto, Produto, ValorDaCelula } from "./types";
import { chavesDeProdutos, substituirProdutoNasListas } from "./use-produtos";
import { motivoLocal, vazio } from "./valores";

/** Espera depois de sair da célula antes de gravar a linha (§7). */
export const ESPERA_PARA_GRAVAR_MS = 600;

export type EstadoDaLinha = "editando" | "salvando" | "salvo" | "erro" | "conflito";

export interface EdicaoDaLinha {
  /** Produto como o servidor tinha quando a edição começou; `null` enquanto o produto novo não foi criado. */
  base: Produto | null;
  rascunho: DadosDoProduto;
  estado: EstadoDaLinha;
  /** Motivo por campo (`nome`, `codigo` ou a chave da coluna). */
  erros: Record<string, string>;
  mensagem: string | null;
  /** Versão do servidor quando a gravação esbarrou em outra edição (409). */
  atual: Produto | null;
}

/** Campo editável da linha: as colunas reais do produto ou a chave de uma coluna de `valores`. */
export type CampoDoProduto = "nome" | "codigo" | "ativo" | string;

const PREFIXO_NOVO = "novo:";
export const ehNovo = (id: string) => id.startsWith(PREFIXO_NOVO);

export function dadosDoProduto(produto: Produto): DadosDoProduto {
  return { nome: produto.nome, codigo: produto.codigo, valores: produto.valores, ativo: produto.ativo };
}

const RASCUNHO_VAZIO: DadosDoProduto = { nome: "", codigo: null, valores: {}, ativo: true };

function comCampo(dados: DadosDoProduto, campo: CampoDoProduto, valor: ValorDaCelula | null): DadosDoProduto {
  if (campo === "nome") return { ...dados, nome: String(valor ?? "") };
  if (campo === "ativo") return { ...dados, ativo: valor === true };
  if (campo === "codigo") return { ...dados, codigo: vazio(valor) ? null : String(valor) };
  return { ...dados, valores: { ...dados.valores, [campo]: vazio(valor) ? null : valor } };
}

function motivosLocais(dados: DadosDoProduto, colunas: readonly ColunaDoProduto[]): Record<string, string> {
  const motivos: Record<string, string> = {};
  if (!dados.nome.trim()) motivos.nome = "OBRIGATORIO";
  for (const coluna of colunas) {
    if (!coluna.ativa || coluna.chave === "nome" || coluna.chave === "codigo") continue;
    const motivo = motivoLocal(coluna, dados.valores[coluna.chave]);
    if (motivo) motivos[coluna.chave] = motivo;
  }
  return motivos;
}

/**
 * Rascunho e gravação de cada linha da tabela, fora das linhas: a lista é virtualizada e uma linha que
 * sai da tela não pode levar junto a alteração pendente. Gravação por linha, com `versao`.
 */
export function useEdicaoDeProdutos(colunas: readonly ColunaDoProduto[]) {
  const cache = useQueryClient();
  const [edicoes, setEdicoes] = useState<Record<string, EdicaoDaLinha>>({});
  const [novos, setNovos] = useState<string[]>([]);
  const espelho = useRef(edicoes);
  const temporizadores = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const contador = useRef(0);

  function mudar(id: string, transformar: (atual: EdicaoDaLinha | undefined) => EdicaoDaLinha | null | undefined) {
    const proximo = { ...espelho.current };
    const resultado = transformar(proximo[id]);
    if (resultado) proximo[id] = resultado;
    else delete proximo[id];
    espelho.current = proximo;
    setEdicoes(proximo);
  }

  function cancelarEspera(id: string) {
    clearTimeout(temporizadores.current.get(id));
    temporizadores.current.delete(id);
  }

  async function gravar(id: string) {
    cancelarEspera(id);
    const edicao = espelho.current[id];
    if (!edicao || edicao.estado !== "editando") return;
    if (!edicao.base && edicao.rascunho === RASCUNHO_VAZIO) return;
    const motivos = motivosLocais(edicao.rascunho, colunas);
    if (Object.keys(motivos).length > 0) {
      mudar(id, (atual) => atual && { ...atual, estado: "erro", erros: motivos, mensagem: null });
      return;
    }
    const enviado = edicao.rascunho;
    mudar(id, (atual) => atual && { ...atual, estado: "salvando", erros: {}, mensagem: null });
    try {
      const produto = edicao.base
        ? await atualizarProduto(edicao.base.id, { ...enviado, versao: edicao.base.versao })
        : await criarProduto(enviado);
      if (edicao.base) substituirProdutoNasListas(cache, produto);
      else void cache.invalidateQueries({ queryKey: chavesDeProdutos.contagem });
      mudar(id, (atual) => atual && (atual.rascunho === enviado
        ? { ...atual, base: produto, rascunho: dadosDoProduto(produto), estado: "salvo" }
        // Alterada de novo enquanto gravava: continua pendente, agora sobre a versão nova.
        : { ...atual, base: produto, estado: "editando" }));
    } catch (erro) {
      const atualDoServidor = produtoAtualDoConflito(erro);
      if (atualDoServidor) {
        mudar(id, (atual) => atual && { ...atual, estado: "conflito", atual: atualDoServidor });
        return;
      }
      const porCampo = Object.fromEntries(errosDeCampo(erro).map(({ campo, motivo }) => [campo, motivo]));
      mudar(id, (atual) => atual && { ...atual, estado: "erro", erros: porCampo, mensagem: mensagemDoProblema(erro, "") || null });
    }
  }

  useEffect(() => {
    const pendentes = temporizadores.current;
    return () => {
      // Sair da aba com uma linha esperando o tempo de gravar: grava já, em vez de perder.
      for (const id of [...pendentes.keys()]) void gravar(id);
    };
    // `gravar` lê o estado pelo espelho; registrar uma vez basta.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function alterar(id: string, produto: Produto | null, campo: CampoDoProduto, valor: ValorDaCelula | null) {
    cancelarEspera(id);
    mudar(id, (atual) => {
      const continua = atual && atual.estado !== "salvo";
      const base = continua ? atual.base : produto ?? atual?.base ?? null;
      const rascunho = continua ? atual.rascunho : base ? dadosDoProduto(base) : RASCUNHO_VAZIO;
      const erros = { ...(atual?.erros ?? {}) };
      delete erros[campo];
      return { base, rascunho: comCampo(rascunho, campo, valor), estado: atual?.estado === "conflito" ? "conflito" : "editando", erros, mensagem: null, atual: atual?.atual ?? null };
    });
  }

  /** Saiu da célula: grava depois da espera, se nada mudar antes. */
  function aoSairDaCelula(id: string) {
    if (espelho.current[id]?.estado !== "editando") return;
    cancelarEspera(id);
    temporizadores.current.set(id, setTimeout(() => void gravar(id), ESPERA_PARA_GRAVAR_MS));
  }

  /** O interruptor grava na hora, junto com o que a linha tiver pendente (mesma versão, sem corrida). */
  function alternarAtivo(id: string, produto: Produto | null, ativo: boolean) {
    alterar(id, produto, "ativo", ativo);
    void gravar(id);
  }

  function adicionar(): string {
    const id = `${PREFIXO_NOVO}${contador.current++}`;
    mudar(id, () => ({ base: null, rascunho: RASCUNHO_VAZIO, estado: "editando", erros: {}, mensagem: null, atual: null }));
    setNovos((atuais) => [id, ...atuais]);
    return id;
  }

  function descartarNovo(id: string) {
    cancelarEspera(id);
    mudar(id, () => null);
    setNovos((atuais) => atuais.filter((item) => item !== id));
  }

  /** Conflito: fica com o que está no servidor. */
  function recarregar(id: string) {
    const atualDoServidor = espelho.current[id]?.atual;
    if (!atualDoServidor) return;
    substituirProdutoNasListas(cache, atualDoServidor);
    mudar(id, (atual) => atual && { ...atual, base: atualDoServidor, rascunho: dadosDoProduto(atualDoServidor), estado: "salvo", atual: null, erros: {} });
  }

  /** Conflito: grava o rascunho por cima da versão que está no servidor. */
  function manterOMeu(id: string) {
    const atualDoServidor = espelho.current[id]?.atual;
    if (!atualDoServidor) return;
    mudar(id, (atual) => atual && { ...atual, base: atualDoServidor, estado: "editando", atual: null });
    void gravar(id);
  }

  /** Dados que a linha mostra: o rascunho enquanto houver um, senão o produto do servidor. */
  function dadosDaLinha(id: string, produto: Produto | null): DadosDoProduto {
    const edicao = edicoes[id];
    if (edicao && (edicao.estado !== "salvo" || !produto)) return edicao.rascunho;
    return produto ? dadosDoProduto(produto) : RASCUNHO_VAZIO;
  }

  /** Produtos criados nesta tela aparecem no topo, pelo id local; somem da lista do servidor para não repetir. */
  const criadosAqui = new Set(novos.map((id) => edicoes[id]?.base?.id).filter((id): id is string => Boolean(id)));

  return {
    edicoes, novos, criadosAqui, alterar, alternarAtivo, aoSairDaCelula, gravar, adicionar, descartarNovo, recarregar, manterOMeu, dadosDaLinha,
  };
}
