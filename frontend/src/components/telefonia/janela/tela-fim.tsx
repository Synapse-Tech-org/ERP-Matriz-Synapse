"use client";

import { IconeFrontendV2 } from "@/components/shell/icone-frontend-v2";
import { preencher, useTextosTelefonia } from "@/components/telefonia/apoio";
import { formatarDuracao } from "@/lib/telefonia/formatacao";
import { useJanelaDeLigacao, type FimDaLigacao } from "@/lib/telefonia/janela-de-ligacao";

import { BotaoIcone, estilos, useTextosDaJanela, type TextosDaJanela } from "./partes";

function tituloDoFim(fim: FimDaLigacao, t: TextosDaJanela): string {
  if (fim.resultado === "transferida") return preencher(t.fim.transferida, { nome: fim.transferidaPara?.nome ?? "" });
  if (fim.resultado === "falhou") return t.fim.falhou;
  if (fim.resultado === "perdida") return t.fim.perdida;
  return fim.resultado === "nao_atendeu" ? t.fim.naoAtendeu : t.fim.encerrada;
}

/**
 * Fim da ligação (E236 §5): resumo, anotação editável, "Ligar de novo" e "Concluir". Não pergunta o
 * resultado nem oferece "não salvar". Na demonstração nada é gravado: a frase diz isso e Concluir
 * mostra um aviso em vez de fingir que salvou.
 */
export function TelaFim({ fim, demonstracao }: { fim: FimDaLigacao; demonstracao: boolean }) {
  const t = useTextosDaJanela();
  const formatos = useTextosTelefonia().formatos;
  const nota = useJanelaDeLigacao((estado) => estado.nota);
  const anotar = useJanelaDeLigacao((estado) => estado.anotar);
  const ligarDeNovo = useJanelaDeLigacao((estado) => estado.ligarDeNovo);
  const concluir = useJanelaDeLigacao((estado) => estado.concluir);
  const fechar = useJanelaDeLigacao((estado) => estado.fechar);
  const resumo = fim.duracaoSegundos > 0
    ? preencher(t.fim.duracao, { nome: fim.alvo.nome, duracao: formatarDuracao(fim.duracaoSegundos, formatos) })
    : preencher(t.fim.semConversa, { nome: fim.alvo.nome });
  return (
    <>
      <div className={estilos.cabecalho}>
        <span className={estilos.espaco} />
        <BotaoIcone icone="close-line" rotulo={t.fechar} onClick={fechar} />
      </div>
      <div className={estilos.resumo}>
        <span className={estilos.iconeFim} data-resultado={fim.resultado} aria-hidden>
          <IconeFrontendV2 nome={fim.resultado === "encerrada" ? "check-line" : "phone-line"} />
        </span>
        <strong>{tituloDoFim(fim, t)}</strong>
        <p>{resumo}</p>
        {fim.motivoDaFalha && <p role="alert">{t.fim.motivos[fim.motivoDaFalha]}</p>}
      </div>
      <div className={estilos.corpoFim}>
        <label>
          <span className={estilos.rotulo}>{t.fim.anotacao}</span>
          <textarea
            className={estilos.nota}
            value={nota}
            placeholder={t.fim.notaPlaceholder}
            onChange={(evento) => anotar(evento.target.value)}
          />
        </label>
        <p className={estilos.salvo} data-demonstracao={demonstracao}>
          <IconeFrontendV2 nome={demonstracao ? "information-line" : "checkbox-circle-fill"} />
          <span>{demonstracao ? t.fim.demonstracao : t.fim.salvo}</span>
        </p>
      </div>
      <div className={estilos.acoesFim}>
        {fim.avisoDeDemonstracao ? (
          <>
            <p className={estilos.avisoConcluir} role="status">
              <IconeFrontendV2 nome="error-warning-line" />
              {t.fim.avisoConcluir}
            </p>
            <button type="button" className={estilos.botaoSecundario} onClick={fechar}>{t.fim.fechar}</button>
          </>
        ) : (
          <>
            <button type="button" className={estilos.botaoSecundario} onClick={ligarDeNovo}>
              <IconeFrontendV2 nome="phone-line" />
              {t.fim.ligarDeNovo}
            </button>
            <button type="button" className={estilos.botaoPrincipal} onClick={concluir}>
              <IconeFrontendV2 nome="check-line" />
              <span>{t.fim.concluir}</span>
            </button>
          </>
        )}
      </div>
    </>
  );
}
