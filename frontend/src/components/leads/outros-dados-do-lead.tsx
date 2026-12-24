"use client";

import { useTextos } from "@/lib/config/textos-provider";
import { CHAVE_DATA_NASCIMENTO, formatarDataCivil } from "@/lib/lead/dados-pessoais";
import type { TextosEditoresDaFicha } from "@/lib/config/schema-ficha";
import type { CampoCustomizado, LeadFicha } from "@/lib/lead/types";
import { useCamposCustomizados } from "@/lib/lead/use-painel-lead";

import { EditorCampoDoLead } from "./editores-de-dados-do-lead";

/** A data de nascimento aparece em "Informações gerais", com idade; não se repete aqui. */
export function ehCampoDeNascimento(campo: CampoCustomizado): boolean {
  return campo.chave === CHAVE_DATA_NASCIMENTO && campo.tipo === "DATA";
}

function valorExibido(campo: CampoCustomizado, valor: unknown, textos: TextosEditoresDaFicha): string | null {
  if (valor === null || valor === undefined || valor === "") return null;
  if (campo.tipo === "BOOLEANO") return valor === true || valor === "true" ? textos.sim : textos.nao;
  if (campo.tipo === "DATA") return formatarDataCivil(valor);
  return String(valor);
}

/** Campos cadastrados para a instância, na ordem definida. Sem campos, a seção não existe. */
export function OutrosDadosDoLead({
  lead,
  permitido,
  classeDaLista,
}: {
  lead: LeadFicha;
  permitido: boolean;
  classeDaLista?: string;
}) {
  const textos = useTextos().painelLead.editores;
  const campos = useCamposCustomizados();
  const visiveis = (campos.data ?? [])
    .filter((campo) => !ehCampoDeNascimento(campo))
    .sort((a, b) => a.ordem - b.ordem);

  if (visiveis.length === 0) return null;

  return (
    <div data-slot="ficha-outros-dados">
      <p
        className="mb-3 px-0.5 text-xs font-bold tracking-wide text-muted-foreground uppercase"
        data-slot="ficha-rotulo"
      >
        {textos.outrosDados}
      </p>
      <div className={classeDaLista ?? "space-y-3"}>
        {visiveis.map((campo) => (
          <div key={campo.chave} className="flex min-w-0 items-center gap-2.5 py-1.5" data-slot="ficha-dado">
            <dl className="min-w-0 flex-1">
              <dt className="text-xs text-muted-foreground">
                {campo.rotulo}
                {campo.obrigatorio && (
                  <span aria-label={textos.campoObrigatorio} title={textos.campoObrigatorio}>
                    {" *"}
                  </span>
                )}
              </dt>
              <dd className="break-words text-sm text-foreground">
                {valorExibido(campo, lead.dadosCustomizados?.[campo.chave], textos) ?? textos.naoInformado}
              </dd>
            </dl>
            <EditorCampoDoLead lead={lead} campo={campo} permitido={permitido} />
          </div>
        ))}
      </div>
    </div>
  );
}
