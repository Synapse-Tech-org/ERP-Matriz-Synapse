"use client";

import { Input } from "@/components/ui/input";
import { Seletor } from "@/components/ui/seletor";
import { SeletorData } from "@/components/ui/seletor-data";
import { Switch } from "@/components/ui/switch";
import { useTextos } from "@/lib/config/textos-provider";
import {
  cpfValido,
  dataCivil,
  emailValido,
  hojeCivil,
  mascararCpf,
  somenteDigitosDoCpf,
} from "@/lib/lead/dados-pessoais";
import type { CampoCustomizado, LeadFicha } from "@/lib/lead/types";
import { useSalvarCampoDoLead, useSalvarFicha } from "@/lib/lead/use-painel-lead";

import { EditorDeCampo } from "./editor-de-campo";

type Props = { lead: LeadFicha; permitido: boolean };

export function EditorCpfDoLead({ lead, permitido }: Props) {
  const textos = useTextos().painelLead.editores;
  const salvar = useSalvarFicha(lead.id);
  return (
    <EditorDeCampo
      rotulo={textos.cpf}
      permitido={permitido}
      valorInicial={mascararCpf(lead.cpf ?? "")}
      pendente={salvar.isPending}
      validar={(valor) => (!valor || cpfValido(valor) ? null : textos.cpfInvalido)}
      gravar={(valor, retorno) => salvar.mutate({ cpf: somenteDigitosDoCpf(valor) }, retorno)}
      campo={({ id, valor, onChange, invalido, desabilitado }) => (
        <Input
          id={id}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          placeholder={textos.cpfPlaceholder}
          value={valor}
          disabled={desabilitado}
          aria-invalid={invalido || undefined}
          className="tabular-nums"
          onChange={(evento) => onChange(mascararCpf(evento.target.value))}
        />
      )}
    />
  );
}

export function EditorEmailDoLead({ lead, permitido }: Props) {
  const textos = useTextos().painelLead.editores;
  const salvar = useSalvarFicha(lead.id);
  return (
    <EditorDeCampo
      rotulo={textos.email}
      permitido={permitido}
      valorInicial={lead.email ?? ""}
      pendente={salvar.isPending}
      validar={(valor) => (!valor.trim() || emailValido(valor.trim()) ? null : textos.emailInvalido)}
      gravar={(valor, retorno) => salvar.mutate({ email: valor }, retorno)}
      campo={({ id, valor, onChange, invalido, desabilitado }) => (
        <Input
          id={id}
          type="email"
          autoComplete="off"
          maxLength={200}
          value={valor}
          disabled={desabilitado}
          aria-invalid={invalido || undefined}
          onChange={(evento) => onChange(evento.target.value)}
        />
      )}
    />
  );
}

function rascunhoDoCampo(campo: CampoCustomizado, atual: unknown): string {
  if (campo.tipo === "BOOLEANO") return String(atual === true || atual === "true");
  if (campo.tipo === "DATA") return dataCivil(atual) ?? "";
  return typeof atual === "string" || typeof atual === "number" ? String(atual) : "";
}

/** Vazio limpa o campo; booleano sai como booleano, os demais como texto que o backend converte. */
function valorParaGravar(campo: CampoCustomizado, rascunho: string): string | boolean | null {
  if (campo.tipo === "BOOLEANO") return rascunho === "true";
  return rascunho || null;
}

/** Editor de um campo da instância: grava só a chave dele. */
export function EditorCampoDoLead({
  lead,
  permitido,
  campo,
  rotulo = campo.rotulo,
  nascimento = false,
}: Props & { campo: CampoCustomizado; rotulo?: string; nascimento?: boolean }) {
  const textos = useTextos().painelLead.editores;
  const salvar = useSalvarCampoDoLead(lead.id);
  const hoje = hojeCivil();

  function validar(valor: string): string | null {
    if (campo.tipo === "NUMERO" && valor.trim() && !/^-?\d{1,18}$/.test(valor.trim())) return textos.numeroInvalido;
    if (nascimento && valor > hoje) return textos.nascimentoFutura;
    return null;
  }

  return (
    <EditorDeCampo
      rotulo={rotulo}
      permitido={permitido}
      obrigatorio={campo.obrigatorio}
      valorInicial={rascunhoDoCampo(campo, lead.dadosCustomizados?.[campo.chave])}
      pendente={salvar.isPending}
      validar={validar}
      gravar={(valor, retorno) => salvar.mutate({ chave: campo.chave, valor: valorParaGravar(campo, valor) }, retorno)}
      campo={({ id, valor, onChange, invalido, desabilitado }) => {
        if (campo.tipo === "BOOLEANO") {
          return (
            <div className="flex items-center gap-2">
              <Switch
                id={id}
                checked={valor === "true"}
                disabled={desabilitado}
                aria-label={rotulo}
                onCheckedChange={(marcado) => onChange(String(marcado))}
              />
              <span className="text-sm text-muted-foreground">{valor === "true" ? textos.sim : textos.nao}</span>
            </div>
          );
        }
        if (campo.tipo === "LISTA") {
          return (
            <Seletor
              id={id}
              valor={valor}
              desabilitado={desabilitado}
              placeholder={textos.selecione}
              opcoes={campo.opcoes.map((opcao) => ({ valor: opcao, rotulo: opcao }))}
              onChange={onChange}
            />
          );
        }
        if (campo.tipo === "DATA") {
          return (
            <SeletorData
              id={id}
              valor={valor}
              placeholder={textos.selecioneData}
              ariaLabel={rotulo}
              maximo={nascimento ? hoje : undefined}
              anosEmLista={nascimento}
              onChange={onChange}
            />
          );
        }
        return (
          <Input
            id={id}
            type="text"
            inputMode={campo.tipo === "NUMERO" ? "numeric" : undefined}
            autoComplete="off"
            value={valor}
            disabled={desabilitado}
            aria-invalid={invalido || undefined}
            onChange={(evento) => onChange(evento.target.value)}
          />
        );
      }}
    />
  );
}
