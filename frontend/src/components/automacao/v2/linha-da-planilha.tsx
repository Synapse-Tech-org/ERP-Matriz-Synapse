"use client";

import type { KeyboardEvent } from "react";

import { preencher } from "@/components/gestao/apoio";
import { IconeFrontendV2 } from "@/components/shell/icone-frontend-v2";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { LIMITE_PERGUNTA, LIMITE_RESPOSTA, emBranco } from "@/lib/automacao/conteudo-faq";
import { estaIncompleta, type ColunaDaBase, type LinhaDaBase } from "@/lib/automacao/planilha-faq";
import { useTextos } from "@/lib/config/textos-provider";
import { identificadorDaCelula } from "@/lib/planilha/navegacao";

import estilos from "./planilha.module.css";

const LIMITES: Record<ColunaDaBase, number> = { pergunta: LIMITE_PERGUNTA, resposta: LIMITE_RESPOSTA };

interface Props {
  linha: LinhaDaBase;
  numero: number;
  /** Coluna aberta para edição nesta linha. */
  emEdicao: ColunaDaBase | null;
  podeEditar: boolean;
  ocupada: boolean;
  onEditar: (coluna: ColunaDaBase) => void;
  onTecla: (evento: KeyboardEvent, coluna: ColunaDaBase) => void;
  onAlterar: (mudanca: { pergunta?: string; resposta?: string; ativo?: boolean }) => void;
  onExcluir: () => void;
}

export function LinhaDaPlanilha({ linha, numero, emEdicao, podeEditar, ocupada, onEditar, onTecla, onAlterar, onExcluir }: Props) {
  const t = useTextos().automacao.v2.faq;
  const { item } = linha;
  const identificacao = { numero, pergunta: emBranco(item.pergunta) ? t.semPergunta : item.pergunta };
  const celula = (coluna: ColunaDaBase) => (
    <Celula
      id={linha.id}
      coluna={coluna}
      numero={numero}
      valor={item[coluna]}
      emEdicao={emEdicao === coluna}
      falta={estaIncompleta(linha) && emBranco(item[coluna])}
      podeEditar={podeEditar}
      ocupada={ocupada}
      onEditar={() => onEditar(coluna)}
      onTecla={(evento) => onTecla(evento, coluna)}
      onAlterar={(valor) => onAlterar({ [coluna]: valor })}
    />
  );
  return (
    <div role="row" className={estilos.linha} data-selecionada={emEdicao !== null} data-usada={item.ativo} data-slot="linha-da-base">
      <span role="rowheader" className={estilos.numero}>{numero}</span>
      {celula("pergunta")}
      {celula("resposta")}
      <div role="cell" className={estilos.usar}>
        <Switch
          aria-label={preencher(t.usarLinha, identificacao)}
          checked={item.ativo}
          disabled={!podeEditar || ocupada}
          onCheckedChange={(ativo) => onAlterar({ ativo })}
        />
      </div>
      <div role="cell" className={estilos.excluir}>
        {podeEditar && (
          <button type="button" aria-label={preencher(t.excluirLinha, identificacao)} disabled={ocupada} onClick={onExcluir}>
            <IconeFrontendV2 nome="delete-bin-line" />
          </button>
        )}
      </div>
    </div>
  );
}

function Celula({ id, coluna, numero, valor, emEdicao, falta, podeEditar, ocupada, onEditar, onTecla, onAlterar }: {
  id: string;
  coluna: ColunaDaBase;
  numero: number;
  valor: string;
  emEdicao: boolean;
  falta: boolean;
  podeEditar: boolean;
  ocupada: boolean;
  onEditar: () => void;
  onTecla: (evento: KeyboardEvent) => void;
  onAlterar: (valor: string) => void;
}) {
  const t = useTextos().automacao.v2.faq;
  const exemplo = coluna === "pergunta" ? t.perguntaExemplo : t.respostaExemplo;
  const vazia = emBranco(valor);
  return (
    <div role="cell" className={estilos.celula} data-coluna={coluna} data-editando={emEdicao} data-falta={falta}>
      {!podeEditar ? <p>{valor}</p> : emEdicao ? (
        <Textarea
          autoFocus
          rows={1}
          aria-label={`${t[coluna]}, ${t.numero.toLowerCase()} ${numero}`}
          aria-invalid={falta}
          placeholder={exemplo}
          // Texto já gravado acima do limite continua editável, sem ser cortado.
          maxLength={Math.max(LIMITES[coluna], valor.length)}
          value={valor}
          disabled={ocupada}
          onFocus={(evento) => evento.currentTarget.setSelectionRange(valor.length, valor.length)}
          onKeyDown={onTecla}
          onChange={(evento) => onAlterar(evento.target.value)}
        />
      ) : (
        <button
          type="button"
          data-celula={identificadorDaCelula({ id, coluna })}
          aria-label={preencher(t.editarCelula, { coluna: t[coluna], numero, texto: vazia ? t.celulaVazia : valor })}
          onClick={onEditar}
        >
          <span data-vazia={vazia}>{vazia ? exemplo : valor}</span>
        </button>
      )}
    </div>
  );
}
