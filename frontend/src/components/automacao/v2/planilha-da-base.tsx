"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";

import { preencher } from "@/components/gestao/apoio";
import { IconeFrontendV2 } from "@/components/shell/icone-frontend-v2";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { emBranco, type ItemFaq } from "@/lib/automacao/conteudo-faq";
import { estaIntocada, filtrarLinhas, type ColunaDaBase, type LinhaDaBase } from "@/lib/automacao/planilha-faq";
import type { ParametroAutomacao } from "@/lib/automacao/types";
import { useTextos } from "@/lib/config/textos-provider";

import { BarraDeSalvar } from "./barra-de-salvar";
import { Vazio } from "./cartao";
import { DetalhesTecnicos } from "./cartao-de-ajustes";
import { LinhaDaPlanilha } from "./linha-da-planilha";
import estilos from "./planilha.module.css";
import { useRascunhoDaBase } from "./use-rascunho-da-base";

const COLUNAS: readonly ColunaDaBase[] = ["pergunta", "resposta"];

interface Celula { id: string; coluna: ColunaDaBase }

export function PlanilhaDaBase({ parametro, itens, podeEditar }: { parametro: ParametroAutomacao; itens: ItemFaq[]; podeEditar: boolean }) {
  const t = useTextos().automacao.v2.faq;
  const base = useRascunhoDaBase(parametro, itens);
  const [busca, setBusca] = useState("");
  const [celula, setCelula] = useState<Celula | null>(null);
  const [aExcluir, setAExcluir] = useState<LinhaDaBase | null>(null);
  const folha = useRef<HTMLDivElement>(null);
  /** Célula que recebe o foco quando a edição fecha pelo teclado. */
  const focoAoFechar = useRef<Celula | null>(null);
  const visiveis = filtrarLinhas(base.linhas, busca, celula?.id);

  useEffect(() => {
    const alvo = focoAoFechar.current;
    if (celula || !alvo) return;
    focoAoFechar.current = null;
    folha.current?.querySelector<HTMLElement>(`[data-celula="${alvo.id}:${alvo.coluna}"]`)?.focus();
  }, [celula]);

  function novaLinha() {
    setBusca("");
    setCelula({ id: base.adicionar(), coluna: "pergunta" });
  }

  function aoTeclar(evento: KeyboardEvent, atual: Celula) {
    if (evento.key === "Escape") {
      evento.preventDefault();
      focoAoFechar.current = atual;
      setCelula(null);
    }
    if (evento.key !== "Tab") return;
    const celulas = visiveis.flatMap(({ linha }) => COLUNAS.map((coluna) => ({ id: linha.id, coluna })));
    const posicao = celulas.findIndex(({ id, coluna }) => id === atual.id && coluna === atual.coluna);
    const proxima = celulas[posicao + (evento.shiftKey ? -1 : 1)];
    if (proxima) evento.preventDefault();
    // Nas pontas a tecla segue o caminho normal e sai da planilha.
    setCelula(proxima ?? null);
  }

  function pedirExclusao(linha: LinhaDaBase) {
    if (estaIntocada(linha)) excluir(linha);
    else setAExcluir(linha);
  }

  function excluir(linha: LinhaDaBase) {
    base.excluir(linha.id);
    setCelula(null);
    setAExcluir(null);
  }

  function descartar() {
    base.descartar();
    setCelula(null);
  }

  if (base.linhas.length === 0 && !base.sujo) {
    return (
      <>
        <Vazio titulo={t.vazioTitulo} texto={t.vazioDescricao}>
          {podeEditar && <Button type="button" size="sm" onClick={novaLinha}>{t.criarPrimeira}</Button>}
        </Vazio>
        <DetalhesTecnicos chaves={[parametro.chave]} />
      </>
    );
  }

  return (
    <div className={estilos.quadro} data-slot="automacao-planilha">
      <section className={estilos.planilha} aria-label={t.tabela}>
        <div className={estilos.ferramentas}>
          <label className={estilos.busca}>
            <IconeFrontendV2 nome="search-line" />
            <input type="search" aria-label={t.buscar} placeholder={t.buscar} value={busca} onChange={(evento) => setBusca(evento.target.value)} />
          </label>
          {podeEditar && (
            <button type="button" className={estilos.nova} disabled={base.salvando} onClick={novaLinha}>
              <IconeFrontendV2 nome="add-line" />{t.nova}
            </button>
          )}
        </div>
        <div ref={folha} className={estilos.folha}>
          <div role="table" aria-label={t.tabela}>
            <div role="rowgroup" className={estilos.cabecalho}>
              <div role="row">
                <span role="columnheader" aria-label={t.numero} />
                <span role="columnheader">{t.pergunta}</span>
                <span role="columnheader">{t.resposta}</span>
                <span role="columnheader">{t.usar}</span>
                <span role="columnheader" aria-label={t.acoes} />
              </div>
            </div>
            <div role="rowgroup">
              {visiveis.map(({ linha, numero }) => (
                <LinhaDaPlanilha
                  key={linha.id}
                  linha={linha}
                  numero={numero}
                  emEdicao={celula?.id === linha.id ? celula.coluna : null}
                  podeEditar={podeEditar}
                  ocupada={base.salvando}
                  onEditar={(coluna) => setCelula({ id: linha.id, coluna })}
                  onTecla={(evento, coluna) => aoTeclar(evento, { id: linha.id, coluna })}
                  onAlterar={(mudanca) => base.alterar(linha.id, mudanca)}
                  onExcluir={() => pedirExclusao(linha)}
                />
              ))}
            </div>
          </div>
          {visiveis.length === 0 && busca.trim() !== "" && <p className={estilos.semResultado} role="status">{t.semResultado}</p>}
          {podeEditar && (
            <button type="button" className={estilos.adicionar} disabled={base.salvando} onClick={novaLinha}>
              <IconeFrontendV2 nome="add-line" />{t.adicionar}
            </button>
          )}
        </div>
        <RodapeDaPlanilha linhas={base.linhas} visiveis={visiveis.length} podeEditar={podeEditar} />
      </section>
      <DetalhesTecnicos chaves={[parametro.chave]} />
      <BarraDeSalvar
        sujo={base.sujo}
        salvando={base.salvando}
        salvo={base.salvo}
        impedimento={base.temIncompleta ? t.incompletas : null}
        aviso={base.desatualizado ? t.mudouEmOutroLugar : null}
        onSalvar={() => void base.salvar()}
        onDescartar={descartar}
      />
      <ConfirmarExclusao linha={aExcluir} onFechar={() => setAExcluir(null)} onExcluir={excluir} />
    </div>
  );
}

