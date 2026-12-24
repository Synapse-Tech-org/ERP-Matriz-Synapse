"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, IdCard, Pencil, Plus, RotateCcw, Trash2 } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ErroDeCarregamento } from "@/components/ui/erro-de-carregamento";
import type { CampoDaGestao } from "@/lib/gestao/campos-da-ficha";
import { useAlterarSituacaoDoCampo, useCamposParaGestao, useReordenarCampos } from "@/lib/gestao/use-campos-da-ficha";

import type { TextosGestao } from "./apoio";
import { SecaoConfiguracoes } from "./campos-configuracoes-gerais";
import { DialogoCampoDaFicha } from "./dialogo-campo-da-ficha";
import { mensagemDaRecusa } from "./recusa-de-campo";

type Textos = TextosGestao["configuracoesGerais"]["camposDaFicha"];

/** Gestão › Configurações gerais › Campos da ficha: os campos que a instância registra por cliente. */
export function SecaoCamposDaFicha({ textos, editavel }: { textos: Textos; editavel: boolean }) {
  const consulta = useCamposParaGestao();
  const reordenar = useReordenarCampos();
  const situacao = useAlterarSituacaoDoCampo();
  // `undefined` = fechado; `null` = campo novo.
  const [emEdicao, setEmEdicao] = useState<CampoDaGestao | null | undefined>(undefined);
  const [aDesativar, setADesativar] = useState<CampoDaGestao | null>(null);

  const campos = consulta.data ?? [];
  const ativos = campos.filter((campo) => campo.ativo);
  const desativados = campos.filter((campo) => !campo.ativo);
  const ocupado = reordenar.isPending || situacao.isPending;
  const falha = reordenar.error ?? situacao.error;
  const comNome = (modelo: string, campo: CampoDaGestao) => modelo.replace("{campo}", campo.rotulo);

  function mover(posicao: number, passo: -1 | 1) {
    const chaves = ativos.map((campo) => campo.chave);
    [chaves[posicao], chaves[posicao + passo]] = [chaves[posicao + passo], chaves[posicao]];
    situacao.reset();
    reordenar.mutate(chaves);
  }

  function alterar(campo: CampoDaGestao, ativo: boolean) {
    reordenar.reset();
    situacao.mutate({ chave: campo.chave, ativo }, { onSettled: () => setADesativar(null) });
  }

  return (
    <SecaoConfiguracoes icone={IdCard} titulo={textos.titulo} descricao={textos.descricao}>
      {consulta.isLoading && <p className="py-4 text-sm text-muted-foreground">{textos.carregando}</p>}
      {consulta.isError && (
        <div className="py-4">
          <ErroDeCarregamento mensagem={textos.erro} onTentarNovamente={() => void consulta.refetch()} />
        </div>
      )}
      {consulta.data && ativos.length === 0 && <p className="py-4 text-sm text-muted-foreground">{textos.vazio}</p>}

      {ativos.map((campo, posicao) => (
        <div key={campo.chave} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3" data-slot="campo-da-ficha">
          <div className="min-w-0 flex-[1_1_200px]">
            <p className="text-sm font-semibold break-words">{campo.rotulo}</p>
            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-muted-foreground">{textos.tipos[campo.tipo]}</span>
              {campo.obrigatorio && <Badge variant="secondary">{textos.seloObrigatorio}</Badge>}
              {campo.filtravel && <Badge variant="outline">{textos.seloFiltravel}</Badge>}
            </div>
            {campo.desativacaoBloqueada && <p className="mt-1 text-xs text-muted-foreground">{textos.aniversarioLigado}</p>}
          </div>
          {editavel && (
            <div className="flex flex-none items-center gap-1">
              <Button type="button" variant="ghost" size="icon-sm" aria-label={comNome(textos.subir, campo)} title={comNome(textos.subir, campo)}
                disabled={posicao === 0 || ocupado} onClick={() => mover(posicao, -1)}>
                <ArrowUp aria-hidden />
              </Button>
              <Button type="button" variant="ghost" size="icon-sm" aria-label={comNome(textos.descer, campo)} title={comNome(textos.descer, campo)}
                disabled={posicao === ativos.length - 1 || ocupado} onClick={() => mover(posicao, 1)}>
                <ArrowDown aria-hidden />
              </Button>
              <Button type="button" variant="ghost" size="icon-sm" aria-label={comNome(textos.editar, campo)} title={comNome(textos.editar, campo)}
                onClick={() => setEmEdicao(campo)}>
                <Pencil aria-hidden />
              </Button>
              <Button type="button" variant="ghost" size="icon-sm" aria-label={comNome(textos.desativar, campo)} title={comNome(textos.desativar, campo)}
                disabled={campo.desativacaoBloqueada || ocupado} onClick={() => setADesativar(campo)}>
                <Trash2 aria-hidden />
              </Button>
            </div>
          )}
        </div>
      ))}

      {desativados.length > 0 && (
        <div className="py-3" data-slot="campos-desativados">
          <p className="text-xs font-semibold text-muted-foreground">{textos.desativados}</p>
          {desativados.map((campo) => (
            <div key={campo.chave} className="mt-2 flex items-center gap-3">
              <p className="min-w-0 flex-1 text-sm break-words text-muted-foreground">{campo.rotulo}</p>
              {editavel && (
                <Button type="button" variant="outline" size="sm" disabled={ocupado} aria-label={comNome(textos.reativar, campo)}
                  onClick={() => alterar(campo, true)}>
                  <RotateCcw aria-hidden />
                  {comNome(textos.reativar, campo)}
                </Button>
              )}
            </div>
          ))}
        </div>
      )}

      {(falha || editavel) && (
        <div className="space-y-2 py-4">
          {falha && <p role="alert" className="text-xs text-destructive">{mensagemDaRecusa(falha, textos)}</p>}
          {editavel && (
            <Button type="button" variant="outline" size="sm" onClick={() => setEmEdicao(null)}>
              <Plus aria-hidden />
              {textos.novo}
            </Button>
          )}
        </div>
      )}

      {emEdicao !== undefined && (
        <DialogoCampoDaFicha campo={emEdicao} textos={textos} onFechar={() => setEmEdicao(undefined)} />
      )}

      <Dialog open={aDesativar !== null} onOpenChange={(aberto) => !aberto && !situacao.isPending && setADesativar(null)}>
        <DialogContent showCloseButton={false} className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{aDesativar && comNome(textos.desativar, aDesativar)}</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">{aDesativar && comNome(textos.confirmarDesativacao, aDesativar)}</p>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={situacao.isPending} onClick={() => setADesativar(null)}>{textos.cancelar}</Button>
            <Button type="button" variant="destructive" disabled={situacao.isPending} onClick={() => aDesativar && alterar(aDesativar, false)}>
              {textos.confirmar}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </SecaoConfiguracoes>
  );
}
