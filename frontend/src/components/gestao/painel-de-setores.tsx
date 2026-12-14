"use client";

import { useId, useRef, useState, type RefObject } from "react";
import { flushSync } from "react-dom";
import { Network, Pencil, Plus } from "lucide-react";

import { AvatarIniciais } from "@/components/ui/avatar-iniciais";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Seletor } from "@/components/ui/seletor";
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
          {contagem}
        </div>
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

/** Setor de um integrante, em uma célula da tabela da equipe. Somente leitura quando não pode atribuir. */
export function SetorDoIntegrante({
  textos,
  setores,
  usuarioId,
  nome,
  setorId,
  podeAtribuir,
}: {
  textos: SetoresTextos;
  setores: Setor[];
  usuarioId: string;
  nome: string;
  setorId: string | null;
  podeAtribuir: boolean;
}) {
  const atribuir = useAtribuirSetor();
  const atual = setores.find((setor) => setor.id === setorId);

  if (!podeAtribuir) {
    return <span className="text-xs text-muted-foreground">{atual?.nome ?? textos.semSetor}</span>;
  }
  return (
    <div>
      <Seletor
        valor={setorId ?? ""}
        placeholder={textos.semSetor}
        ariaLabel={preencher(textos.setorDe, { nome })}
        desabilitado={atribuir.isPending}
        className="h-8 min-w-36"
        opcoes={setores
          .filter((setor) => setor.ativo || setor.id === setorId)
          .map((setor) => ({ valor: setor.id, rotulo: setor.nome, desabilitada: !setor.ativo }))}
        onChange={(valor) => atribuir.mutate({ usuarioId, setorId: valor || null })}
      />
      {atribuir.isError && (
        <p role="alert" className="mt-1 text-[11px] text-destructive">
          {mensagemDeErro(textos, atribuir.error)}
        </p>
      )}
    </div>
  );
}
