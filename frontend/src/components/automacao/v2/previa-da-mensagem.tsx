"use client";

import { emBranco } from "@/lib/automacao/conteudo-faq";
import { preverMensagem, temTextoPadrao, type EventoDeMensagem } from "@/lib/automacao/conteudo-mensagens";
import { useTextos } from "@/lib/config/textos-provider";

import estilos from "./mensagens.module.css";

/** Mostra o que sai de verdade: o texto escrito ou, se a mensagem está desligada, o padrão da automação. */
export function PreviaDaMensagem({ evento, texto, usaTextoProprio }: { evento: EventoDeMensagem; texto: string; usaTextoProprio: boolean }) {
  const v2 = useTextos().automacao.v2;
  const t = v2.mensagens;
  const padrao = temTextoPadrao(evento.chave) ? t.textosPadrao[evento.chave] : "";
  const enviado = (padrao && !usaTextoProprio) || emBranco(texto) ? padrao : texto;
  return (
    <aside className={estilos.previa} aria-label={t.comoRecebe}>
      <h2>{t.comoRecebe}</h2>
      <p>{t.comoRecebeAjuda}</p>
      <div className={estilos.conversa}>
        <p data-slot="previa-mensagem" data-vazia={!enviado}>{enviado ? preverMensagem(enviado, t.amostras) : t.previaVazia}</p>
        {evento.chave === "ATENDENTE_ESCOLHIDO_INDISPONIVEL" && enviado && (
          <div className={estilos.botoes}>
            <span>{v2.distribuicao.botaoDisponivel}</span>
            <span>{v2.distribuicao.botaoEsse}</span>
          </div>
        )}
      </div>
    </aside>
  );
}
