"use client";

import { UsersRound } from "lucide-react";

import { preencher } from "@/components/gestao/apoio";
import { AvatarIniciais } from "@/components/ui/avatar-iniciais";
import { ErroDeCarregamento } from "@/components/ui/erro-de-carregamento";
import { Switch } from "@/components/ui/switch";
import { useTextos } from "@/lib/config/textos-provider";
import { recebeAtendimento } from "@/lib/equipe/papel";
import type { StatusPresenca } from "@/lib/equipe/types";
import { useAtualizarDisponibilidadeParaIa, useEquipe } from "@/lib/equipe/use-equipe";
import { useCapacidades } from "@/lib/gestao/use-capacidades";
import { cn } from "@/lib/utils";

import { SeloDeAssunto } from "./v2/selo-de-assunto";

const COR_PRESENCA: Record<StatusPresenca, string> = { ONLINE: "bg-cor-sucesso", AUSENTE: "bg-cor-atencao", OFFLINE: "bg-muted-foreground" };

export function AtendentesDisponiveis({ visualV2 = false }: { visualV2?: boolean }) {
  const textos = useTextos();
  const equipe = useEquipe();
  const atualizar = useAtualizarDisponibilidadeParaIa();
  // O switch também informa o estado; sem a capacidade ele fica visível e inoperante.
  const podeAlterar = useCapacidades().pode("equipe.disponibilidade_ia");
  const t = textos.automacao.disponibilidade;
  // O V1 não depende do catálogo da tela nova.
  const v2 = visualV2 ? textos.automacao.v2.distribuicao : null;
  const atendentes = (equipe.data ?? []).filter((usuario) => usuario.ativo && recebeAtendimento(usuario.papel));
  const disponiveis = atendentes.filter((usuario) => usuario.disponivelParaIa).length;
  const contagem = preencher(t.contagem, { disponiveis, total: atendentes.length });

  return (
    <section className="rounded-xl border bg-card p-6" data-slot="automacao-cartao">
      <div data-slot={v2 ? "automacao-atendentes-topo" : undefined} className={v2 ? "flex items-center gap-3" : "contents"}>
        {v2 && <SeloDeAssunto assunto="atendentes" />}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2.5">
            {!v2 && <UsersRound className="size-[calc(var(--tamanho-icone-interface)*1.25)] text-primary" />}
            <h2 className="text-base font-bold">{v2 ? v2.atendentesTitulo : t.titulo}</h2>
            <span data-slot="automacao-contagem" className="rounded-full bg-cor-sucesso/10 px-2.5 py-1 text-xs font-bold text-cor-sucesso">{contagem}</span>
          </div>
          <p className={cn("text-muted-foreground", v2 ? "mt-0.5 text-[13px]" : "mt-1.5 text-sm")}>{v2 ? v2.atendentesDescricao : t.descricao}</p>
        </div>
      </div>
      {!v2 && <p className="mt-5 text-xs font-bold tracking-wider text-muted-foreground">{t.rotuloAtual}</p>}
      {equipe.isLoading ? null : equipe.isError ? (
        <div className="mt-3"><ErroDeCarregamento mensagem={t.erro} onTentarNovamente={() => equipe.refetch()} /></div>
      ) : atendentes.length === 0 ? (
        <p className="mt-3 rounded-lg border border-dashed p-5 text-center text-sm text-muted-foreground">{t.vazio}</p>
      ) : (
        <div className="mt-3 grid gap-2 sm:grid-cols-2" data-slot="automacao-atendentes">
          {atendentes.map((usuario) => {
            const ativo = usuario.disponivelParaIa === true;
            const chavePresenca = usuario.statusPresenca.toLowerCase() as Lowercase<StatusPresenca>;
            return (
              <div key={usuario.id} data-disponivel={ativo} className={cn("flex items-center gap-3 rounded-lg border p-3 transition-colors", ativo ? "border-primary/25 bg-accent/50" : "bg-card")}>
                <div className="relative shrink-0">
                  <AvatarIniciais id={usuario.id} nome={usuario.nome} fotoUrl={usuario.fotoUrl} className={cn("flex size-10 shrink-0 items-center justify-center text-xs font-bold", visualV2 ? "rounded-full bg-accent! text-accent-foreground" : "rounded-lg text-primary-foreground")} />
                  <span title={textos.equipe.presenca[chavePresenca]} className={cn("absolute -bottom-0.5 -right-0.5 size-3 rounded-full border-2 border-card", COR_PRESENCA[usuario.statusPresenca])} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold">{usuario.nome}</p>
                  <p className="truncate text-xs text-muted-foreground">{usuario.cargo || textos.equipe.papeis.atendente}</p>
                </div>
                <Switch checked={ativo} disabled={atualizar.isPending || !podeAlterar} aria-label={`${textos.equipe.disponibilidadeIa.rotulo}: ${usuario.nome}`} onCheckedChange={(disponivelParaIa) => atualizar.mutate({ id: usuario.id, disponivelParaIa })} />
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
