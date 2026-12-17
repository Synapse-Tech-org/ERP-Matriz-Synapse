"use client";

import { useId, useRef, useState, type RefObject } from "react";
import { flushSync } from "react-dom";
import { Check, ChevronDown, Network, Pencil, Plus } from "lucide-react";

import { AvatarIniciais } from "@/components/ui/avatar-iniciais";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import { ErroDeApi } from "@/lib/api/errors";
import type { SetoresTextos } from "@/lib/config/schema-setores";
import type { UsuarioEquipe } from "@/lib/equipe/types";
import {
  useAtualizarSetor,
  useAtribuirSetor,
  useCriarSetor,
  type Setor,
} from "@/lib/gestao/setores";
import { cn } from "@/lib/utils";

import { preencher } from "./apoio";

const TAMANHO_MAXIMO_DO_NOME = 80;

function mensagemDeErro(textos: SetoresTextos, erro: unknown): string | null {
  if (!erro) return null;
  if (erro instanceof ErroDeApi && erro.status === 409) return textos.nomeEmUso;
  if (erro instanceof ErroDeApi && erro.status === 422) return erro.message || textos.erroSalvar;
  return textos.erroSalvar;
}

/** Avatares por setor, como no resumo "online agora". */
const MAXIMO_DE_AVATARES = 4;

function resumoDeSetores(textos: SetoresTextos, setores: Setor[]): string {
  const inativos = setores.filter((setor) => !setor.ativo).length;
  const total = setores.length === 1 ? textos.contagemUm : preencher(textos.contagem, { n: setores.length });
  if (!inativos) return total;
  return `${total} · ${inativos === 1 ? textos.contagemInativosUm : preencher(textos.contagemInativos, { n: inativos })}`;
}

/**
 * Setores da instância (D2 da Disbrel): lista, cria e edita. Setor é só agrupamento da equipe — não muda
 * papel, permissão nem o que cada pessoa vê de lead; o texto da tela diz isso. Criar e editar é de gestor e
 * administrador; quem só pode atribuir (subgestor delegado) vê a lista sem os controles de edição.
 */
export function PainelDeSetores({
  textos,
  setores,
  integrantes,
  podeEditar,
  campoNovoRef,
}: {
  textos: SetoresTextos;
  setores: Setor[];
  /** Pessoas ativas de cada setor, pelo id do setor. */
  integrantes: ReadonlyMap<string, UsuarioEquipe[]>;
  podeEditar: boolean;
  campoNovoRef: RefObject<HTMLInputElement | null>;
}) {
  return (
    <section className="overflow-hidden rounded-2xl border border-border bg-card" aria-label={textos.titulo}>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 px-5 pt-4 pb-3.5">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-foreground">{textos.titulo}</h2>
          <p className="mt-0.5 text-[13px] text-muted-foreground">{textos.descricao}</p>
        </div>
        {setores.length > 0 && (
          <p className="text-[13px] text-muted-foreground tabular-nums">{resumoDeSetores(textos, setores)}</p>
        )}
      </div>

      {setores.length === 0 ? (
        <SemSetores textos={textos} onCriar={podeEditar ? () => campoNovoRef.current?.focus() : undefined} />
      ) : (
        <ul className="divide-y divide-border border-t border-border">
          {setores.map((setor) => (
            <LinhaDeSetor
              key={setor.id}
              textos={textos}
              setor={setor}
              integrantes={integrantes.get(setor.id) ?? []}
              podeEditar={podeEditar}
            />
          ))}
        </ul>
      )}

      <div className="border-t border-border bg-muted/40 px-5 py-3.5">
        {podeEditar ? (
          <CriarSetor textos={textos} campoRef={campoNovoRef} />
        ) : (
          <p className="text-xs text-muted-foreground">{textos.somenteGestao}</p>
        )}
      </div>
    </section>
  );
}

function SemSetores({ textos, onCriar }: { textos: SetoresTextos; onCriar?: () => void }) {
  return (
    <div className="flex flex-col items-center gap-1 border-t border-border px-5 py-8 text-center">
      <span className="mb-2 grid size-10 place-items-center rounded-full bg-accent text-accent-foreground">
        <Network className="size-5" aria-hidden />
      </span>
      <p className="text-sm font-semibold text-foreground">{textos.vazio}</p>
      <p className="max-w-md text-[13px] text-muted-foreground">{textos.vazioAjuda}</p>
      {onCriar && (
        <Button type="button" variant="outline" className="mt-3" onClick={onCriar}>
          {textos.criarPrimeiro}
        </Button>
      )}
    </div>
  );
}

