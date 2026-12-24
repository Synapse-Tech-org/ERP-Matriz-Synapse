"use client";

import { preencher } from "@/components/gestao/apoio";
import { useTextos } from "@/lib/config/textos-provider";
import type { useEdicaoDeProdutos } from "@/lib/produtos/use-edicao-de-produtos";

import estilos from "./produtos.module.css";

/**
 * Conflitos (409) e recusas de gravação ficam acima da tabela: as linhas têm altura fixa por causa da
 * virtualização, e o aviso precisa de espaço para explicar e oferecer as duas saídas.
 */
export function AvisosDaTabela({ edicao, concluida }: { edicao: ReturnType<typeof useEdicaoDeProdutos>; concluida: string | null }) {
  const t = useTextos().automacao.v2.produtos;
  const pendentes = Object.entries(edicao.edicoes).filter(([, linha]) => linha.estado === "conflito" || (linha.estado === "erro" && linha.mensagem));

  return (
    <div className={estilos.avisos}>
      {concluida && <p role="status" className={estilos.mensagemDeSucesso}>{concluida}</p>}
      {pendentes.map(([id, linha]) => {
        const nome = linha.rascunho.nome || linha.base?.nome || t.semNome;
        if (linha.estado === "conflito") {
          return (
            <div key={id} className={estilos.aviso} role="alert">
              <p>{preencher(t.conflito, { nome })}<span>{t.conflitoAjuda}</span></p>
              <button type="button" className={estilos.botao} onClick={() => edicao.recarregar(id)}>{t.recarregar}</button>
              <button type="button" className={estilos.botaoPrincipal} onClick={() => edicao.manterOMeu(id)}>{t.manterOMeu}</button>
            </div>
          );
        }
        return (
          <div key={id} className={estilos.aviso} data-tom="erro" role="alert">
            <p>{nome}<span>{linha.mensagem}</span></p>
          </div>
        );
      })}
    </div>
  );
}
