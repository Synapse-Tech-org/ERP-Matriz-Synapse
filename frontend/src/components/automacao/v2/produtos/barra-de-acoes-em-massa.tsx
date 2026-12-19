"use client";

import { useState } from "react";

import { preencher } from "@/components/gestao/apoio";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useTextos } from "@/lib/config/textos-provider";
import { filtroDoCorpo } from "@/lib/produtos/api";
import { mensagemDoProblema } from "@/lib/produtos/problemas";
import type { AcaoEmMassa, FiltroDeProdutos, ResultadoDaAcao } from "@/lib/produtos/types";
import { useAcaoEmMassa, useProgressoDaAcao } from "@/lib/produtos/use-produtos";

import estilos from "./produtos.module.css";

/** Seleção por linhas marcadas ou por "todos destes filtros" (vai como `filtro` para o servidor). */
export type Selecao = { modo: "ids"; ids: ReadonlySet<string> } | { modo: "filtro" };

export function BarraDeAcoesEmMassa({ selecao, filtro, podeSelecionarFiltro, onSelecionarFiltro, onLimpar, onConcluida }: {
  selecao: Selecao;
  filtro: FiltroDeProdutos;
  /** Todas as linhas carregadas estão marcadas e há mais páginas no servidor. */
  podeSelecionarFiltro: boolean;
  onSelecionarFiltro: () => void;
  onLimpar: () => void;
  /** Ação síncrona concluída: a seleção é limpa e a barra some, então o aviso fica com a tela. */
  onConcluida: (aviso: string) => void;
}) {
  const textos = useTextos().automacao.v2.produtos;
  const t = textos.massa;
  const acao = useAcaoEmMassa();
  const [resultado, setResultado] = useState<ResultadoDaAcao | null>(null);
  const [confirmarExclusao, setConfirmarExclusao] = useState(false);
  const tarefa = resultado && "id" in resultado ? resultado.id : null;
  const progresso = useProgressoDaAcao(tarefa);
  const quantidade = selecao.modo === "ids" ? selecao.ids.size : null;

  function executar(tipo: AcaoEmMassa) {
    setConfirmarExclusao(false);
    setResultado(null);
    const alvo = selecao.modo === "ids" ? { ids: [...selecao.ids] } : { filtro: filtroDoCorpo(filtro) };
    acao.mutate({ acao: tipo, alvo }, {
      onSuccess: (resposta) => {
        if ("afetados" in resposta) {
          onConcluida(preencher(resposta.afetados === 1 ? t.concluidaUm : t.concluida, { quantidade: resposta.afetados }));
          onLimpar();
        } else {
          setResultado(resposta);
        }
      },
    });
  }

  return (
    <div className={estilos.massa}>
      <span>
        {quantidade === null ? t.todosDoFiltro : preencher(quantidade === 1 ? t.selecionadoUm : t.selecionados, { quantidade })}
      </span>
      {podeSelecionarFiltro && selecao.modo === "ids" && (
        <button type="button" className={estilos.limpar} onClick={onSelecionarFiltro}>{t.selecionarFiltro}</button>
      )}
      <button type="button" className={estilos.botao} disabled={acao.isPending} onClick={() => executar("ATIVAR")}>{t.ativar}</button>
      <button type="button" className={estilos.botao} disabled={acao.isPending} onClick={() => executar("DESATIVAR")}>{t.desativar}</button>
      <button type="button" className={estilos.botao} disabled={acao.isPending} onClick={() => setConfirmarExclusao(true)}>{t.excluir}</button>
      <Andamento resultado={resultado} progresso={progresso.data} erro={acao.isError ? mensagemDoProblema(acao.error, t.falhou) : null} />
      <button type="button" className={estilos.limpar} onClick={onLimpar}>{t.limpar}</button>
      <Dialog open={confirmarExclusao} onOpenChange={(aberto) => !aberto && setConfirmarExclusao(false)}>
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>{t.excluirTitulo}</DialogTitle>
            <DialogDescription>{t.excluirDescricao}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setConfirmarExclusao(false)}>{textos.cancelar}</Button>
            <Button type="button" variant="destructive" onClick={() => executar("EXCLUIR")}>{t.excluir}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Andamento({ resultado, progresso, erro }: {
  resultado: ResultadoDaAcao | null;
  progresso: { status: string; total: number | null; processadas: number } | undefined;
  erro: string | null;
}) {
  const t = useTextos().automacao.v2.produtos.massa;
  let texto = erro ?? "";
  if (!erro && resultado && "id" in resultado && progresso) {
    texto = progresso.status === "FALHOU" ? t.falhou
      : progresso.status === "CONCLUIDA" ? preencher(t.concluida, { quantidade: progresso.processadas })
        : preencher(t.emAndamento, { processadas: progresso.processadas, total: progresso.total ?? resultado.total });
  }
  return <span role="status">{texto}</span>;
}