function CriarSetor({ textos, campoRef }: { textos: SetoresTextos; campoRef: RefObject<HTMLInputElement | null> }) {
  const criar = useCriarSetor();
  const [nome, setNome] = useState("");
  const erroId = useId();
  const nomeValido = nome.trim().length > 0;

  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={(evento) => {
        evento.preventDefault();
        if (!nomeValido || criar.isPending) return;
        criar.mutate(nome.trim(), { onSuccess: () => setNome("") });
      }}
    >
      <Input
        ref={campoRef}
        value={nome}
        maxLength={TAMANHO_MAXIMO_DO_NOME}
        aria-label={textos.nome}
        aria-invalid={criar.isError || undefined}
        aria-describedby={criar.isError ? erroId : undefined}
        placeholder={textos.nomePlaceholder}
        className="h-9 min-w-0 flex-1 bg-card sm:max-w-72"
        onChange={(evento) => setNome(evento.target.value)}
      />
      <Button type="submit" className="h-9" disabled={!nomeValido || criar.isPending}>
        <Plus className="size-(--tamanho-icone-interface)" aria-hidden />
        {textos.criar}
      </Button>
      {criar.isError && (
        <p id={erroId} role="alert" className="basis-full text-xs text-destructive">
          {mensagemDeErro(textos, criar.error)}
        </p>
      )}
    </form>
  );
}

type AlteracaoNaLinha = Partial<{ nome: string; recebeDaTriagem: boolean; ativo: boolean }>;

