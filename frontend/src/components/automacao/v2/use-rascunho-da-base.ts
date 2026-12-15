import { useMemo, useRef, useState } from "react";

import { escreverFaq, lerFaq, type ItemFaq } from "@/lib/automacao/conteudo-faq";
import {
  comLinhaAlterada, comLinhaNova, estaIncompleta, itensParaGravar, linhasDaBase, semLinha, type LinhaDaBase,
} from "@/lib/automacao/planilha-faq";
import type { ParametroAutomacao } from "@/lib/automacao/types";
import { useAtualizarParametroAutomacao } from "@/lib/automacao/use-automacao";
import { useTextos } from "@/lib/config/textos-provider";

import { useAlteracaoPendente, useAutomacaoV2 } from "./contexto";

type MudancaDaLinha = Parameters<typeof comLinhaAlterada>[2];

/** A planilha inteira é um rascunho: nada vai para o CRM antes de salvar, e salvar grava o array todo. */
export function useRascunhoDaBase(parametro: ParametroAutomacao, itens: ItemFaq[]) {
  const erroSalvar = useTextos().automacao.v2.comum.erroSalvar;
  const atualizar = useAtualizarParametroAutomacao();
  const { avisarErro } = useAutomacaoV2();
  const proximoId = useRef(0);
  const [rascunho, setRascunho] = useState<{ origem: string; linhas: LinhaDaBase[] } | null>(null);
  const [salvo, setSalvo] = useState(false);
  const gravadas = useMemo(() => linhasDaBase(itens), [itens]);
  const linhas = rascunho?.linhas ?? gravadas;
  const sujo = rascunho !== null && escreverFaq(itensParaGravar(rascunho.linhas)) !== escreverFaq(itens);
  useAlteracaoPendente(sujo);

  function mudar(transformar: (atuais: readonly LinhaDaBase[]) => LinhaDaBase[]) {
    setSalvo(false);
    setRascunho((atual) => ({ origem: atual?.origem ?? parametro.valor, linhas: transformar(atual?.linhas ?? gravadas) }));
  }

  function adicionar(): string {
    const id = `nova-${proximoId.current++}`;
    mudar((atuais) => comLinhaNova(atuais, id));
    return id;
  }

  async function salvar() {
    const valor = escreverFaq(itensParaGravar(linhas));
    if (!lerFaq(valor).valido) return;
    try {
      await atualizar.mutateAsync({ chave: parametro.chave, valor });
      setRascunho(null);
      setSalvo(true);
    } catch {
      avisarErro(erroSalvar);
    }
  }

  return {
    linhas,
    sujo,
    salvo: salvo && !sujo,
    salvando: atualizar.isPending,
    temIncompleta: linhas.some(estaIncompleta),
    /** O valor gravado mudou depois que este rascunho começou (outra pessoa salvou). */
    desatualizado: sujo && rascunho !== null && rascunho.origem !== parametro.valor,
    adicionar,
    alterar: (id: string, mudanca: MudancaDaLinha) => mudar((atuais) => comLinhaAlterada(atuais, id, mudanca)),
    excluir: (id: string) => mudar((atuais) => semLinha(atuais, id)),
    descartar: () => setRascunho(null),
    salvar,
  };
}
