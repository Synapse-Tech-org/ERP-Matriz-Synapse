import { useState } from "react";

import type { ParametroAutomacao } from "@/lib/automacao/types";
import { useAtualizarParametroAutomacao } from "@/lib/automacao/use-automacao";
import { useTextos } from "@/lib/config/textos-provider";

import { useAutomacaoV2 } from "./contexto";

/** A primeira é a que a automação lê; a segunda é a anterior, ainda lida por instalações antigas. */
export const CHAVES_DA_TRIAGEM = ["transferencia.por_lista", "ia.distribuicao.por_botoes"] as const;

/**
 * As duas chaves da triagem andam juntas. Se a segunda gravação falhar, a primeira volta ao valor de
 * antes; a tela sempre mostra o que o servidor devolver depois disso.
 */
export function useFormaDeTriagem(parametros: readonly ParametroAutomacao[]) {
  const erroSalvar = useTextos().automacao.v2.comum.erroSalvar;
  const atualizar = useAtualizarParametroAutomacao();
  const { avisarErro } = useAutomacaoV2();
  const [gravando, setGravando] = useState(false);
  const [falhou, setFalhou] = useState(false);
  const existentes = CHAVES_DA_TRIAGEM.flatMap((chave) => parametros.filter((p) => p.chave === chave));

  async function escolher(valor: string) {
    const gravados: ParametroAutomacao[] = [];
    setGravando(true);
    setFalhou(false);
    try {
      for (const parametro of existentes) {
        await atualizar.mutateAsync({ chave: parametro.chave, valor });
        gravados.push(parametro);
      }
    } catch {
      for (const { chave, valor: anterior } of gravados) {
        // Sem volta possível, vale o que o servidor tem: a consulta já foi refeita e a tela mostra isso.
        await atualizar.mutateAsync({ chave, valor: anterior }).catch(() => undefined);
      }
      setFalhou(true);
      avisarErro(erroSalvar);
    } finally {
      setGravando(false);
    }
  }

  return {
    chaves: existentes.map((p) => p.chave),
    existe: existentes.length > 0,
    porLista: existentes[0]?.valor === "true",
    escolher,
    gravando,
    falhou,
  };
}
