"use client";

import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Seletor } from "@/components/ui/seletor";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useTextos } from "@/lib/config/textos-provider";
import { mensagemDoProblema } from "@/lib/produtos/problemas";
import { TIPOS_DE_COLUNA, type ColunaDoProduto, type DadosDaColuna, type TipoDeColuna } from "@/lib/produtos/types";
import { useAtualizarColuna, useCriarColuna } from "@/lib/produtos/use-produtos";

import estilos from "./produtos.module.css";

type Marcacao = "obrigatoria" | "pesquisavel" | "visivelParaIa";

/** Na coluna fixa só rótulo e "A IA usa" mudam; o código também pode deixar de ser pesquisável (§3.3). */
export function marcacaoEditavel(coluna: ColunaDoProduto | undefined, marcacao: Marcacao): boolean {
  if (!coluna?.fixa) return true;
  return marcacao === "visivelParaIa" || (marcacao === "pesquisavel" && coluna.chave === "codigo");
}

function dadosIniciais(coluna: ColunaDoProduto | undefined, sugestao: Partial<DadosDaColuna>): DadosDaColuna {
  return {
    rotulo: coluna?.rotulo ?? sugestao.rotulo ?? "",
    tipo: coluna?.tipo ?? sugestao.tipo ?? "TEXTO",
    opcoes: coluna?.opcoes ?? null,
    obrigatoria: coluna?.obrigatoria ?? false,
    pesquisavel: coluna?.pesquisavel ?? false,
    visivelParaIa: coluna?.visivelParaIa ?? true,
    largura: coluna?.largura ?? null,
  };
}

/** Cria (sem `coluna`) ou edita uma coluna. Recusas do servidor (tipo incompatível, opção em uso…) aparecem como vieram. */
export function FormularioDeColuna({ coluna, sugestao = {}, onSalvo, onCancelar }: {
  coluna?: ColunaDoProduto;
  sugestao?: Partial<DadosDaColuna>;
  onSalvo: (coluna: ColunaDoProduto) => void;
  onCancelar: () => void;
}) {
  const t = useTextos().automacao.v2.produtos;
  const c = t.colunasPainel;
  const id = useId();
  const [dados, setDados] = useState(() => dadosIniciais(coluna, sugestao));
  const [opcoes, setOpcoes] = useState(() => (dados.opcoes ?? []).join("\n"));
  const criar = useCriarColuna();
  const atualizar = useAtualizarColuna();
  const mutacao = coluna ? atualizar : criar;
  const listaDeOpcoes = opcoes.split("\n").map((opcao) => opcao.trim()).filter(Boolean);
  const valido = dados.rotulo.trim() !== "" && (dados.tipo !== "LISTA" || listaDeOpcoes.length > 0);

  function salvar() {
    const corpo: DadosDaColuna = { ...dados, rotulo: dados.rotulo.trim(), opcoes: dados.tipo === "LISTA" ? listaDeOpcoes : null };
    const aoSalvar = { onSuccess: (salva: unknown) => onSalvo(salva as ColunaDoProduto) };
    if (coluna) atualizar.mutate({ coluna, dados: corpo }, aoSalvar);
    else criar.mutate(corpo, aoSalvar);
  }

  const marcacoes: { chave: Marcacao; rotulo: string; ajuda: string }[] = [
    { chave: "obrigatoria", rotulo: c.obrigatoria, ajuda: c.obrigatoriaAjuda },
    { chave: "pesquisavel", rotulo: c.pesquisavel, ajuda: c.pesquisavelAjuda },
    { chave: "visivelParaIa", rotulo: c.usadaPelaIa, ajuda: c.usadaPelaIaAjuda },
  ];

  return (
    <form className={estilos.formulario} data-novo={!coluna} onSubmit={(evento) => { evento.preventDefault(); if (valido) salvar(); }}>
      <label className={estilos.campo}>
        {c.rotulo}
        <Input value={dados.rotulo} autoFocus={!coluna} onChange={(evento) => setDados({ ...dados, rotulo: evento.target.value })} />
      </label>
      <div className={estilos.campo}>
        <span>{c.tipo}</span>
        <Seletor
          ariaLabel={c.tipo}
          valor={dados.tipo}
          desabilitado={coluna?.fixa}
          placeholder={c.tipo}
          opcoes={TIPOS_DE_COLUNA.map((tipo) => ({ valor: tipo, rotulo: t.tipos[tipo] }))}
          onChange={(valor) => valor && setDados({ ...dados, tipo: valor as TipoDeColuna })}
        />
      </div>
      {dados.tipo === "LISTA" && (
        <label className={estilos.campo}>
          {c.opcoes}
          <Textarea rows={4} value={opcoes} aria-describedby={`${id}-opcoes`} onChange={(evento) => setOpcoes(evento.target.value)} />
          <span id={`${id}-opcoes`} className={estilos.ajuda}>{c.opcoesAjuda}</span>
        </label>
      )}
      {marcacoes.map(({ chave, rotulo, ajuda }) => (
        <div key={chave} className={estilos.marcacao}>
          <div id={`${id}-${chave}`}>{rotulo}<span>{ajuda}</span></div>
          <Switch aria-labelledby={`${id}-${chave}`} checked={dados[chave]} disabled={!marcacaoEditavel(coluna, chave)}
            onCheckedChange={(marcado) => setDados({ ...dados, [chave]: marcado })} />
        </div>
      ))}
      {mutacao.isError && <p role="alert" className={estilos.mensagemDeErro}>{mensagemDoProblema(mutacao.error, c.erro)}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" size="sm" onClick={onCancelar}>{t.cancelar}</Button>
        <Button type="submit" size="sm" disabled={!valido || mutacao.isPending}>{coluna ? c.salvar : c.criar}</Button>
      </div>
    </form>
  );
}
