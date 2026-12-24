"use client";

import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Activity, ArrowRight, Ban, ChevronRight, KeyRound, Pencil, ShieldCheck, Search, Star, TriangleAlert, UserCheck, UserRoundCog, Users, X } from "lucide-react";

import { MiniDashboard, SenhaProvisoriaDialog } from "@/components/equipe/pagina-equipe";
import { AvatarIniciais } from "@/components/ui/avatar-iniciais";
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
import { ErroDeCarregamento } from "@/components/ui/erro-de-carregamento";
import { Input } from "@/components/ui/input";
import { PillDeStatus } from "@/components/ui/pill-de-status";
import { Switch } from "@/components/ui/switch";
import { Seletor } from "@/components/ui/seletor";
import { useTextos } from "@/lib/config/textos-provider";
import { useFuncionalidadesHabilitadas } from "@/lib/config/use-funcionalidades";
import { useFeriasVigentes } from "@/lib/equipe/ferias";
import { recebeAtendimento, visivelNaEquipe } from "@/lib/equipe/papel";
import type { PapelGerenciavel, StatusPresenca, UsuarioEquipe } from "@/lib/equipe/types";
import {
  useAtualizarDisponibilidadeParaIa,
  useAvaliacoesEquipe,
  useDesativarUsuario,
  useDesempenhoEquipe,
  useEquipe,
  useGerarSenhaProvisoria,
} from "@/lib/equipe/use-equipe";
import { FLAG_SETORES, setoresPorUsuario, useSetores } from "@/lib/gestao/setores";
import type { MinhasPermissoes, Papel, Perfil } from "@/lib/gestao/types";
import { normalizar } from "@/lib/gestao/rascunho";
import { CHAVE_GESTAO, usePerfis, usePermissoesDaEquipe } from "@/lib/gestao/use-gestao";
import { cn } from "@/lib/utils";

import { ICONE_DO_PAPEL, perfilFixoDoAtor, pode, preencher, useConfirmacaoDeDescarte, type TextosGestao } from "./apoio";
import visual from "./gestao-v2.module.css";
import { VisaoGeralIntegranteV2 } from "./visao-geral-integrante-v2";
import { AbaExcecoes } from "./aba-excecoes";
import { DialogoUsuario } from "./dialogo-usuario";
import { PainelDeSetores, SetorDoIntegrante } from "./painel-de-setores";
import { DialogoClassificacaoTeste } from "./dialogo-classificacao-teste";
import { PainelPresencaOperacional } from "./painel-presenca-operacional";
import { PainelFerias } from "./painel-ferias";
import { StatusEmMassa } from "./status-em-massa";

const COR_PRESENCA: Record<StatusPresenca, string> = {
  ONLINE: "var(--cor-sucesso)",
  AUSENTE: "var(--cor-atencao)",
  OFFLINE: "var(--texto-fraco)",
};

const ORDEM_DO_PAPEL: Record<Papel, number> = { ADMINISTRADOR: 0, GESTOR: 1, SUBGESTOR: 2, ATENDENTE: 3, OPERADOR: 4 };

const TOM_DO_PAPEL = { GESTOR: "info", SUBGESTOR: "info", ATENDENTE: "neutro", OPERADOR: "neutro", ADMINISTRADOR: "info" } as const;

/**
 * Equipe: resumos por perfil com números reais, integrantes com presença, disponibilidade da IA,
 * avaliação, situação de permissões e as ações que quem está logado realmente pode executar.
 * Presença, disponibilidade para a IA e permissão são conceitos distintos e aparecem separados.
 */
