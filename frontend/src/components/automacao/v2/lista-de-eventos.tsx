"use client";

import { IconeFrontendV2 } from "@/components/shell/icone-frontend-v2";
import { EVENTOS_DE_MENSAGEM, type ChaveDeEvento, type EtapaDaConversa, type ItemMensagem } from "@/lib/automacao/conteudo-mensagens";
import { useTextos } from "@/lib/config/textos-provider";

import elementos from "./elementos.module.css";
import { ICONE_DA_MENSAGEM, TOM_DA_ETAPA } from "./identidade";
import estilos from "./mensagens.module.css";

const ETAPAS: readonly EtapaDaConversa[] = ["inicio", "durante", "encerramento"];

export function ListaDeEventos({ aberta, itens, pendentes, onAbrir }: {
  aberta: ChaveDeEvento;
  itens: ItemMensagem[];
  pendentes: readonly ChaveDeEvento[];
  onAbrir: (chave: ChaveDeEvento) => void;
}) {
  const t = useTextos().automacao.v2.mensagens;
  return (
    <nav className={estilos.lista} aria-label={t.lista}>
      {ETAPAS.map((etapa) => (
        <div key={etapa} role="group" aria-label={t.etapas[etapa]}>
          <p>{t.etapas[etapa]}</p>
          {EVENTOS_DE_MENSAGEM.filter((evento) => evento.etapa === etapa).map(({ chave }) => {
            const ligada = itens.some((item) => item.chave === chave && item.ativo);
            return (
              <button key={chave} type="button" className="relative" aria-current={aberta === chave ? "true" : undefined} data-ligada={ligada} data-evento={chave} onClick={() => onAbrir(chave)}>
                <span className={`${elementos.tom} ${elementos.selo} ${estilos.iconeDaLista}`} data-tom={TOM_DA_ETAPA[etapa]}>
                  <IconeFrontendV2 nome={ICONE_DA_MENSAGEM[chave]} />
                </span>
                <span className={estilos.nomeNaLista}>
                  <strong>{t.eventos[chave].nome}</strong>
                  <small>{pendentes.includes(chave) ? <em>{t.naoSalva}</em> : t.eventos[chave].curto}</small>
                </span>
                <span className="sr-only">{ligada ? t.situacaoLigada : t.situacaoDesligada}</span>
                <span className={estilos.ponto} aria-hidden />
              </button>
            );
          })}
        </div>
      ))}
    </nav>
  );
}