function LinhaDeSetor({ textos, setor, integrantes, podeEditar }: {
  textos: SetoresTextos;
  setor: Setor;
  integrantes: UsuarioEquipe[];
  podeEditar: boolean;
}) {
  const atualizar = useAtualizarSetor();
  const [editando, setEditando] = useState(false);
  const [mostrandoIntegrantes, setMostrandoIntegrantes] = useState(false);
  const listaId = useId();
  const botaoRenomear = useRef<HTMLButtonElement>(null);

  function salvar(alteracao: AlteracaoNaLinha, aoSalvar?: () => void) {
    const { nome, recebeDaTriagem, ativo } = setor;
    atualizar.mutate({ id: setor.id, dados: { nome, recebeDaTriagem, ativo, ...alteracao } }, { onSuccess: aoSalvar });
  }

  /** O campo some ao terminar: sem devolver o foco, quem usa teclado volta ao início da página. */
  function encerrarEdicao() {
    flushSync(() => setEditando(false));
    botaoRenomear.current?.focus();
  }

  const contagem = setor.quantidadeDeUsuarios === 1
    ? textos.integranteUm
    : preencher(textos.integrantes, { n: setor.quantidadeDeUsuarios });

  return (
    <li className={cn("flex flex-wrap items-center gap-x-6 gap-y-3 px-5 py-3.5", setor.ativo ? "text-foreground" : "bg-muted/30 text-muted-foreground")}>
      <div className="min-w-0 flex-1 basis-64">
        {editando ? (
          <RenomearSetor
            textos={textos}
            nomeAtual={setor.nome}
            salvando={atualizar.isPending}
            onSalvar={(nome) => salvar({ nome }, encerrarEdicao)}
            onEncerrar={encerrarEdicao}
          />
        ) : (
          <div className="flex min-h-8 items-center gap-1.5">
            <p className={"truncate text-sm font-semibold"}>
              {setor.nome}
            </p>
            {podeEditar && (
              <Button
                ref={botaoRenomear}
                type="button"
                size="icon"
                variant="ghost"
                className="size-8 shrink-0 text-muted-foreground"
                aria-label={preencher(textos.renomear, { nome: setor.nome })}
                onClick={() => setEditando(true)}
              >
                <Pencil className="size-3.5" aria-hidden />
              </Button>
            )}
            {!setor.ativo && (
              <span className="shrink-0 rounded-full border border-border px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                {textos.inativo}
              </span>
            )}
          </div>
        )}
        <div className="mt-1.5 flex items-center gap-2 text-xs text-muted-foreground">
          {integrantes.length > 0 && (
            <span aria-hidden className={cn("flex -space-x-1.5", !setor.ativo && "opacity-50")}>
              {integrantes.slice(0, MAXIMO_DE_AVATARES).map((pessoa) => (
                <AvatarIniciais
                  key={pessoa.id}
                  id={pessoa.id}
                  nome={pessoa.nome}
                  fotoUrl={pessoa.fotoUrl}
                  className="grid size-6 place-items-center rounded-full border-2 border-card text-[8px] font-semibold text-white"
                />
              ))}
            </span>
          )}
          <button
            type="button"
            aria-expanded={mostrandoIntegrantes}
            aria-controls={listaId}
            aria-label={preencher(mostrandoIntegrantes ? textos.ocultarIntegrantes : textos.verIntegrantes, { nome: setor.nome })}
            className="inline-flex items-center gap-1 rounded-md outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
            onClick={() => setMostrandoIntegrantes((aberto) => !aberto)}
          >
            {contagem}
            <ChevronDown
              className={cn("size-3.5 transition-transform", mostrandoIntegrantes && "rotate-180")}
              aria-hidden
            />
          </button>
        </div>
        {/* Quem está em vários setores aparece na lista de cada um deles. */}
        {mostrandoIntegrantes && (
          <ul id={listaId} className="mt-2 space-y-1 text-[13px] text-foreground">
            {integrantes.length === 0 ? (
              <li className="text-muted-foreground">{textos.semIntegrantes}</li>
            ) : (
              integrantes.map((pessoa) => <li key={pessoa.id}>{pessoa.nome}</li>)
            )}
          </ul>
        )}
      </div>

      {podeEditar ? (
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
          <Alternador
            rotulo={textos.recebeDaTriagem}
            nomeAcessivel={preencher(textos.alternarTriagem, { nome: setor.nome })}
            ligado={setor.recebeDaTriagem}
            desabilitado={atualizar.isPending}
            onChange={(recebeDaTriagem) => salvar({ recebeDaTriagem })}
          />
          <Alternador
            rotulo={textos.ativo}
            nomeAcessivel={preencher(textos.alternarAtivo, { nome: setor.nome })}
            ligado={setor.ativo}
            desabilitado={atualizar.isPending}
            onChange={(ativo) => salvar({ ativo })}
          />
        </div>
      ) : (
        <p className="text-[13px] text-muted-foreground">
          {setor.recebeDaTriagem ? textos.recebeDaTriagem : textos.naoRecebeDaTriagem}
        </p>
      )}
      {atualizar.isError && (
        <p role="alert" className="basis-full text-xs text-destructive">
          {mensagemDeErro(textos, atualizar.error)}
        </p>
      )}
    </li>
  );
}

function Alternador({ rotulo, nomeAcessivel, ligado, desabilitado, onChange }: {
  rotulo: string;
  nomeAcessivel: string;
  ligado: boolean;
  desabilitado: boolean;
  onChange: (ligado: boolean) => void;
}) {
  return (
    <span className="inline-flex items-center gap-2 text-[13px]">
      <Switch checked={ligado} disabled={desabilitado} aria-label={nomeAcessivel} onCheckedChange={onChange} />
      {rotulo}
    </span>
  );
}

function RenomearSetor({ textos, nomeAtual, salvando, onSalvar, onEncerrar }: {
  textos: SetoresTextos;
  nomeAtual: string;
  salvando: boolean;
  onSalvar: (nome: string) => void;
  onEncerrar: () => void;
}) {
  const [nome, setNome] = useState(nomeAtual);
  const nomeValido = nome.trim().length > 0;

  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={(evento) => {
        evento.preventDefault();
        if (!nomeValido || salvando) return;
        if (nome.trim() === nomeAtual) onEncerrar();
        else onSalvar(nome.trim());
      }}
      onKeyDown={(evento) => {
        if (evento.key !== "Escape" || salvando) return;
        evento.stopPropagation();
        onEncerrar();
      }}
    >
      <Input
        autoFocus
        value={nome}
        maxLength={TAMANHO_MAXIMO_DO_NOME}
        aria-label={preencher(textos.renomear, { nome: nomeAtual })}
        className="h-8 min-w-0 flex-1 basis-40 sm:max-w-64"
        onFocus={(evento) => evento.target.select()}
        onChange={(evento) => setNome(evento.target.value)}
      />
      <Button type="submit" size="sm" className="h-8" disabled={!nomeValido || salvando}>{textos.salvar}</Button>
      <Button type="button" size="sm" variant="outline" className="h-8" disabled={salvando} onClick={onEncerrar}>
        {textos.cancelar}
      </Button>
    </form>
  );
}

