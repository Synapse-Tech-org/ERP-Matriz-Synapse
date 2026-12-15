"use client";

import { useTextos } from "@/lib/config/textos-provider";

import estilos from "./elementos.module.css";

/** Salvar e descartar tudo o que foi digitado na aba; some quando não há nada pendente. */
export function BarraDeSalvar({ sujo, salvando, salvo, impedimento, aviso, onSalvar, onDescartar }: {
  sujo: boolean;
  salvando: boolean;
  salvo: boolean;
  /** Por que ainda não dá para salvar. */
  impedimento?: string | null;
  /** Informação que não impede salvar. */
  aviso?: string | null;
  onSalvar: () => void;
  onDescartar: () => void;
}) {
  const t = useTextos().automacao.v2.comum;
  if (!sujo && !salvo) return <div role="status" />;
  return (
    <div className={estilos.barraAncora} data-slot="automacao-barra">
      <div className={estilos.barra} data-salvo={!sujo}>
        <p role="status"><span aria-hidden />{sujo ? impedimento ?? aviso ?? t.alteracoesNaoSalvas : t.alteracoesSalvas}</p>
        {sujo && (
          <>
            <button type="button" className={estilos.descartar} disabled={salvando} onClick={onDescartar}>{t.descartar}</button>
            <button type="button" className={estilos.salvar} disabled={salvando || Boolean(impedimento)} onClick={onSalvar}>
              {salvando ? t.salvando : t.salvar}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