export function AbaEquipe({
  textos,
  minhas,
  layoutV2 = false,
  novoAberto,
  onFecharNovo,
  onAbrirPerfil,
  onAbrirExcecoes,
}: {
  textos: TextosGestao;
  layoutV2?: boolean;
  minhas: MinhasPermissoes;
  novoAberto: boolean;
  onFecharNovo: () => void;
  onAbrirPerfil: (papel: Papel) => void;
  /** Ausente com Exceções "Em breve": o atalho da linha abre o perfil da função. */
  onAbrirExcecoes?: (usuarioId: string) => void;
}) {
  const { equipe: textosEquipe, setores: textosSetores, usuariosTeste } = useTextos();
  const funcionalidades = useFuncionalidadesHabilitadas();
  const setoresLigados = funcionalidades.data?.includes(FLAG_SETORES) === true;
  const setores = useSetores(setoresLigados);
  const campoNovoSetor = useRef<HTMLInputElement>(null);
  const [usuarioSemSetor, setUsuarioSemSetor] = useState(false);
  const setoresDoUsuario = setoresPorUsuario(setores.data?.atribuicoes ?? []);
  const cache = useQueryClient();
  const equipe = useEquipe();
  const perfis = usePerfis();
  const permissoes = usePermissoesDaEquipe();
  const atorFixo = perfilFixoDoAtor(minhas);
  const deFerias = useFeriasVigentes();
  const avaliacoes = useAvaliacoesEquipe(atorFixo);
  const desempenho = useDesempenhoEquipe(atorFixo);
  const desativar = useDesativarUsuario();
  const gerarSenha = useGerarSenhaProvisoria();
  const disponibilidade = useAtualizarDisponibilidadeParaIa();
  const [busca, setBusca] = useState("");
  const [filtroPapel, setFiltroPapel] = useState<Papel | "">("");
  const [detalheId, setDetalheId] = useState<string | null>(null);
  const [statusPara, setStatusPara] = useState<UsuarioEquipe | null>(null);
  const [abaDetalhe, setAbaDetalhe] = useState<"geral" | "permissoes">("geral");
  const [detalheSujo, setDetalheSujo] = useState(false);
  const confirmarDetalhe = useConfirmacaoDeDescarte(detalheSujo, textos);
  const [edicao, setEdicao] = useState<UsuarioEquipe | null>(null);
  const [paraDesativar, setParaDesativar] = useState<UsuarioEquipe | null>(null);
  const [senhaPara, setSenhaPara] = useState<UsuarioEquipe | null>(null);
  const [senha, setSenha] = useState<string | null>(null);
  const [filtroTeste,setFiltroTeste]=useState("todos");
  const [classificar,setClassificar]=useState<UsuarioEquipe|null>(null);
  const [classificacaoSalva,setClassificacaoSalva]=useState(false);
  const adm=minhas.papel==="ADMINISTRADOR";
  // Mais restrito que a capacidade: o subgestor pode receber "equipe.editar", mas não agenda férias.
  const podeGerirFerias = (adm || minhas.papel === "GESTOR") && pode(minhas, "equipe.editar");

  if (equipe.isLoading || perfis.isLoading) return <p className="text-sm text-muted-foreground">{textos.carregando}</p>;
  if (equipe.isError || perfis.isError) {
    return <ErroDeCarregamento mensagem={textos.erro} onTentarNovamente={() => void Promise.all([equipe.refetch(), perfis.refetch()])} />;
  }

  const todosUsuarios = (equipe.data ?? [])
    .filter((u) => visivelNaEquipe(u.papel) || (adm&&u.usuarioTeste))
    .filter((u) => !adm || filtroTeste==="todos" || (u.usuarioTeste===true)===(filtroTeste==="testes"))
    .sort((a, b) => ORDEM_DO_PAPEL[a.papel] - ORDEM_DO_PAPEL[b.papel]
      || Number(b.ativo) - Number(a.ativo) || a.nome.localeCompare(b.nome));
  const termo = normalizar(busca);
  const usuarios = layoutV2 ? todosUsuarios.filter((u) => (!filtroPapel || u.papel === filtroPapel)
    && (!termo || normalizar(u.nome + " " + u.email).includes(termo))) : todosUsuarios;
  const detalhe = todosUsuarios.find((u) => u.id === detalheId);
  // O filtro administrativo altera a grade, nao a equipe operacional medida pelos indicadores.
  const integrantesOperacionais=(equipe.data??[]).filter(u=>visivelNaEquipe(u.papel)&&!u.usuarioTeste);
  const excecoesPorId = new Map((permissoes.data ?? []).map((p) => [p.id, p.excecoes]));
  const visiveisNasExcecoes = new Set((permissoes.data ?? []).map((p) => p.id));
  const avaliacaoPorId = new Map((avaliacoes.data?.porAtendente ?? []).map((a) => [a.atendenteId, a]));
  const funcoesPermitidas: PapelGerenciavel[] = atorFixo ? ["SUBGESTOR", "OPERADOR", "ATENDENTE"] : ["ATENDENTE"];

  function gerenciavel(u: UsuarioEquipe): boolean {
    if (atorFixo) return u.papel === "ATENDENTE" || u.papel === "SUBGESTOR" || u.papel === "OPERADOR";
    return u.papel === "ATENDENTE" && u.id !== minhas.usuarioId;
  }

  function abrirPessoa(id: string, abaInicial: "geral" | "permissoes" = "geral") {
    setAbaDetalhe(abaInicial);
    setDetalheSujo(false);
    setDetalheId(id);
  }

  function fecharPessoa() {
    confirmarDetalhe.executar(() => { setDetalheSujo(false); setDetalheId(null); });
  }

  function trocarAbaDetalhe(aba: "geral" | "permissoes") {
    if (aba === abaDetalhe) return;
    confirmarDetalhe.executar(() => { setDetalheSujo(false); setAbaDetalhe(aba); });
  }

  function acaoNoDetalhe(acao: () => void) {
    confirmarDetalhe.executar(() => { setDetalheSujo(false); setDetalheId(null); acao(); });
  }

  function acoesDaPessoa(u: UsuarioEquipe) {
    const podeGerenciar = gerenciavel(u);
    return (
      <div className={layoutV2 ? visual.acoesPessoa : "ml-auto flex max-w-[4.75rem] flex-wrap justify-end gap-1.5 sm:max-w-none sm:flex-nowrap"}>
                      {!layoutV2 && (
                        <AcaoDaLinha rotulo={`${textos.presencaOperacional.titulo}: ${u.nome}`} onClick={() => setStatusPara(u)}>
                          <Activity className="size-4" />
                        </AcaoDaLinha>
                      )}
                      {(!layoutV2 || !onAbrirExcecoes) && visiveisNasExcecoes.has(u.id) && (
                        <AcaoDaLinha rotulo={preencher(textos.equipe.acoes.permissoes, { nome: u.nome })} onClick={() => acaoNoDetalhe(() => { if (onAbrirExcecoes) onAbrirExcecoes(u.id); else onAbrirPerfil(u.papel); })}>
                          <ShieldCheck className="size-4" />
                        </AcaoDaLinha>
                      )}
                      {podeGerenciar && pode(minhas, "equipe.editar") && (
                        <AcaoDaLinha rotulo={preencher(textos.equipe.acoes.editar, { nome: u.nome })} texto={layoutV2 ? textos.v2.editar : undefined} onClick={() => {
                          if (layoutV2) confirmarDetalhe.executar(() => { setDetalheSujo(false); setAbaDetalhe("geral"); setEdicao(u); });
                          else acaoNoDetalhe(() => setEdicao(u));
                        }}>
                          <Pencil className="size-4" />
                        </AcaoDaLinha>
                      )}
                      {adm&&u.id!==minhas.usuarioId&&pode(minhas,"equipe.editar")&&<AcaoDaLinha rotulo={`${usuariosTeste.alterar}: ${u.nome}`} onClick={() => acaoNoDetalhe(() => { setClassificacaoSalva(false); setClassificar(u); })}><UserRoundCog className="size-4"/></AcaoDaLinha>}
                      {podeGerenciar && pode(minhas, "equipe.senha_provisoria") && (
                        <AcaoDaLinha
                          rotulo={preencher(textos.equipe.acoes.senha, { nome: u.nome })}
                          texto={layoutV2 ? textos.v2.senhaProvisoria : undefined}
                          onClick={() => acaoNoDetalhe(() => {
                            setSenhaPara(u);
                            setSenha(null);
                            gerarSenha.mutate(u.id, { onSuccess: (r) => setSenha(r.senha) });
                          })}
                        >
                          <KeyRound className="size-4" />
                        </AcaoDaLinha>
                      )}
                      {podeGerenciar && u.ativo && pode(minhas, "equipe.desativar") && (
                        <AcaoDaLinha perigo rotulo={preencher(textos.equipe.acoes.desativar, { nome: u.nome })} texto={layoutV2 ? textos.v2.desativar : undefined} onClick={() => acaoNoDetalhe(() => setParaDesativar(u))}>
                          <Ban className="size-4" />
                        </AcaoDaLinha>
                      )}
                    </div>
    );
  }

  const podeEditarSetores = atorFixo && pode(minhas, "equipe.editar");
  const integrantesPorSetor = new Map((setores.data?.setores ?? []).map((setor) => [
    setor.id,
    // Quem está em vários setores entra na lista de cada um; a equipe em si continua com uma linha por pessoa.
    (equipe.data ?? []).filter((u) => u.ativo && (setoresDoUsuario.get(u.id) ?? []).includes(setor.id)),
  ]));

  /** O diálogo devolve o foco a quem o abriu ao fechar; só depois disso o campo de setor pode recebê-lo. */
  function irParaSetores() {
    onFecharNovo();
    setTimeout(() => {
      campoNovoSetor.current?.scrollIntoView({ block: "center" });
      campoNovoSetor.current?.focus({ preventScroll: true });
    });
  }

  const ativos = integrantesOperacionais.filter((u) => u.ativo);
  const online = ativos.filter((u) => u.statusPresenca === "ONLINE");
  const personalizados = integrantesOperacionais.filter((u) => (excecoesPorId.get(u.id) ?? 0) > 0);
  const opcoesPapel: (Papel | "")[] = ["", "GESTOR", "SUBGESTOR", "ATENDENTE", "OPERADOR"];
  if (todosUsuarios.some((u) => u.papel === "ADMINISTRADOR")) opcoesPapel.splice(1, 0, "ADMINISTRADOR");
  return (
    <div className={layoutV2 ? visual.equipe : "space-y-5"}>
      <StatusEmMassa textos={textos} papel={minhas.papel} />
      {layoutV2 ? <div className={visual.indicadores}>
        <div className={visual.indicador}>
          <div><i><Users aria-hidden className="size-5" /></i>{textos.v2.equipeAtiva}</div>
          <strong>{ativos.length}</strong>
          <p>{preencher(textos.v2.usuariosAtivos, { total: integrantesOperacionais.length, inativos: integrantesOperacionais.length - ativos.length })}</p>
        </div>
        <div className={visual.indicador} data-tom="verde">
          <div><i><Activity aria-hidden className="size-5" /></i>{textos.v2.online}</div>
          <div className={visual.resumoOnline}>
            <strong>{online.length}</strong>
            <span>{online.slice(0, 4).map((u) => <AvatarIniciais key={u.id} id={u.id} nome={u.nome} fotoUrl={u.fotoUrl} className="grid size-7 place-items-center rounded-full border-2 border-white text-[9px] font-semibold text-white" />)}</span>
          </div>
          <p>{preencher(textos.v2.presencaResumo, { ausentes: ativos.filter((u) => u.statusPresenca === "AUSENTE").length, offline: ativos.filter((u) => u.statusPresenca === "OFFLINE").length })}</p>
        </div>
        <button type="button" className={visual.indicador} data-tom="ambar" onClick={() => {
          const primeira = personalizados[0];
          if (primeira && onAbrirExcecoes) abrirPessoa(primeira.id, "permissoes");
          else onAbrirPerfil(primeira?.papel ?? "ATENDENTE");
        }}>
          <div><i><UserRoundCog aria-hidden className="size-5" /></i>{textos.v2.personalizadas}<ArrowRight aria-hidden className="ml-auto size-4" /></div>
          <strong>{permissoes.data ? personalizados.length : "—"}</strong>
          {permissoes.data && <p>{personalizados.length ? textos.v2.comPersonalizadas : textos.v2.semPersonalizadas}</p>}
        </button>
      </div> : <div className="grid gap-4 md:grid-cols-3">
        {(perfis.data ?? []).map((p) => (
          <ResumoDoPerfil key={p.papel} perfil={p} textos={textos} onAbrir={() => onAbrirPerfil(p.papel)} />
        ))}
      </div>}

      {usuarioSemSetor && (
        <div role="alert" className="flex items-center gap-3 rounded-2xl border border-border bg-card px-5 py-3 text-sm text-foreground">
          <TriangleAlert aria-hidden className="size-4 shrink-0 text-(--cor-atencao)" />
          <p className="min-w-0 flex-1">{textosSetores.usuarioSemSetor}</p>
          <Button type="button" size="icon" variant="ghost" className="size-8" aria-label={textosSetores.fecharAviso} onClick={() => setUsuarioSemSetor(false)}>
            <X aria-hidden className="size-4" />
          </Button>
        </div>
      )}

      <div className={layoutV2 ? visual.painelEquipe : "overflow-hidden rounded-2xl border border-border bg-card"}>
        {layoutV2 && <div className={visual.topoPainel}>
          <div className={visual.tituloPainel}><h2>{textos.v2.membros}</h2><p>{preencher(textos.v2.membrosResumo, { total: usuarios.length })}</p></div>
          <label className={visual.busca}>
            <span className="sr-only">{textos.v2.buscaEquipe}</span><Search aria-hidden className="size-4" />
            <Input placeholder={textos.v2.buscaEquipe} value={busca} onChange={(e) => setBusca(e.target.value)} />
          </label>
          <div role="group" aria-label={textos.v2.filtroFuncao} className={visual.filtrosPapel}>
            {opcoesPapel.map((papel) => <button key={papel} type="button" aria-pressed={filtroPapel === papel} onClick={() => setFiltroPapel(papel)}>
              {papel ? textos.papeis[papel] : textos.v2.todos}<small>{papel ? todosUsuarios.filter((u) => u.papel === papel).length : todosUsuarios.length}</small>
            </button>)}
          </div>
        </div>}
        {adm&&<div className="flex flex-wrap items-center gap-3 border-b border-border p-4">
          <div className="w-full max-w-xs"><Seletor valor={filtroTeste} onChange={setFiltroTeste} ariaLabel={usuariosTeste.filtro} placeholder={usuariosTeste.filtro}
            opcoes={[{valor:"todos",rotulo:usuariosTeste.todos},{valor:"comuns",rotulo:usuariosTeste.comuns},{valor:"testes",rotulo:usuariosTeste.testes}]}/></div>
          {classificacaoSalva&&<p role="status" className="text-sm text-foreground">{usuariosTeste.salvo}</p>}
        </div>}
        <table className={layoutV2 ? visual.tabelaEquipe : "w-full table-fixed text-sm sm:table-auto"}>
          <thead className="text-[11px] font-bold tracking-wide text-muted-foreground uppercase">
            <tr className="border-b border-border">
              <th scope="col" className="w-2/3 px-5 py-3.5 text-left sm:w-auto">{textos.equipe.colunas.usuario}</th>
              <th scope="col" className="hidden px-3 py-3.5 text-left md:table-cell">{textos.equipe.colunas.funcao}</th>
              {setoresLigados && <th scope="col" className="hidden px-3 py-3.5 text-left lg:table-cell">{textosSetores.colunaSetor}</th>}
              <th scope="col" className="hidden px-3 py-3.5 text-left sm:table-cell">{textos.equipe.colunas.presenca}</th>
              <th scope="col" className="hidden px-3 py-3.5 text-left lg:table-cell">{layoutV2 ? textos.v2.rodizioIa : textos.equipe.colunas.ia}</th>
              {atorFixo && <th scope="col" className="hidden px-3 py-3.5 text-left xl:table-cell">{textos.equipe.colunas.avaliacao}</th>}
              <th scope="col" className="hidden px-3 py-3.5 text-left md:table-cell">{textos.equipe.colunas.permissoes}</th>
              <th scope="col" className="px-5 py-3.5 text-right">{textos.equipe.colunas.acoes}</th>
            </tr>
          </thead>
          <tbody>
            {usuarios.length === 0 && (
              <tr>
                <td colSpan={setoresLigados ? 8 : 7} className="px-5 py-10 text-center text-muted-foreground">{textos.equipe.vazio}{layoutV2 && <span className="mt-1 block">{textos.v2.vazioEquipe}</span>}</td>
              </tr>
            )}
            {usuarios.map((u) => {
              const Icone = ICONE_DO_PAPEL[u.papel];
              const excecoes = excecoesPorId.get(u.id) ?? 0;
              const avaliacao = avaliacaoPorId.get(u.id);
              const podeGerenciar = gerenciavel(u);
              const permissao = u.papel === "GESTOR" ? (
                <PillDeStatus tom="info" icone={<ShieldCheck className="size-3.5" />}>{textos.equipe.permissoes.acessoTotal}</PillDeStatus>
              ) : excecoes > 0 ? (
                <PillDeStatus tom="atencao" icone={<UserRoundCog className="size-3.5" />}>
                  {excecoes === 1 ? textos.equipe.permissoes.excecao : preencher(textos.equipe.permissoes.excecoes, { n: excecoes })}
                </PillDeStatus>
              ) : (
                <PillDeStatus tom="neutro" icone={<UserCheck className="size-3.5" />}>{textos.equipe.permissoes.padrao}</PillDeStatus>
              );
              return (
                <tr key={u.id} className={cn("border-b border-border last:border-b-0", !u.ativo && "opacity-60")}>
                  <td className="px-5 py-3.5">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className={layoutV2 ? visual.avatarPessoa : "shrink-0"} data-presenca={layoutV2 ? u.statusPresenca : undefined}>
                        <AvatarIniciais id={u.id} nome={u.nome} fotoUrl={u.fotoUrl} className={cn("flex size-10 shrink-0 items-center justify-center text-xs font-bold text-white", layoutV2 ? "rounded-full" : "rounded-xl")} />
                      </span>
                      <div className="min-w-0">
                        <p className="flex items-center gap-2">
                          {layoutV2 ? <button type="button" className={visual.nomePessoa} onClick={() => abrirPessoa(u.id)}>{u.nome}</button>
                            : <span className="truncate font-bold text-foreground">{u.nome}</span>}
                          {adm&&u.usuarioTeste&&<PillDeStatus tom="neutro">{usuariosTeste.selo}</PillDeStatus>}
                          {deFerias.has(u.id) && <PillDeStatus tom="atencao">{textos.ferias.selo.replace("{data}", deFerias.get(u.id) ?? "")}</PillDeStatus>}
                          {!u.ativo && (
                            <span className="shrink-0 rounded-md bg-muted px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-muted-foreground uppercase">
                              {textos.equipe.desativado}
                            </span>
                          )}
                        </p>
                        <p className="truncate text-xs text-muted-foreground">{u.email}</p>
                        <p className="mt-1 flex flex-wrap gap-1.5 md:hidden">
                          <PillDeStatus tom={TOM_DO_PAPEL[u.papel]}>{textos.papeis[u.papel]}</PillDeStatus>
                          {permissao}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="hidden px-3 py-3.5 md:table-cell">
                    <PillDeStatus tom={TOM_DO_PAPEL[u.papel]} icone={<Icone className="size-3.5" />}>{textos.papeis[u.papel]}</PillDeStatus>
                  </td>
                  {setoresLigados && (
                    <td className="hidden px-3 py-3.5 lg:table-cell">
                      {setores.data && (
                        <SetorDoIntegrante
                          textos={textosSetores}
                          setores={setores.data.setores}
                          usuarioId={u.id}
                          nome={u.nome}
                          setorIds={setoresDoUsuario.get(u.id) ?? []}
                          podeAtribuir={podeGerenciar && u.ativo && pode(minhas, "equipe.editar")}
                        />
                      )}
                    </td>
                  )}
                  <td className="hidden px-3 py-3.5 sm:table-cell">
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground">
                      <span className="size-2 rounded-full" style={{ backgroundColor: COR_PRESENCA[u.statusPresenca] }} />
                      {textos.equipe.presenca[u.statusPresenca]}
                    </span>
                  </td>
                  <td className="hidden px-3 py-3.5 lg:table-cell">
                    {recebeAtendimento(u.papel) ? (
                      <span className="inline-flex items-center gap-2">
                        <Switch
                          checked={u.disponivelParaIa ?? false}
                          disabled={!u.ativo || u.usuarioTeste===true || !pode(minhas, "equipe.disponibilidade_ia") || disponibilidade.isPending}
                          aria-label={preencher(textos.equipe.ia.rotulo, { nome: u.nome })}
                          onCheckedChange={(v) => disponibilidade.mutate({ id: u.id, disponivelParaIa: v })}
                        />
                        <span className="text-xs text-muted-foreground">
                          {u.disponivelParaIa ? textos.equipe.ia.disponivel : textos.equipe.ia.indisponivel}
                        </span>
                      </span>
                    ) : (
                      <span className="text-xs text-muted-foreground">{textos.equipe.ia.naoAplicavel}</span>
                    )}
                  </td>
                  {atorFixo && (
                    <td className="hidden px-3 py-3.5 xl:table-cell">
                      <span className="inline-flex items-center gap-1 text-xs font-bold">
                        <Star className="size-3.5 text-cor-atencao" aria-hidden />
                        {avaliacao ? `${avaliacao.media.toFixed(1)} (${avaliacao.total})` : textos.equipe.semAvaliacao}
                      </span>
                    </td>
                  )}
                  <td className="hidden px-3 py-3.5 md:table-cell">{permissao}</td>
                  <td className="px-5 py-3.5">
                    {layoutV2 ? <AcaoDaLinha rotulo={preencher(textos.v2.verPessoa, { nome: u.nome })} onClick={() => abrirPessoa(u.id)}>
                      <ChevronRight className="size-5" />
                    </AcaoDaLinha> : acoesDaPessoa(u)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {!layoutV2 && atorFixo && avaliacoes.data && desempenho.data && (
        <section className="space-y-3" aria-label={textos.equipe.indicadores}>
          <p className="px-0.5 text-[11px] font-bold tracking-wide text-muted-foreground uppercase">{textos.equipe.indicadores}</p>
          <MiniDashboard
            totalUsuarios={integrantesOperacionais.length}
            online={integrantesOperacionais.filter((u) => u.statusPresenca === "ONLINE").length}
            ativos={integrantesOperacionais.filter((u) => u.ativo).length}
            mediaGeral={avaliacoes.data.mediaGeral}
            rankingAvaliacao={avaliacoes.data.porAtendente.slice().sort((a, b) => b.media - a.media).slice(0, 5)}
            rankingVendas={desempenho.data.porAtendente.filter((i) => i.vendas > 0).slice().sort((a, b) => b.vendas - a.vendas).slice(0, 5)}
            fotoPorId={new Map(usuarios.map((u) => [u.id, u.fotoUrl]))}
            textos={textosEquipe}
          />
        </section>
      )}

      {setoresLigados && setores.data && (
        <PainelDeSetores
          textos={textosSetores}
          setores={setores.data.setores}
          integrantes={integrantesPorSetor}
          podeEditar={podeEditarSetores}
          campoNovoRef={campoNovoSetor}
        />
      )}

      {layoutV2 && detalhe && <Dialog open onOpenChange={(aberto) => !aberto && fecharPessoa()}>
        <DialogContent className={visual.detalhePessoa} overlayClassName={visual.fundoDetalhe} showCloseButton={false}>
          <DialogHeader className={visual.topoDetalhe}>
            <div className={visual.identidadePessoa}>
              <span className={visual.avatarPessoa} data-presenca={detalhe.statusPresenca}>
                <AvatarIniciais id={detalhe.id} nome={detalhe.nome} fotoUrl={detalhe.fotoUrl} className="grid size-12 place-items-center rounded-full font-semibold text-white" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <DialogTitle>{detalhe.nome}</DialogTitle>
                  <PillDeStatus tom={TOM_DO_PAPEL[detalhe.papel]}>{textos.papeis[detalhe.papel]}</PillDeStatus>
                  {!detalhe.ativo && <PillDeStatus tom="neutro">{textos.equipe.desativado}</PillDeStatus>}
                </div>
                <DialogDescription>{detalhe.email}</DialogDescription>
              </div>
              <DialogClose aria-label={textos.v2.fechar} className={visual.fechar}><X aria-hidden className="size-[18px]" /></DialogClose>
            </div>
            <div className={visual.barraDetalhe}>
              {onAbrirExcecoes && visiveisNasExcecoes.has(detalhe.id) && <div className={visual.filtrosPapel}>
                <button type="button" aria-pressed={abaDetalhe === "geral"} onClick={() => trocarAbaDetalhe("geral")}>{textos.v2.visaoGeral}</button>
                <button type="button" aria-pressed={abaDetalhe === "permissoes"} onClick={() => trocarAbaDetalhe("permissoes")}>{textos.abas.permissoes}</button>
              </div>}
              {acoesDaPessoa(detalhe)}
            </div>
          </DialogHeader>
          <div className={visual.corpoDetalhe}>
            {abaDetalhe === "permissoes" && onAbrirExcecoes && visiveisNasExcecoes.has(detalhe.id) ? <AbaExcecoes
              embutida textos={textos} minhas={minhas} usuarioInicial={detalhe.id} onSujoChange={setDetalheSujo} />
              : <><VisaoGeralIntegranteV2 key={detalhe.id + (edicao ? "-edicao" : "")} usuario={detalhe} textos={textos}
                funcoes={funcoesPermitidas} podeAlterarFuncao={gerenciavel(detalhe) && pode(minhas, "equipe.editar") && pode(minhas, "equipe.alterar_papel")}
                avaliacao={avaliacaoPorId.get(detalhe.id)} atendimentos={desempenho.data?.porAtendente.find((u) => u.atendenteId === detalhe.id)?.atendimentos}
                quantidadeExcecoes={excecoesPorId.get(detalhe.id) ?? 0}
                podeAlterarIa={detalhe.ativo && !detalhe.usuarioTeste && pode(minhas, "equipe.disponibilidade_ia") && !disponibilidade.isPending}
                onIa={(disponivelParaIa) => disponibilidade.mutate({ id: detalhe.id, disponivelParaIa })}
                onPermissoes={onAbrirExcecoes && visiveisNasExcecoes.has(detalhe.id) ? () => trocarAbaDetalhe("permissoes") : undefined}
                onSujoChange={setDetalheSujo} />
                <PainelPresencaOperacional key={detalhe.id} usuarioId={detalhe.id}
                  textos={textos.presencaOperacional} disponivelParaIa={detalhe.disponivelParaIa === true} />
                {podeGerirFerias && detalhe.ativo && !detalhe.usuarioTeste && recebeAtendimento(detalhe.papel) && <PainelFerias
                  key={"ferias-" + detalhe.id} usuarioId={detalhe.id} textos={textos.ferias} />}
              </>}
          </div>
        </DialogContent>
        {edicao && <DialogoUsuario layoutV2 textos={textos} existente={edicao} funcoesPermitidas={funcoesPermitidas}
          podeAlterarFuncao={false} onFechar={() => setEdicao(null)} />}
        {confirmarDetalhe.dialogo}
      </Dialog>}
      {statusPara && <Dialog open onOpenChange={(aberto) => !aberto && setStatusPara(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{statusPara.nome}</DialogTitle>
            <DialogDescription>{textos.presencaOperacional.titulo}</DialogDescription></DialogHeader>
          <PainelPresencaOperacional usuarioId={statusPara.id} textos={textos.presencaOperacional}
            disponivelParaIa={statusPara.disponivelParaIa === true} />
        </DialogContent>
      </Dialog>}
      {novoAberto && (
        <DialogoUsuario layoutV2={layoutV2} textos={textos} funcoesPermitidas={funcoesPermitidas} podeAlterarFuncao podeClassificarTeste={adm} onFechar={onFecharNovo}
          onCriado={({ setorDefinido }) => setUsuarioSemSetor(!setorDefinido)}
          setor={setoresLigados && setores.data && pode(minhas, "equipe.editar") ? {
            textos: textosSetores,
            ativos: setores.data.setores.filter((setor) => setor.ativo),
            onCriarSetor: podeEditarSetores ? irParaSetores : undefined,
          } : undefined} />
      )}
      {!layoutV2 && edicao && (
        <DialogoUsuario
          textos={textos}
          existente={edicao}
          funcoesPermitidas={funcoesPermitidas}
          podeAlterarFuncao={pode(minhas, "equipe.alterar_papel")}
          onFechar={() => setEdicao(null)}
        />
      )}
      {senhaPara && (
        <SenhaProvisoriaDialog usuario={senhaPara} senha={senha} erro={gerarSenha.isError} onFechar={() => setSenhaPara(null)} />
      )}
      {classificar&&<DialogoClassificacaoTeste usuario={classificar} onFechar={()=>setClassificar(null)} onSalvo={()=>{setClassificar(null);setClassificacaoSalva(true);void cache.invalidateQueries({queryKey:CHAVE_GESTAO});}}/>}
      {paraDesativar && (
        <Dialog open onOpenChange={(v) => !v && !desativar.isPending && setParaDesativar(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{textos.desativacao.titulo}</DialogTitle>
              <DialogDescription>{preencher(textos.desativacao.descricao, { nome: paraDesativar.nome })}</DialogDescription>
            </DialogHeader>
            {desativar.isError && <p role="alert" className="text-sm text-destructive">{textos.desativacao.erro}</p>}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setParaDesativar(null)} disabled={desativar.isPending}>
                {textos.desativacao.cancelar}
              </Button>
              <Button
                type="button"
                variant="destructive"
                disabled={desativar.isPending}
                onClick={() =>
                  desativar.mutate(paraDesativar.id, {
                    onSuccess: () => {
                      void cache.invalidateQueries({ queryKey: CHAVE_GESTAO });
                      setParaDesativar(null);
                    },
                  })
                }
              >
                {textos.desativacao.confirmar}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

function ResumoDoPerfil({ perfil, textos, onAbrir }: { perfil: Perfil; textos: TextosGestao; onAbrir: () => void }) {
  const Icone = ICONE_DO_PAPEL[perfil.papel];
  return (
    <div className="flex items-center gap-4 rounded-2xl border border-border bg-card px-5 py-4">
      <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-accent text-primary">
        <Icone className="size-5" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-bold text-foreground">{textos.papeis[perfil.papel]}</p>
        {perfil.fixo ? (
          <p className="text-xs text-muted-foreground">{textos.resumoPerfil.fixo}</p>
        ) : (
          <button type="button" onClick={onAbrir} className="inline-flex items-center gap-1 text-left text-xs text-muted-foreground hover:text-primary focus-visible:text-primary focus-visible:outline-none">
            {preencher(textos.resumoPerfil.permissoes, { permitidas: perfil.permitidas, total: perfil.total })}
            {" · "}
            {perfil.editavel ? textos.resumoPerfil.editar : textos.resumoPerfil.ver}
            <ArrowRight className="size-3" aria-hidden />
          </button>
        )}
      </div>
      <span className="shrink-0 text-2xl font-extrabold text-foreground tabular-nums">{perfil.usuarios}</span>
    </div>
  );
}

function AcaoDaLinha({
  rotulo,
  perigo,
  texto,
  onClick,
  children,
}: {
  rotulo: string;
  perigo?: boolean;
  texto?: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <Button
      type="button"
      size={texto ? "sm" : "icon"}
      variant="outline"
      aria-label={rotulo}
      title={rotulo}
      onClick={onClick}
      className={cn(texto ? visual.botaoDetalhe : "size-8 rounded-lg text-muted-foreground", perigo && "hover:text-destructive")}
    >
      {children}{texto}
    </Button>
  );
}