function RodapeDaPlanilha({ linhas, visiveis, podeEditar }: { linhas: LinhaDaBase[]; visiveis: number; podeEditar: boolean }) {
  const t = useTextos().automacao.v2.faq;
  const total = linhas.length;
  const ativas = linhas.filter(({ item }) => item.ativo).length;
  const resumo = [
    preencher(total === 1 ? t.totalUma : t.total, { total }),
    preencher(ativas === 1 ? t.usadaUma : t.usadas, { ativas }),
    visiveis < total ? preencher(t.mostrando, { visiveis }) : "",
  ].filter(Boolean).join(" · ");
  return (
    <footer className={estilos.rodape}>
      <span>{resumo}</span>
      {podeEditar && (
        <span className={estilos.dica}>
          {t.dica} <kbd>{t.teclaAvanca}</kbd> {t.avanca} <kbd>{t.teclaSai}</kbd> {t.sai}
        </span>
      )}
    </footer>
  );
}

function ConfirmarExclusao({ linha, onFechar, onExcluir }: {
  linha: LinhaDaBase | null;
  onFechar: () => void;
  onExcluir: (linha: LinhaDaBase) => void;
}) {
  const t = useTextos().automacao.v2.faq;
  return (
    <Dialog open={linha !== null} onOpenChange={(aberto) => !aberto && onFechar()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t.excluirTitulo}</DialogTitle>
          <DialogDescription>
            {linha && !emBranco(linha.item.pergunta) ? <strong className={estilos.citacao}>{linha.item.pergunta}</strong> : null}
            {t.excluirDescricao}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onFechar}>{t.cancelar}</Button>
          <Button type="button" variant="destructive" onClick={() => linha && onExcluir(linha)}>{t.excluir}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
