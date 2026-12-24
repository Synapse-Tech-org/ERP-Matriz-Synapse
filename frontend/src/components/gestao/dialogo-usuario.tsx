"use client";

import { useId, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Bot, Check, Info, LoaderCircle, Lock, X } from "lucide-react";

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
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { SeletorMultiplo } from "@/components/ui/seletor-multiplo";
import { Switch } from "@/components/ui/switch";
import type { SetoresTextos } from "@/lib/config/schema-setores";
import { useTextos } from "@/lib/config/textos-provider";
import { ErroDeApi } from "@/lib/api/errors";
import type { PapelGerenciavel, UsuarioEquipe } from "@/lib/equipe/types";
import { useCriarUsuario, useEditarUsuario } from "@/lib/equipe/use-equipe";
import { useAtribuirSetor, type Setor } from "@/lib/gestao/setores";
import { CHAVE_GESTAO } from "@/lib/gestao/use-gestao";
import { cn } from "@/lib/utils";

import visual from "./gestao-v2.module.css";
import { OpcoesDeFuncaoV2 } from "./opcoes-de-funcao-v2";
import { ICONE_DO_PAPEL, preencher, type TextosGestao } from "./apoio";

const TAMANHO_MINIMO_DA_SENHA = 8;
const FORMATO_DE_EMAIL = /^[^\s@]+@[^\s@]+$/;

/** Escolha de setor na criação. Ausente quando quem cria não pode atribuir setor. */
export interface SetorNoFormulario {
  textos: SetoresTextos;
  ativos: Setor[];
  /** Ausente quando quem cria o usuário não pode criar setor. */
  onCriarSetor?: () => void;
}

/**
 * Novo/editar usuário. Reusa o contrato existente de /api/v1/usuarios: a senha inicial continua
 * obrigatória na criação no CRM, e as
 * funções oferecidas são só as que o contrato aceita e que quem pede pode conceder — GESTOR e
 * ADMINISTRADOR nunca aparecem no formulário comum.
 */
