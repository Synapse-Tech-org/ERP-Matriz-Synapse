import { useState } from "react";

import type { ParametroAutomacao } from "@/lib/automacao/types";
import { useAtualizarParametroAutomacao } from "@/lib/automacao/use-automacao";
import { useTextos } from "@/lib/config/textos-provider";

import { useAlteracaoPendente, useAutomacaoV2 } from "./contexto";
import { erroDoValor, valorParaGravar } from "./valor-do-parametro";

/**
 * Valores digitados e ainda não salvos de um conjunto de parâmetros. Salvar envia um por um: o que o
 * CRM recusar continua no campo, com o erro ao lado; o que ele aceitar sai do rascunho.
 */
export function useRascunhos(editaveis: readonly ParametroAutomacao[]) {
  const comum = useTextos().automacao.v2.comum;
  const atualizar = useAtualizarParametroAutomacao();
  const { avisarErro } = useAutomacaoV2();
  const [rascunhos, setRascunhos] = useState<Readonly<Record<string, string>>>({});
  const [falhas, setFalhas] = useState<ReadonlySet<string>>(new Set());
  const [salvando, setSalvando] = useState(false);
  const [salvo, setSalvo] = useState(false);

  const alterado = (p: ParametroAutomacao) => rascunhos[p.chave] !== undefined && rascunhos[p.chave] !== p.valor;
  const pendentes = editaveis.filter(alterado);
  const sujo = pendentes.length > 0;
  useAlteracaoPendente(sujo);

  function editar(chave: string, valor: string) {
    setSalvo(false);
    setFalhas((atuais) => new Set([...atuais].filter((item) => item !== chave)));
    setRascunhos((atuais) => ({ ...atuais, [chave]: valor }));
  }

  function erroDe(parametro: ParametroAutomacao): string | null {
    const digitado = alterado(parametro) ? erroDoValor(parametro, rascunhos[parametro.chave], comum) : null;
    return digitado ?? (falhas.has(parametro.chave) ? comum.erroSalvar : null);
  }

  async function salvar() {
    setSalvando(true);
    setSalvo(false);
    const comFalha = new Set<string>();
    for (const parametro of pendentes) {
      const { chave } = parametro;
      try {
        await atualizar.mutateAsync({ chave, valor: valorParaGravar(parametro, rascunhos[chave]) });
        setRascunhos((atuais) => Object.fromEntries(Object.entries(atuais).filter(([item]) => item !== chave)));
      } catch {
        comFalha.add(chave);
      }
    }
    setFalhas(comFalha);
    setSalvando(false);
    if (comFalha.size > 0) avisarErro(comum.erroSalvar);
    else setSalvo(true);
  }

  function descartar() {
    setRascunhos({});
    setFalhas(new Set());
    setSalvo(false);
  }

  return {
    valorDe: (p: ParametroAutomacao) => rascunhos[p.chave] ?? p.valor,
    erroDe,
    editar,
    salvar,
    descartar,
    sujo,
    invalido: pendentes.some((p) => erroDoValor(p, rascunhos[p.chave], comum) !== null),
    salvando,
    salvo: salvo && !sujo,
  };
}

export type Rascunhos = ReturnType<typeof useRascunhos>;
