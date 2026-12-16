"use client";

import { useCallback, useEffect, useId, useState } from "react";
import { CircleCheck, Clock, Info, LoaderCircle, UsersRound, Wifi, WifiOff, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ErroDeCarregamento } from "@/components/ui/erro-de-carregamento";
import { PillDeStatus } from "@/components/ui/pill-de-status";
import { useFuncionalidadesHabilitadas } from "@/lib/config/use-funcionalidades";
import {
  FLAG_STATUS_EM_MASSA,
  useAlterarPresencaDeTodos,
  useResumoDaPresencaDeTodos,
  type ResultadoDaPresencaDeTodos,
} from "@/lib/equipe/status-em-massa";
import type { StatusPresenca } from "@/lib/equipe/types";
import type { Papel } from "@/lib/gestao/types";

import { preencher, type TextosGestao } from "./apoio";
import visual from "./gestao-v2.module.css";

type Textos = TextosGestao["statusEmMassa"];

const OPCOES = [
  { status: "ONLINE", Icone: Wifi },
  { status: "AUSENTE", Icone: Clock },
  { status: "OFFLINE", Icone: WifiOff },
] as const;

const DURACAO_DO_AVISO_MS = 8000;

interface Aplicado {
  status: StatusPresenca;
  resultado: ResultadoDaPresencaDeTodos;
}

/** E254: botão, diálogo e aviso para colocar a equipe toda num status. Só o ADMINISTRADOR, com a chave ligada. */
export function StatusEmMassa({ textos, papel }: { textos: TextosGestao; papel: Papel }) {
  const funcionalidades = useFuncionalidadesHabilitadas(papel === "ADMINISTRADOR");
  const [aberto, setAberto] = useState(false);
  const [aplicado, setAplicado] = useState<Aplicado | null>(null);
  const fecharAviso = useCallback(() => setAplicado(null), []);
  if (papel !== "ADMINISTRADOR" || funcionalidades.data?.includes(FLAG_STATUS_EM_MASSA) !== true) return null;
  const t = textos.statusEmMassa;

  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      <Button type="button" variant="outline" onClick={() => { setAplicado(null); setAberto(true); }}>
        <UsersRound aria-hidden className="size-4" />
        {t.botao}
        <PillDeStatus tom="atencao">{t.selo}</PillDeStatus>
      </Button>
      {aberto && (
        <DialogoStatusEmMassa
          textos={t}
          onFechar={() => setAberto(false)}
          onAplicado={(novo) => { setAplicado(novo); setAberto(false); }}
        />
      )}
      <div role="status" aria-live="polite">
        {aplicado && <AvisoDoResultado textos={t} aplicado={aplicado} onFechar={fecharAviso} />}
      </div>
    </div>
  );
}

function DialogoStatusEmMassa({ textos: t, onFechar, onAplicado }: {
  textos: Textos;
  onFechar: () => void;
  onAplicado: (aplicado: Aplicado) => void;
}) {
  const nome = useId();
  const resumo = useResumoDaPresencaDeTodos();
  const alterar = useAlterarPresencaDeTodos();
  const [status, setStatus] = useState<StatusPresenca | null>(null);
  const dados = resumo.data;
  const enviando = alterar.isPending;

  function aplicar() {
    if (!status || !dados || enviando) return;
    alterar.mutate(status, { onSuccess: (resultado) => onAplicado({ status, resultado }) });
  }

  return (
    <Dialog open onOpenChange={(v) => !v && !enviando && onFechar()}>
      <DialogContent className={visual.formularioUsuario} showCloseButton={false} overlayClassName={visual.fundoFormulario}>
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2">
            {t.titulo}
            <PillDeStatus tom="atencao">{t.selo}</PillDeStatus>
          </DialogTitle>
          <DialogDescription>
            {!dados ? t.carregando : dados.total === 1 ? t.descricaoUm : preencher(t.descricao, { total: dados.total })}
          </DialogDescription>
          <DialogClose disabled={enviando} aria-label={t.fechar} className={visual.fechar}>
            <X aria-hidden className="size-[18px]" />
          </DialogClose>
        </DialogHeader>
        <form onSubmit={(e) => { e.preventDefault(); aplicar(); }}>
          <div className={visual.camposUsuario}>
            {resumo.isError && <ErroDeCarregamento mensagem={t.erroResumo} onTentarNovamente={() => void resumo.refetch()} />}
            <fieldset className={visual.opcoesFuncao} disabled={!dados || enviando}>
              <legend>{t.legenda}</legend>
              <div data-horizontal>
                {OPCOES.map(({ status: opcao, Icone }) => (
                  <label key={opcao} data-status={opcao}>
                    <input className="sr-only" type="radio" name={nome} value={opcao} checked={status === opcao}
                      onChange={() => setStatus(opcao)}
                      aria-labelledby={`${nome}-${opcao}`} aria-describedby={`${nome}-${opcao}-efeito`} />
                    <span aria-hidden className={visual.iconeOpcao}>
                      <Icone className="size-[18px]" />
                      {status === opcao && <CircleCheck className="size-[17px] text-primary" />}
                    </span>
                    <strong id={`${nome}-${opcao}`}>{t.opcoes[opcao].rotulo}</strong>
                    <small id={`${nome}-${opcao}-efeito`}>{t.opcoes[opcao].efeito}</small>
                  </label>
                ))}
              </div>
            </fieldset>
            {dados && (
              <p className="text-xs text-muted-foreground">
                {preencher(t.situacaoAtual, { online: dados.online, ausente: dados.ausente, offline: dados.offline })}
              </p>
            )}
            {dados?.presencaAutomatica && (
              <p className={visual.avisoIa}>
                <Info aria-hidden className="size-[17px] shrink-0" />
                {t.avisoAutomatica}
              </p>
            )}
            {alterar.isError && <p role="alert" className="text-sm text-destructive">{t.erro}</p>}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onFechar} disabled={enviando}>{t.cancelar}</Button>
            <Button type="submit" disabled={!status || !dados || enviando} aria-busy={enviando}>
              {enviando && <LoaderCircle aria-hidden className="size-4 motion-safe:animate-spin" />}
              {enviando ? t.aplicando : t.aplicar}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function AvisoDoResultado({ textos: t, aplicado, onFechar }: { textos: Textos; aplicado: Aplicado; onFechar: () => void }) {
  useEffect(() => {
    const timer = window.setTimeout(onFechar, DURACAO_DO_AVISO_MS);
    return () => window.clearTimeout(timer);
  }, [aplicado, onFechar]);
  const { alterados, jaEstavam, ajustesLimpos } = aplicado.resultado;
  const total = alterados + jaEstavam;
  const rotulo = t.opcoes[aplicado.status].rotulo;

  return (
    <div className="fixed right-4 bottom-4 z-50 flex w-[min(24rem,calc(100vw-2rem))] items-start gap-3 rounded-2xl border border-border bg-card p-4 text-left text-card-foreground shadow-lg">
      <CircleCheck aria-hidden className="mt-0.5 size-5 shrink-0 text-cor-sucesso" />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">
          {preencher(total === 1 ? t.resultadoUm : t.resultado, { total, status: rotulo })}
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          {preencher(t.detalhe, { alterados, jaEstavam, ajustes: ajustesLimpos })}
        </p>
      </div>
      <Button type="button" size="icon" variant="ghost" className="size-7" aria-label={t.fecharAviso} onClick={onFechar}>
        <X aria-hidden className="size-4" />
      </Button>
    </div>
  );
}