export function DialogoUsuario({
  textos,
  existente,
  layoutV2 = false,
  funcoesPermitidas,
  podeAlterarFuncao,
  podeClassificarTeste = false,
  setor,
  onCriado,
  onFechar,
}: {
  textos: TextosGestao;
  existente?: UsuarioEquipe;
  layoutV2?: boolean;
  funcoesPermitidas: PapelGerenciavel[];
  podeAlterarFuncao: boolean;
  podeClassificarTeste?: boolean;
  setor?: SetorNoFormulario;
  /** `setorDefinido` é falso quando o usuário foi criado, mas a atribuição do setor falhou. */
  onCriado?: (resultado: { setorDefinido: boolean }) => void;
  onFechar: () => void;
}) {
  const cache = useQueryClient();
  const criar = useCriarUsuario();
  const editar = useEditarUsuario();
  const atribuirSetor = useAtribuirSetor();
  const [nome, setNome] = useState(existente?.nome ?? "");
  const [email, setEmail] = useState(existente?.email ?? "");
  const [senha, setSenha] = useState("");
  const [setorIds, setSetorIds] = useState<string[]>([]);
  const [emailVisitado, setEmailVisitado] = useState(false);
  const [senhaVisitada, setSenhaVisitada] = useState(false);
  const [usuarioTeste,setUsuarioTeste]=useState(false);
  const {usuariosTeste}=useTextos();
  const [papel, setPapel] = useState<PapelGerenciavel>(
    (existente?.papel as PapelGerenciavel | undefined) ?? funcoesPermitidas[funcoesPermitidas.length - 1] ?? "ATENDENTE",
  );
  const f = textos.formulario;
  const salvando = criar.isPending || editar.isPending || atribuirSetor.isPending;
  const erro = criar.error ?? editar.error;
  const mensagemErro = erro instanceof ErroDeApi && erro.status === 409 ? f.emailEmUso : erro ? f.erro : null;
  const opcoes = existente && !funcoesPermitidas.includes(existente.papel as PapelGerenciavel)
    ? [...funcoesPermitidas, existente.papel as PapelGerenciavel]
    : funcoesPermitidas;
  const funcaoTravada = Boolean(existente) && !podeAlterarFuncao;

  const emailValido = FORMATO_DE_EMAIL.test(email.trim());
  const senhaValida = senha.length >= TAMANHO_MINIMO_DA_SENHA;
  const dadosValidos = nome.trim().length > 0 && emailValido && (existente || (senhaValida && funcoesPermitidas.includes(papel)));
  const erroEmail = emailVisitado && email.trim() && !emailValido ? f.emailInvalido : undefined;
  const erroSenha = senhaVisitada && senha && !senhaValida ? preencher(f.senhaCurta, { minimo: TAMANHO_MINIMO_DA_SENHA }) : undefined;

  function aoSalvar() {
    if (salvando || !dadosValidos) return;
    const aoConcluir = () => {
      void cache.invalidateQueries({ queryKey: CHAVE_GESTAO });
      onFechar();
    };
    if (existente) editar.mutate({ id: existente.id, dados: { nome: nome.trim(), email: email.trim(), papel } }, { onSuccess: aoConcluir });
    else criar.mutate({ nome: nome.trim(), email: email.trim(), senha, papel, ...(podeClassificarTeste ? {usuarioTeste} : {}) }, {
      onSuccess: (criado) => {
        // A pessoa já existe: daqui em diante o diálogo sempre fecha, para não criá-la de novo.
        const encerrar = (setorDefinido: boolean) => {
          onCriado?.({ setorDefinido });
          aoConcluir();
        };
        if (setorIds.length === 0) encerrar(true);
        else atribuirSetor.mutate({ usuarioId: criado.id, setorIds }, { onSuccess: () => encerrar(true), onError: () => encerrar(false) });
      },
    });
  }

  const rotuloParado = layoutV2 ? (existente ? textos.v2.salvarDados : textos.v2.criarUsuario) : f.salvar;
  const rotuloSalvando = existente ? f.salvando : f.criando;
  const rotuloDoEnvio = salvando ? rotuloSalvando : rotuloParado;

  const campos = (<>
    <div className="grid gap-4 sm:grid-cols-2">
      <Campo rotulo={f.nome}>
        {(ligacao) => <Input {...ligacao} required autoComplete="off" maxLength={150} value={nome} placeholder={layoutV2 ? textos.v2.nomeCompleto : f.nomePlaceholder} onChange={(e) => setNome(e.target.value)} />}
      </Campo>
      <Campo rotulo={f.email} erro={erroEmail}>
        {(ligacao) => <Input {...ligacao} required type="email" autoComplete="off" maxLength={200} value={email} placeholder={layoutV2 ? textos.v2.emailExemplo : f.emailPlaceholder} onBlur={() => setEmailVisitado(true)} onChange={(e) => setEmail(e.target.value)} />}
      </Campo>
    </div>
    {!existente && (
      <Campo rotulo={f.senha} ajuda={f.senhaAjuda} erro={erroSenha}>
        {(ligacao) => <PasswordInput {...ligacao} required minLength={TAMANHO_MINIMO_DA_SENHA} placeholder={layoutV2 ? textos.v2.senhaExemplo : undefined} autoComplete="new-password" value={senha} onBlur={() => setSenhaVisitada(true)} onChange={(e) => setSenha(e.target.value)} />}
      </Campo>
    )}
    {!existente && setor && (setor.ativos.length > 0 ? (
      <Campo rotulo={setor.textos.colunaSetor} ajuda={setor.textos.campoAjuda}>
        {() => <SeletorMultiplo valores={setorIds} placeholder={setor.textos.nenhum} ariaLabel={setor.textos.colunaSetor}
          opcoes={setor.ativos.map((opcao) => ({ valor: opcao.id, rotulo: opcao.nome, desabilitada: salvando }))} onChange={setSetorIds} />}
      </Campo>
    ) : (
      <p className="text-[13px] text-muted-foreground">
        {setor.textos.semAtivo}{" "}
        {setor.onCriarSetor && (
          <button type="button" onClick={setor.onCriarSetor} className="rounded font-medium text-(--primary-texto,var(--primary)) underline underline-offset-2 outline-none focus-visible:ring-2 focus-visible:ring-ring">
            {setor.textos.irCriar}
          </button>
        )}
      </p>
    ))}
    {layoutV2 ? (!existente && <OpcoesDeFuncaoV2 textos={textos} opcoes={opcoes} valor={papel} onChange={setPapel} desabilitado={salvando} horizontal={opcoes.length === 3} />) : <fieldset className="space-y-1.5">
      <legend className="mb-1.5 text-[11px] font-bold tracking-wide text-muted-foreground uppercase">{f.funcao}</legend>
      <div role="radiogroup" aria-label={f.funcao} className="grid gap-3 sm:grid-cols-2">
        {opcoes.map((opcao) => {
          const Icone = ICONE_DO_PAPEL[opcao];
          const ativo = papel === opcao;
          const desabilitado = funcaoTravada && !ativo;
          return (
            <button
              key={opcao}
              type="button"
              role="radio"
              aria-checked={ativo}
              disabled={desabilitado}
              onClick={() => setPapel(opcao)}
              className={cn(
                "flex items-start gap-2.5 rounded-xl border p-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
                ativo ? "border-primary bg-accent text-accent-foreground" : "border-border hover:bg-muted/50",
                desabilitado && "cursor-not-allowed opacity-50",
              )}
            >
              <Icone className="mt-0.5 size-4 shrink-0" />
              <span className="min-w-0">
                <span className="block text-sm font-bold">{textos.papeis[opcao]}</span>
                <span className="block text-xs opacity-80">{textos.papeisDescricao[opcao]}</span>
              </span>
            </button>
          );
        })}
      </div>
      {funcaoTravada && (
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Lock className="size-3" aria-hidden />
          {f.funcaoBloqueada}
        </p>
      )}
    </fieldset>}
    {!existente && (
      <p className={layoutV2 ? visual.avisoIa : "flex items-start gap-2 rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground"}>
        {layoutV2 ? <Bot aria-hidden className="size-[17px] shrink-0" /> : <Info className="mt-px size-3.5 shrink-0" aria-hidden />}
        {layoutV2 ? textos.v2.novoUsuarioIa : f.iaAviso}
      </p>
    )}
    {!existente && podeClassificarTeste && (
      <div className="flex items-start gap-3 rounded-lg border border-border p-3">
        <Switch checked={usuarioTeste} onCheckedChange={setUsuarioTeste} disabled={salvando} aria-label={usuariosTeste.rotulo} />
        <span><span className="block text-sm font-semibold">{usuariosTeste.rotulo}</span><span className="block text-xs text-muted-foreground">{usuariosTeste.ajuda}</span></span>
      </div>
    )}
    {mensagemErro && <p role="alert" className="text-sm text-destructive">{mensagemErro}</p>}
  </>);

  return (
    <Dialog open onOpenChange={(aberto) => !aberto && !salvando && onFechar()}>
      <DialogContent className={layoutV2 ? visual.formularioUsuario : "max-h-[90vh] overflow-y-auto sm:max-w-2xl"}
        showCloseButton={!layoutV2} overlayClassName={layoutV2 ? visual.fundoFormulario : undefined}>
        <DialogHeader>
          <DialogTitle>{layoutV2 && existente ? textos.v2.editarDados : existente ? f.editarTitulo : f.criarTitulo}</DialogTitle>
          <DialogDescription>{layoutV2 ? (existente ? textos.v2.editarDadosDescricao : textos.v2.novoUsuarioDescricao) : existente ? f.editarDescricao : f.criarDescricao}</DialogDescription>
          {layoutV2 && <DialogClose disabled={salvando} aria-label={textos.v2.fechar} className={visual.fechar}><X aria-hidden className="size-[18px]" /></DialogClose>}
        </DialogHeader>
        <form
          className="space-y-5"
          onSubmit={(e) => {
            e.preventDefault();
            aoSalvar();
          }}
        >
          {layoutV2 ? <div className={visual.camposUsuario}>{campos}</div> : campos}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onFechar} disabled={salvando}>
              {f.cancelar}
            </Button>
            <Button type="submit" disabled={salvando || !dadosValidos} aria-busy={salvando}>
              {salvando
                ? <LoaderCircle className="size-(--tamanho-icone-interface) motion-safe:animate-spin" aria-hidden />
                : <Check className="size-(--tamanho-icone-interface)" aria-hidden />}
              {rotuloDoEnvio}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

interface LigacaoDoCampo {
  id: string;
  "aria-invalid"?: true;
  "aria-describedby"?: string;
}

/** Rótulo, ajuda e erro ligados ao controle. O erro toma o lugar da ajuda, para a altura não saltar. */
function Campo({ rotulo, ajuda, erro, children }: {
  rotulo: string;
  ajuda?: string;
  erro?: string;
  children: (ligacao: LigacaoDoCampo) => ReactNode;
}) {
  const id = useId();
  const notaId = `${id}-nota`;
  const nota = erro ?? ajuda;

  return (
    <div className="min-w-0 space-y-1.5">
      <label htmlFor={id} data-rotulo className="block text-[11px] font-bold tracking-wide text-muted-foreground uppercase">{rotulo}</label>
      {children({ id, "aria-invalid": erro ? true : undefined, "aria-describedby": nota ? notaId : undefined })}
      {nota && <p id={notaId} role={erro ? "alert" : undefined} className={cn("text-xs", erro ? "text-destructive" : "text-muted-foreground")}>{nota}</p>}
    </div>
  );
}
