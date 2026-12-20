"use client";

import type { CSSProperties, KeyboardEvent } from "react";
import { Check, CircleAlert, ImagePlus, LoaderCircle, Trash2, TriangleAlert } from "lucide-react";

import { preencher } from "@/components/gestao/apoio";
import { Switch } from "@/components/ui/switch";
import { useTextos } from "@/lib/config/textos-provider";
import type { EdicaoDaLinha } from "@/lib/produtos/use-edicao-de-produtos";
import type { DadosDoProduto, Produto, ValorDaCelula } from "@/lib/produtos/types";

import { CelulaDeProduto } from "./celula-de-produto";
import { LARGURA_MARCAR, type ColunaDaTabela } from "./colunas-da-tabela";
import estilos from "./produtos.module.css";

export interface PropsDaLinha {
  id: string;
  /** Produto do servidor; `null` em produto novo que ainda não foi criado. */
  produto: Produto | null;
  novo: boolean;
  dados: DadosDoProduto;
  edicao: EdicaoDaLinha | undefined;
  colunas: readonly ColunaDaTabela[];
  colunaEmEdicao: string | null;
  selecionada: boolean;
  podeEditar: boolean;
  indice: number;
  estilo: CSSProperties;
  onSelecionar: (selecionada: boolean) => void;
  onAbrirFoto: () => void;
  onEditar: (coluna: string) => void;
  onAlterar: (coluna: string, valor: ValorDaCelula | null) => void;
  onSair: () => void;
  onAtivar: (ativo: boolean) => void;
  onDescartar: () => void;
  onTeclaNaEdicao: (evento: KeyboardEvent, coluna: string) => void;
  onTeclaNaGrade: (evento: KeyboardEvent, coluna: string) => void;
}

function valorDaColuna(dados: DadosDoProduto, chave: string): ValorDaCelula | null {
  if (chave === "nome") return dados.nome;
  if (chave === "codigo") return dados.codigo;
  return dados.valores[chave] ?? null;
}

export function LinhaDeProduto(props: PropsDaLinha) {
  const t = useTextos().automacao.v2.produtos;
  const { id, produto, novo, dados, edicao, colunas, colunaEmEdicao, selecionada, podeEditar, indice, estilo } = props;
  const nome = dados.nome.trim() || t.semNome;
  const doErp = produto?.origem === "ERP";
  const motivo = (campo: string) => {
    const codigo = edicao?.erros[campo];
    if (!codigo) return null;
    return t.motivos[codigo as keyof typeof t.motivos] ?? t.motivos.padrao;
  };
  return (
    <div role="row" aria-rowindex={indice + 2} aria-selected={selecionada} className={estilos.linha} style={estilo}
      data-ativo={dados.ativo} data-selecionada={selecionada} data-novo={novo}>
      <div role="cell" className={`${estilos.marcar} ${estilos.fixa}`} style={{ left: 0 }}>
        {produto && (
          <input type="checkbox" checked={selecionada} aria-label={preencher(t.selecionarProduto, { nome })}
            onChange={(evento) => props.onSelecionar(evento.target.checked)} />
        )}
      </div>
      <div role="cell" className={`${estilos.miniatura} ${estilos.fixa}`} style={{ left: LARGURA_MARCAR }}>
        <Miniatura produto={produto} nome={nome} podeEditar={podeEditar} onAbrir={props.onAbrirFoto} />
      </div>
      {colunas.map((coluna) => (
        <CelulaDeProduto
          key={coluna.chave}
          linhaId={id}
          coluna={coluna}
          nomeDoProduto={nome}
          valor={valorDaColuna(dados, coluna.chave)}
          emEdicao={colunaEmEdicao === coluna.chave}
          editavel={podeEditar && !(doErp && (coluna.chave === "nome" || coluna.chave === "codigo" || coluna.origem === "ERP"))}
          erro={motivo(coluna.chave)}
          selo={coluna.chave === "nome" ? (novo && !produto ? t.novo : doErp ? t.doErp : undefined) : undefined}
          onEditar={() => props.onEditar(coluna.chave)}
          onAlterar={(valor) => props.onAlterar(coluna.chave, valor)}
          onSair={props.onSair}
          onTeclaNaEdicao={(evento) => props.onTeclaNaEdicao(evento, coluna.chave)}
          onTeclaNaGrade={(evento) => props.onTeclaNaGrade(evento, coluna.chave)}
        />
      ))}
      <div role="cell" className={estilos.ativo}>
        <Switch checked={dados.ativo} aria-label={preencher(t.ativarProduto, { nome })}
          disabled={!podeEditar || !produto || edicao?.estado === "salvando"}
          onCheckedChange={props.onAtivar} />
      </div>
      <div role="cell" className={estilos.situacao} data-estado={edicao?.estado}>
        <Situacao edicao={edicao} />
        {novo && !produto && podeEditar && (
          <button type="button" aria-label={t.descartarNovo} onClick={props.onDescartar}><Trash2 aria-hidden /></button>
        )}
      </div>
    </div>
  );
}

function Miniatura({ produto, nome, podeEditar, onAbrir }: { produto: Produto | null; nome: string; podeEditar: boolean; onAbrir: () => void }) {
  const t = useTextos().automacao.v2.produtos.foto;
  const url = produto?.foto?.status === "PRONTA" ? produto.foto.miniaturaUrl : null;
  const conteudo = url
    // URL assinada do storage, sem otimização do Next: o arquivo já é a miniatura de 96 px.
    // eslint-disable-next-line @next/next/no-img-element
    ? <img src={url} alt="" loading="lazy" />
    : <ImagePlus aria-hidden />;
  if (!produto) return <span title={t.salvePrimeiro}>{conteudo}</span>;
  if (!url && !podeEditar) return <span role="img" aria-label={t.sem}>{conteudo}</span>;
  return (
    <button type="button" aria-label={preencher(url ? t.abrir : t.adicionar, { nome })} onClick={onAbrir}>
      {conteudo}
    </button>
  );
}

function Situacao({ edicao }: { edicao: EdicaoDaLinha | undefined }) {
  const t = useTextos().automacao.v2.produtos;
  switch (edicao?.estado) {
    case "salvando": return <><LoaderCircle aria-hidden className="animate-spin" />{t.salvando}</>;
    case "salvo": return <><Check aria-hidden />{t.salvo}</>;
    case "erro": return <><CircleAlert aria-hidden /><span title={edicao.mensagem ?? undefined}>{t.naoSalvou}</span></>;
    case "conflito": return <><TriangleAlert aria-hidden />{t.naoSalvou}</>;
    default: return null;
  }
}