/**
 * Setores de um integrante (E255: zero, um ou vários), em uma célula da tabela da equipe: um chip por setor e, para
 * quem pode atribuir, um botão que abre a lista com caixas de marcar. Só setor ativo pode ser acrescentado; o inativo
 * que a pessoa já tem aparece marcado e atenuado, e pode ser desmarcado. Somente leitura quando não pode atribuir.
 */
export function SetorDoIntegrante({
  textos,
  setores,
  usuarioId,
  nome,
  setorIds,
  podeAtribuir,
}: {
  textos: SetoresTextos;
  setores: Setor[];
  usuarioId: string;
  nome: string;
  setorIds: readonly string[];
  podeAtribuir: boolean;
}) {
  const atribuir = useAtribuirSetor();
  const atuais = setores.filter((setor) => setorIds.includes(setor.id));

  const chips =
    atuais.length === 0 ? (
      <span className="text-xs text-muted-foreground">{textos.semSetor}</span>
    ) : (
      atuais.map((setor) => (
        <span
          key={setor.id}
          className={cn(
            "rounded-full border border-border px-2 py-0.5 text-[11px] font-medium",
            setor.ativo ? "text-foreground" : "text-muted-foreground opacity-60",
          )}
        >
          {setor.nome}
        </span>
      ))
    );

  if (!podeAtribuir) {
    return <div className="flex flex-wrap items-center gap-1">{chips}</div>;
  }
  return (
    <div>
      <div className="flex flex-wrap items-center gap-1">
        {chips}
        <EditorDeSetores
          textos={textos}
          nome={nome}
          opcoes={setores.filter((setor) => setor.ativo || setorIds.includes(setor.id))}
          marcados={setorIds}
          ocupado={atribuir.isPending}
          onChange={(proximos) => atribuir.mutate({ usuarioId, setorIds: proximos })}
        />
      </div>
      {atribuir.isError && (
        <p role="alert" className="mt-1 text-[11px] text-destructive">
          {mensagemDeErro(textos, atribuir.error)}
        </p>
      )}
    </div>
  );
}

/** Lista com caixas de marcar; cada marcação grava o conjunto inteiro (a tela reflete o que o servidor devolveu). */
function EditorDeSetores({ textos, nome, opcoes, marcados, ocupado, onChange }: {
  textos: SetoresTextos;
  nome: string;
  opcoes: Setor[];
  marcados: readonly string[];
  ocupado: boolean;
  onChange: (setorIds: string[]) => void;
}) {
  function alternar(setorId: string) {
    onChange(marcados.includes(setorId) ? marcados.filter((id) => id !== setorId) : [...marcados, setorId]);
  }

  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="size-7 shrink-0 text-muted-foreground"
            aria-label={preencher(textos.setorDe, { nome })}
            title={preencher(textos.editarSetores, { nome })}
          />
        }
      >
        <Pencil className="size-3.5" aria-hidden />
      </PopoverTrigger>
      <PopoverContent
        align="start"
        sideOffset={6}
        className="max-h-72 w-56 overflow-y-auto rounded-lg border border-border bg-popover p-1.5 shadow-lg"
      >
        <div role="listbox" aria-multiselectable="true" aria-label={preencher(textos.setorDe, { nome })}>
          {opcoes.map((setor) => {
            const marcado = marcados.includes(setor.id);
            return (
              <button
                key={setor.id}
                type="button"
                role="option"
                aria-selected={marcado}
                disabled={ocupado}
                className={cn(
                  "flex min-h-9 w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs outline-none transition-colors hover:bg-accent focus-visible:bg-accent disabled:opacity-50",
                  marcado && "bg-accent/70 text-accent-foreground",
                  !setor.ativo && "opacity-60",
                )}
                onClick={() => alternar(setor.id)}
              >
                <span className="flex size-4 shrink-0 items-center justify-center rounded-sm border border-input bg-card">
                  {marcado && <Check className="size-3" aria-hidden />}
                </span>
                <span className="truncate">{setor.ativo ? setor.nome : `${setor.nome} · ${textos.inativo}`}</span>
              </button>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}
