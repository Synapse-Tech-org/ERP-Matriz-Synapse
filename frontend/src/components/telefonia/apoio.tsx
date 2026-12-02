"use client";

import type { ReactNode } from "react";
import type { UseQueryResult } from "@tanstack/react-query";

import { ErroDeCarregamento } from "@/components/ui/erro-de-carregamento";
import { Skeleton } from "@/components/ui/skeleton";
import { IconeFrontendV2, type NomeIconeFrontendV2 } from "@/components/shell/icone-frontend-v2";
import { interpolarCatalogo } from "@/lib/atendimento/variaveis-do-template";
import { useTextos } from "@/lib/config/textos-provider";
import type { TextosTelefonia } from "@/lib/config/schema-telefonia";
import { useAberturaDeLigacao } from "@/lib/telefonia/use-telefonia";
import type { AlvoDaLigacao, Canal, StatusDaChamada } from "@/lib/telefonia/tipos";
import { cn } from "@/lib/utils";

import estilos from "./telefonia.module.css";

export { estilos };

export function useTextosTelefonia(): TextosTelefonia {
  return useTextos().telefonia;
}

/** Atalho para os modelos "{chave}" do catálogo. */
export function preencher(modelo: string, valores: Record<string, string | number>): string {
  return interpolarCatalogo(modelo, Object.fromEntries(Object.entries(valores).map(([k, v]) => [k, String(v)])));
}

export const ICONE_DO_CANAL: Record<Canal, NomeIconeFrontendV2> = {
  fixo: "phone-line",
  whatsapp: "whatsapp-line",
  interno: "git-merge-line",
};

export function ChipCanal({ canal, tamanho }: { canal: Canal; tamanho?: "pequeno" | "grande" }) {
  return (
    <span className={estilos.chip} data-canal={canal} data-tamanho={tamanho}>
      <IconeFrontendV2 nome={ICONE_DO_CANAL[canal]} />
    </span>
  );
}

type TomDaPilula = "atendida" | "perdida" | "caixa" | "neutra" | "interna";

const APARENCIA_DO_STATUS: Record<StatusDaChamada, { tom: TomDaPilula; icone: NomeIconeFrontendV2 }> = {
  atendida: { tom: "atendida", icone: "check-line" },
  perdida: { tom: "perdida", icone: "arrow-left-down-line" },
  caixa_postal: { tom: "caixa", icone: "voiceprint-line" },
  desistiu: { tom: "perdida", icone: "close-line" },
  sem_resposta: { tom: "neutra", icone: "subtract-line" },
  recusada: { tom: "perdida", icone: "close-line" },
  interna: { tom: "interna", icone: "git-merge-line" },
  interna_nao_atendida: { tom: "neutra", icone: "subtract-line" },
};

export function PilulaStatus({ status }: { status: StatusDaChamada }) {
  const textos = useTextosTelefonia();
  const { tom, icone } = APARENCIA_DO_STATUS[status];
  return (
    <span className={estilos.pilula} data-tom={tom}>
      <IconeFrontendV2 nome={icone} />
      {textos.status[status]}
    </span>
  );
}

export function SeloLead() {
  return <span className={estilos.seloLead}>{useTextosTelefonia().chamadas.lead}</span>;
}

/**
 * "Ligar" sempre passa pela interface de abertura da janela de ligação. Sem a janela montada
 * (chega no PR 2) o botão fica desabilitado com a explicação no `title` — nunca um clique mudo.
 */
export function BotaoLigar({
  alvo,
  rotulo,
  children,
  className,
}: {
  alvo: AlvoDaLigacao;
  rotulo: string;
  children: ReactNode;
  className?: string;
}) {
  const abrir = useAberturaDeLigacao();
  const textos = useTextosTelefonia();
  return (
    <button
      type="button"
      className={className ?? estilos.botaoLigar}
      data-canal={alvo.canal}
      aria-label={rotulo}
      title={abrir ? rotulo : textos.retornos.ligarIndisponivel}
      disabled={!abrir}
      onClick={() => abrir?.(alvo)}
    >
      {children}
    </button>
  );
}

type ConsultaDoBloco<T> = Pick<UseQueryResult<T>, "data" | "isPending" | "isError" | "refetch">;

/** Cada bloco carrega, falha e se recupera sozinho: um erro não derruba a página inteira. */
export function BlocoComEstado<T>({
  consulta,
  linhas = 3,
  className,
  children,
}: {
  consulta: ConsultaDoBloco<T>;
  linhas?: number;
  className?: string;
  children: (dados: T) => ReactNode;
}) {
  const textos = useTextosTelefonia();
  if (consulta.isError) {
    return (
      <div className={cn(estilos.cartao, estilos.blocoCarregando, className)}>
        <ErroDeCarregamento mensagem={textos.erro} onTentarNovamente={() => consulta.refetch()} />
      </div>
    );
  }
  if (consulta.isPending || consulta.data === undefined) {
    return (
      <div className={cn(estilos.cartao, estilos.blocoCarregando, className)} role="status" aria-busy="true">
        {Array.from({ length: linhas }, (_, i) => <Skeleton key={i} className="h-5 w-full" />)}
      </div>
    );
  }
  return <>{children(consulta.data)}</>;
}

export function EstadoVazio({ titulo, ajuda }: { titulo: string; ajuda?: string }) {
  return (
    <div className={estilos.vazio}>
      <strong>{titulo}</strong>
      {ajuda}
    </div>
  );
}

/**
 * Quem ouve e baixa gravações. Sem permissão própria no backend ainda (lacuna do E236): por ora,
 * só os papéis de gestão. Quem não pode não vê o controle.
 */
const PAPEIS_QUE_OUVEM: ReadonlySet<string> = new Set(["GESTOR", "SUBGESTOR", "ADMINISTRADOR"]);

export function podeOuvirGravacoes(papel: string | null): boolean {
  return papel !== null && PAPEIS_QUE_OUVEM.has(papel);
}
