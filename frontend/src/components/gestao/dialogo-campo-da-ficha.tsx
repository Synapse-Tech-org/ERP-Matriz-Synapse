"use client";

import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Seletor } from "@/components/ui/seletor";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import type { CampoDaGestao } from "@/lib/gestao/campos-da-ficha";
import { useSalvarCampoDaFicha } from "@/lib/gestao/use-campos-da-ficha";
import type { TipoCampoCustomizado } from "@/lib/lead/types";

import type { TextosGestao } from "./apoio";
import { mensagemDaRecusa } from "./recusa-de-campo";

type Textos = TextosGestao["configuracoesGerais"]["camposDaFicha"];

const CHAVE_DATA_NASCIMENTO = "data_nascimento";
const TIPOS: readonly TipoCampoCustomizado[] = ["TEXTO", "NUMERO", "DATA", "BOOLEANO", "LISTA"];

/** Criar (`campo` nulo) ou editar um campo. A chave é do servidor e não aparece. */
export function DialogoCampoDaFicha({ campo, textos, onFechar }: {
  campo: CampoDaGestao | null;
  textos: Textos;
  onFechar: () => void;
}) {
  const salvar = useSalvarCampoDaFicha();
  const id = useId();
  const [rotulo, setRotulo] = useState(campo?.rotulo ?? "");
  const [tipo, setTipo] = useState<TipoCampoCustomizado>(campo?.tipo ?? "TEXTO");
  const [opcoes, setOpcoes] = useState(campo?.opcoes.join("\n") ?? "");
  const [obrigatorio, setObrigatorio] = useState(campo?.obrigatorio ?? false);
  const [filtravel, setFiltravel] = useState(campo?.filtravel ?? false);
  const [aviso, setAviso] = useState<string | null>(null);
  const tipoFixo = campo?.chave === CHAVE_DATA_NASCIMENTO;

  function confirmar(evento: React.FormEvent) {
    evento.preventDefault();
    if (salvar.isPending) return;
    const listaDeOpcoes = tipo === "LISTA" ? opcoes.split("\n").map((opcao) => opcao.trim()).filter(Boolean) : [];
    if (!rotulo.trim()) {
      setAviso(textos.rotuloObrigatorio);
      return;
    }
    if (tipo === "LISTA" && listaDeOpcoes.length === 0) {
      setAviso(textos.opcoesObrigatorias);
      return;
    }
    setAviso(null);
    salvar.mutate(
      { chave: campo?.chave ?? null, definicao: { rotulo: rotulo.trim(), tipo, opcoes: listaDeOpcoes, obrigatorio, filtravel } },
      { onSuccess: onFechar },
    );
  }

  const erro = aviso ?? (salvar.isError ? mensagemDaRecusa(salvar.error, textos) : null);

  return (
    <Dialog open onOpenChange={(aberto) => !aberto && !salvar.isPending && onFechar()}>
      <DialogContent showCloseButton={false} className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{campo ? textos.tituloEditar : textos.tituloNovo}</DialogTitle>
        </DialogHeader>
        <form className="space-y-4" noValidate onSubmit={confirmar}>
          <div className="space-y-2">
            <label htmlFor={`${id}-rotulo`} className="text-sm font-medium">{textos.rotulo}</label>
            <Input id={`${id}-rotulo`} value={rotulo} maxLength={120} autoComplete="off" disabled={salvar.isPending}
              onChange={(evento) => setRotulo(evento.target.value)} />
          </div>
          <div className="space-y-2">
            <label htmlFor={`${id}-tipo`} className="text-sm font-medium">{textos.tipo}</label>
            <Seletor id={`${id}-tipo`} valor={tipo} placeholder={textos.tipo} desabilitado={tipoFixo || salvar.isPending}
              opcoes={TIPOS.map((valor) => ({ valor, rotulo: textos.tipos[valor] }))}
              onChange={(valor) => valor && setTipo(valor as TipoCampoCustomizado)} />
            {campo && !tipoFixo && <p className="text-xs text-muted-foreground">{textos.ajudaTipo}</p>}
          </div>
          {tipo === "LISTA" && (
            <div className="space-y-2">
              <label htmlFor={`${id}-opcoes`} className="text-sm font-medium">{textos.opcoes}</label>
              <Textarea id={`${id}-opcoes`} rows={4} value={opcoes} disabled={salvar.isPending}
                onChange={(evento) => setOpcoes(evento.target.value)} />
            </div>
          )}
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm">{textos.obrigatorio}</span>
            <Switch checked={obrigatorio} disabled={salvar.isPending} aria-label={textos.obrigatorio} onCheckedChange={setObrigatorio} />
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm">{textos.filtravel}</span>
            <Switch checked={filtravel} disabled={salvar.isPending} aria-label={textos.filtravel} onCheckedChange={setFiltravel} />
          </div>
          {erro && <p role="alert" className="text-sm text-destructive">{erro}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={salvar.isPending} onClick={onFechar}>{textos.cancelar}</Button>
            <Button type="submit" disabled={salvar.isPending}>{salvar.isPending ? textos.salvando : textos.salvar}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
