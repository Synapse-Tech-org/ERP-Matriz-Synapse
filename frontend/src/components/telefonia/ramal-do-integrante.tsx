"use client";

import type { UseQueryResult } from "@tanstack/react-query";

import { Seletor } from "@/components/ui/seletor";
import { ErroDeApi } from "@/lib/api/errors";
import type { TextosTelefonia } from "@/lib/config/schema-telefonia";
import {
  ramalIndisponivel,
  useDesvincularRamal,
  useVincularRamal,
  type RamalDaCentral,
} from "@/lib/telefonia/ramais-da-central";

import { preencher, useTextosTelefonia } from "./apoio";

type TextosDoRamal = TextosTelefonia["ramalNaEquipe"];

export function mensagemDeErroDoRamal(textos: TextosDoRamal, erro: unknown): string | null {
  if (!erro) return null;
  if (!(erro instanceof ErroDeApi)) return textos.erroSalvar;
  const motivo = erro.problema?.motivo;
  if (motivo === "RAMAL_JA_VINCULADO") return textos.jaVinculado;
  if (motivo === "TELEFONIA_NAO_CONFIGURADA") return textos.naoConfigurada;
  if (motivo === "CENTRAL_INDISPONIVEL") return textos.centralIndisponivel;
  return textos.erroSalvar;
}

function rotuloDoRamal(textos: TextosDoRamal, ramal: RamalDaCentral, usuarioId: string, pessoas: Map<string, string>): string {
  if (ramalIndisponivel(ramal)) return preencher(textos.indisponivel, { ramal: ramal.ramal });
  if (ramal.vinculadoA && ramal.vinculadoA !== usuarioId) {
    return preencher(textos.emUso, { ramal: ramal.ramal, pessoa: pessoas.get(ramal.vinculadoA) ?? "" });
  }
  return preencher(textos.opcao, { ramal: ramal.ramal, nome: ramal.nome });
}

/** Título da coluna Ramal na tabela de Equipe. */
export function CabecalhoDaColunaRamal() {
  const textos = useTextosTelefonia().ramalNaEquipe;
  return <th scope="col" className="hidden px-3 py-3.5 text-left lg:table-cell">{textos.coluna}</th>;
}

/** Célula da coluna Ramal: espera a lista da central, mostra a falha ou o seletor. */
export function CelulaDoRamal({
  consulta,
  ...props
}: { consulta: UseQueryResult<RamalDaCentral[]> } & Omit<Parameters<typeof RamalDoIntegrante>[0], "ramais">) {
  const textos = useTextosTelefonia().ramalNaEquipe;
  if (consulta.isError) return <span role="alert" className="text-xs text-destructive">{textos.erroLista}</span>;
  if (!consulta.data) return <span className="text-xs text-muted-foreground">{textos.carregando}</span>;
  return <RamalDoIntegrante ramais={consulta.data} {...props} />;
}

/**
 * Ramal da FS PBX de um integrante (E239), na tabela de Equipe. Ramal desabilitado ou suspenso na
 * central e ramal de outra pessoa aparecem marcados e não podem ser escolhidos; o backend confere de
 * novo na central ao salvar.
 */
export function RamalDoIntegrante({
  usuarioId,
  nome,
  ramais,
  pessoas,
  podeAtribuir,
}: {
  usuarioId: string;
  nome: string;
  ramais: RamalDaCentral[];
  /** Nome de cada usuário, para dizer com quem está um ramal ocupado. */
  pessoas: Map<string, string>;
  podeAtribuir: boolean;
}) {
  const textos = useTextosTelefonia().ramalNaEquipe;
  const vincular = useVincularRamal();
  const desvincular = useDesvincularRamal();
  const atual = ramais.find((ramal) => ramal.vinculadoA === usuarioId);

  if (!podeAtribuir) {
    return <span className="text-xs text-muted-foreground">{atual?.ramal ?? textos.semRamal}</span>;
  }
  const ocupado = vincular.isPending || desvincular.isPending;
  const erro = mensagemDeErroDoRamal(textos, vincular.error ?? desvincular.error);
  return (
    <div>
      <Seletor
        valor={atual?.extensionUuid ?? ""}
        placeholder={textos.semRamal}
        ariaLabel={preencher(textos.ramalDe, { nome })}
        desabilitado={ocupado}
        className="h-8 min-w-36"
        opcoes={ramais.map((ramal) => ({
          valor: ramal.extensionUuid,
          rotulo: rotuloDoRamal(textos, ramal, usuarioId, pessoas),
          desabilitada: ramal.extensionUuid !== atual?.extensionUuid
            && (ramalIndisponivel(ramal) || (ramal.vinculadoA !== null && ramal.vinculadoA !== usuarioId)),
        }))}
        onChange={(valor) => {
          if (valor && valor !== atual?.extensionUuid) vincular.mutate({ usuarioId, extensionUuid: valor });
        }}
      />
      {atual && (
        <button
          type="button"
          className="mt-1 text-[11px] font-medium text-muted-foreground underline-offset-2 hover:text-foreground hover:underline disabled:opacity-50"
          aria-label={preencher(textos.removerDe, { nome })}
          disabled={ocupado}
          onClick={() => desvincular.mutate(usuarioId)}
        >
          {textos.remover}
        </button>
      )}
      {erro && (
        <p role="alert" className="mt-1 text-[11px] text-destructive">
          {erro}
        </p>
      )}
    </div>
  );
}
