"use client";

import { useId, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Bell,
  CalendarClock,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Hash,
  Mail,
  MapPin,
  Pencil,
  PanelRightClose,
  Phone,
  Plus,
  Sparkles,
  StickyNote,
  Trash2,
  UserRound,
  FileText,
  IdCard,
  X,
  Image as ImageIcon,
} from "lucide-react";

import { FotoDoLeadClicavel } from "./visualizador-midia";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { PillDeStatus } from "@/components/ui/pill-de-status";
import { useTextos } from "@/lib/config/textos-provider";
import { useCapacidades } from "@/lib/gestao/use-capacidades";
import {
  useEtapas,
  useEstadoResumoIa,
  useCamposCustomizados,
  useLead,
  useContagemMidiasDoLead,
  useSalvarFicha,
  useSolicitarResumoIa,
} from "@/lib/lead/use-painel-lead";
import type { LeadFicha } from "@/lib/lead/types";
import {
  cancelarMensagemProgramada,
  removerLembrete,
} from "@/lib/suporte/api";
import {
  useLembretesDoLead,
  useMensagensProgramadasDoLead,
} from "@/lib/suporte/use-suporte";
import type {
  Lembrete,
  MensagemProgramada,
  PaginaLembretes,
  PaginaMensagensProgramadas,
} from "@/lib/suporte/types";

import { AtalhoTags } from "./atalho-tags";
import { ListaDeMidiasDoLead } from "./secao-de-midias";
import { FormularioLembrete } from "../lembretes/formulario-lembrete";
import { FormularioMensagemProgramada } from "../mensagens-programadas/formulario-mensagem-programada";
import { CampoNomeDoLead } from "../leads/campo-nome-do-lead";
import { ConsultaDarwin } from "../leads/consulta-darwin";
import { DadosClienteLocais, formatarCpfDaFicha } from "../leads/dados-cliente-locais";
import { useFuncionalidadesHabilitadas } from "@/lib/config/use-funcionalidades";
import { EditorTelefoneDoLead } from "../leads/editor-telefone-do-lead";
import { EditorCampoDoLead, EditorCpfDoLead, EditorEmailDoLead } from "../leads/editores-de-dados-do-lead";
import { ehCampoDeNascimento, OutrosDadosDoLead } from "../leads/outros-dados-do-lead";
import { nascimentoComIdade } from "@/lib/lead/nascimento-com-idade";
import { ContadorDoPainel } from "../ui/contador-do-painel";
import { SomenteAdministrador } from "../administracao/somente-administrador";
import { copiarTexto } from "@/lib/mensagens/copiar-texto";
import { cn } from "@/lib/utils";
import visualV2 from "../shell/agenda-recursos-v2.module.css";
import fichaV2 from "./painel-da-conversa-v2.module.css";

type Props = {
  leadId: string;
  atendimentoId: string;
  responsavelNome: string | null;
  onRetrair: () => void;
};

/**
 * Painel de detalhes da conversa aberta — E17 §Bloco 2. No protótipo (`Atendimentos.html`) é uma
 * 4ª coluna sempre visível, não um overlay; aqui vira o mesmo, ao lado do chat. `PainelLateralLead`
 * (a versão em overlay) continua existindo para os fluxos da Agenda.
 *
 * <p>Seção "Arquivos compartilhados" do protótipo fica de fora: Banco de Arquivos está fora da
 * primeira entrega (docs/09) — não há endpoint dos dois lados.
 *
 * <p>{@code min-h-0 overflow-hidden} no aside: sem isso, abrir Lembretes/Programadas infla a
 * linha do grid da página e o composer some abaixo da viewport.
 */
export function PainelDaConversa({ leadId, atendimentoId, responsavelNome, onRetrair }: Props) {
  const textos = useTextos().atendimentos.painel;
  const textosLead = useTextos().painelLead;
  const lead = useLead(leadId);
  const etapas = useEtapas();
  const capacidades = useCapacidades();
  const funcionalidades = useFuncionalidadesHabilitadas();
  const layoutV2 = funcionalidades.data?.includes("atendimentos_layout_v2") ?? false;
  const dadosClienteAtivos = funcionalidades.data?.includes("dados_cliente_ficha") ?? false;
  const textosDadosCliente = useTextos().dadosCliente;
  const textosEditores = textosLead.editores;
  const campos = useCamposCustomizados();
  const campoNascimento = campos.data?.find(ehCampoDeNascimento);
  const podeEditar = capacidades.pode("contatos.editar");

  if (!lead.data) return null;

  const etapaAtual = (etapas.data ?? []).find(
    (etapa) => etapa.id === lead.data!.etapaAtendimentoId,
  );
  const etapasOrdenadas = [...(etapas.data ?? [])].sort(
    (a, b) => a.ordem - b.ordem,
  );
  const posicaoEtapa = etapaAtual
    ? etapasOrdenadas.findIndex((etapa) => etapa.id === etapaAtual.id) + 1
    : 0;
  const notasEMidias = <>
    <SecaoDeNotasInternas key={lead.data.id} lead={lead.data} />
    <SecaoDeMidias key={`midias:${leadId}`} leadId={leadId} />
  </>;
  const IconeFechar = layoutV2 ? X : PanelRightClose;

  return (
    <aside
      data-slot="painel-detalhes-lead"
      id="painel-detalhes-lead"
      className={cn("flex h-full min-h-0 w-[344px] shrink-0 flex-col overflow-hidden border-l border-border bg-background",
        layoutV2 && [visualV2.paleta, fichaV2.ficha])}
    >
      <div className="flex flex-none items-center justify-between gap-2 p-4" data-slot="ficha-topo">
        <p className="text-sm font-bold text-foreground">{textos.titulo}</p>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={onRetrair}
          aria-expanded="true"
          aria-controls="painel-detalhes-lead"
          aria-label={textos.retrair}
          title={textos.retrair}
        >
          <IconeFechar className="size-(--tamanho-icone-interface)" aria-hidden />
        </Button>
      </div>

      <div className={cn("min-h-0 flex-1 overflow-y-auto p-4 pt-0", layoutV2 ? fichaV2.corpo : "space-y-5")}>
        <div className="flex flex-col items-center gap-2 text-center" data-slot="ficha-identidade">
          <FotoDoLeadClicavel
            id={lead.data.id}
            nome={lead.data.nome}
            fotoUrl={lead.data.fotoUrl}
            className={cn("flex size-16 shrink-0 items-center justify-center rounded-full text-lg font-bold text-white", layoutV2 && fichaV2.avatar)}
          />
          <div className={layoutV2 ? fichaV2.nome : undefined}>
            <CampoNomeDoLead
              key={leadId}
              leadId={leadId}
              valorAtual={lead.data.nome}
              className="text-base"
            />
            {!layoutV2 && lead.data.empresa && (
              <p className="text-xs text-muted-foreground">
                {lead.data.empresa}
              </p>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5" data-slot="ficha-contadores">
          <ContadorDoPainel
            valor={lead.data.numAtendimentos}
            rotulo={textosLead.contadores.atendimentos}
          />
          <ContadorDoPainel
            valor={lead.data.numMensagens}
            rotulo={textosLead.contadores.mensagens}
          />
        </div>

        <div>
          <p className="mb-3 px-0.5 text-xs font-bold tracking-wide text-muted-foreground uppercase" data-slot="ficha-rotulo">
            {!layoutV2 && dadosClienteAtivos ? textosDadosCliente.titulo : textos.informacoesGerais}
          </p>
          <div className={layoutV2 ? fichaV2.dados : "space-y-3"}>
            {!layoutV2 && <CampoCodigoDoLead key={leadId} leadId={leadId} valorAtual={lead.data.codigo} />}
            <InformacaoDoPainel
              icone={<Phone className="size-(--tamanho-icone-interface)" aria-hidden />}
              rotulo={textosLead.dados.telefone}
              valor={lead.data.telefone}
              vazio={textosLead.dados.naoInformado}
              acao={(
                <>
                  {layoutV2 && lead.data.telefone && <CopiarTelefone key={lead.data.telefone} valor={lead.data.telefone} />}
                  <EditorTelefoneDoLead
                    leadId={leadId}
                    telefone={lead.data.telefone}
                    permitido={podeEditar}
                  />
                </>
              )}
            />
            <InformacaoDoPainel
              icone={<IdCard className="size-(--tamanho-icone-interface) shrink-0" aria-hidden />}
              rotulo={textosDadosCliente.cpf}
              legenda={textosDadosCliente.cpf}
              valor={formatarCpfDaFicha(lead.data.cpf)}
              vazio={textosLead.dados.naoInformado}
              acao={podeEditar && <EditorCpfDoLead key={leadId} lead={lead.data} permitido />}
            />
            {campoNascimento && (
              <InformacaoDoPainel
                icone={<CalendarDays className="size-(--tamanho-icone-interface) shrink-0" aria-hidden />}
                rotulo={textosEditores.nascimento}
                // Preenchida, a data com a idade se explica e a legenda cortaria o texto no painel estreito.
                legenda={nascimentoComIdade(lead.data.dadosCustomizados?.[campoNascimento.chave], textosEditores)
                  ? undefined : textosEditores.nascimentoCurto}
                valor={nascimentoComIdade(lead.data.dadosCustomizados?.[campoNascimento.chave], textosEditores)}
                vazio={textosLead.dados.naoInformado}
                acao={podeEditar && (
                  <EditorCampoDoLead key={leadId} lead={lead.data} campo={campoNascimento}
                    rotulo={textosEditores.nascimento} nascimento permitido />
                )}
              />
            )}
            {!layoutV2 && dadosClienteAtivos && !campoNascimento && <DadosClienteLocais lead={lead.data} mostrarCpf={false} />}
            <InformacaoDoPainel
              icone={<Mail className="size-(--tamanho-icone-interface)" aria-hidden />}
              rotulo={textosLead.dados.email}
              valor={lead.data.email}
              vazio={textosLead.dados.naoInformado}
              acao={podeEditar && <EditorEmailDoLead key={leadId} lead={lead.data} permitido />}
            />
            {!layoutV2 && !dadosClienteAtivos && <ConsultaDarwin key={`darwin:${leadId}`} leadId={leadId} cpfAtual={lead.data.cpf} permitido={podeEditar} mostrarCpf={false} />}
            <InformacaoDoPainel
              icone={<MapPin className="size-(--tamanho-icone-interface)" aria-hidden />}
              rotulo={textosLead.dados.localizacao}
              valor={lead.data.localizacao}
              vazio={textosLead.dados.naoInformado}
              acao={layoutV2 && capacidades.pode("contatos.editar") && (
                <EditarLocalizacao key={leadId} leadId={leadId} valor={lead.data.localizacao} />
              )}
            />
            <InformacaoDoPainel
              icone={<UserRound className="size-(--tamanho-icone-interface)" aria-hidden />}
              rotulo={textosLead.dados.responsavel}
              valor={layoutV2 && responsavelNome ? `${textosLead.dados.responsavel} · ${responsavelNome}` : responsavelNome}
            />
          </div>
        </div>

        <OutrosDadosDoLead key={`outros:${leadId}`} lead={lead.data} permitido={podeEditar}
          classeDaLista={layoutV2 ? fichaV2.dados : undefined} />

        {/* FASE 2: trava temporária de teste para etapas e controles de preenchimento automático. */}
        <SomenteAdministrador>
          {etapaAtual && (
            <div data-slot="etapa-do-atendimento">
              {/* Etapa atual ao lado do título: é a informação principal da seção. */}
              <div data-slot="etapa-cabecalho" className="flex min-w-0 items-center justify-between gap-2">
                <p className="shrink-0 text-xs font-bold tracking-wide text-muted-foreground uppercase">
                  {layoutV2 ? textos.etapaV2 : textosLead.etapa.titulo}
                </p>
                <span
                  className="min-w-0 truncate rounded-full bg-muted px-2 py-0.5 text-xs font-semibold text-foreground"
                  title={etapaAtual.nome}
                  style={
                    etapaAtual.corVisual
                      ? {
                          backgroundColor: layoutV2 ? `color-mix(in srgb, ${etapaAtual.corVisual} 10%, transparent)` : `${etapaAtual.corVisual}22`,
                          color: etapaAtual.corVisual,
                        }
                      : undefined
                  }
                >
                  {etapaAtual.nome}
                </span>
              </div>
              <div className="mt-2 flex gap-1" aria-hidden>
                {etapasOrdenadas.map((etapa, indice) => (
                  <span
                    key={etapa.id}
                    data-slot="etapa-segmento"
                    data-preenchido={indice < posicaoEtapa}
                    className="h-1.5 flex-1 rounded-full bg-muted"
                    style={
                      indice < posicaoEtapa
                        ? {
                            backgroundColor:
                              etapaAtual.corVisual ?? "var(--primary)",
                          }
                        : undefined
                    }
                  />
                ))}
              </div>
              {/* Colunas laterais encolhem e truncam; a posição do meio nunca quebra nem é empurrada. */}
              <div
                data-slot="etapa-rodape"
                className="mt-1 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-baseline gap-2 text-[0.65rem] text-muted-foreground"
              >
                <span className="truncate text-left" title={etapasOrdenadas[0]?.nome}>
                  {etapasOrdenadas[0]?.nome ?? textosLead.etapa.semEtapa}
                </span>
                <span className="text-center font-semibold whitespace-nowrap text-foreground">
                  {textosLead.etapa.posicao
                    .replace("{atual}", String(posicaoEtapa))
                    .replace("{total}", String(etapasOrdenadas.length))}
                </span>
                <span className="truncate text-right" title={etapasOrdenadas.length > 1 ? etapasOrdenadas.at(-1)?.nome : undefined}>
                  {etapasOrdenadas.length > 1 ? etapasOrdenadas.at(-1)?.nome : null}
                </span>
              </div>
            </div>
          )}
        </SomenteAdministrador>

        <div>
          <p className="mb-2 px-0.5 text-xs font-bold tracking-wide text-muted-foreground uppercase" data-slot="ficha-rotulo">
            {layoutV2 ? textos.etiquetasV2 : textosLead.tags.titulo}
          </p>
          <AtalhoTags leadId={leadId} modo="painel" visualV2={layoutV2} />
        </div>

        <div className={layoutV2 ? fichaV2.secoes : "space-y-5"}>
          {capacidades.pode("resumo_ia.ver") && (
            <ResumoPersistidoDoLead
              key={`${lead.data.id}:${atendimentoId}`}
              lead={lead.data}
              atendimentoId={atendimentoId}
              titulo={textos.secoes.resumo}
              visualV2={layoutV2}
            />
          )}
          {layoutV2 && notasEMidias}
          {capacidades.pode("mensagens_programadas.ver") && (
            <SecaoDeProgramadas
              leadId={leadId}
              leadNome={lead.data.nome}
              titulo={textos.secoes.programadas}
              vazio={textos.vazioProgramadas}
            />
          )}
          {capacidades.pode("lembretes.ver") && (
            <SecaoDeLembretes
              leadId={leadId}
              leadNome={lead.data.nome}
              titulo={textos.secoes.lembretes}
              vazio={textos.vazioLembretes}
            />
          )}
          {!layoutV2 && notasEMidias}
          {layoutV2 && (lead.data.empresa || lead.data.codigo || dadosClienteAtivos || capacidades.pode("contatos.editar")) && (
            <SecaoColapsavel icone={<IdCard className="size-(--tamanho-icone-interface)" />} titulo={textosDadosCliente.titulo}>
              <div className="space-y-3">
                {lead.data.empresa && <p className="text-sm">{lead.data.empresa}</p>}
                <CampoCodigoDoLead key={leadId} leadId={leadId} valorAtual={lead.data.codigo} />
                {dadosClienteAtivos
                  ? !campoNascimento && <DadosClienteLocais lead={lead.data} mostrarCpf={false} />
                  : <ConsultaDarwin key={`darwin:${leadId}`} leadId={leadId} cpfAtual={lead.data.cpf}
                      permitido={podeEditar} mostrarCpf={false} />}
              </div>
            </SecaoColapsavel>
          )}
        </div>
      </div>
    </aside>
  );
}

function ResumoPersistidoDoLead({
  lead,
  atendimentoId,
  titulo,
  visualV2,
}: {
  lead: LeadFicha;
  atendimentoId: string;
  titulo: string;
  visualV2: boolean;
}) {
  const textos = useTextos();
  const estado = useEstadoResumoIa(atendimentoId);
  const solicitar = useSolicitarResumoIa(atendimentoId);
  const podeSolicitar = useCapacidades().pode("resumo_ia.solicitar");
  const [erroLocal, setErroLocal] = useState(false);
  const chave = useRef<{ atendimentoId: string; id: string } | null>(null);
  const enviando = useRef(false);
  const resumo = lead.resumoIa?.trim() || textos.atendimentos.painel.resumoIa.vazio;
  const atualizadoEm = lead.resumoIaAtualizadoEm
    ? new Intl.DateTimeFormat("pt-BR", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
        .format(new Date(lead.resumoIaAtualizadoEm))
        .replace(",", "")
    : null;
  const processando = solicitar.isPending
    || estado.data?.status === "PENDENTE"
    || estado.data?.status === "PROCESSANDO";
  const temResumo = Boolean(lead.resumoIa?.trim());
  const aguardandoConferencia = estado.data?.diagnosticoCodigo === "WEBHOOK_RESULTADO_INCERTO";
  const cicloObsoleto = estado.data?.diagnosticoCodigo === "CICLO_OBSOLETO";
  const configuracaoAusente = estado.data?.diagnosticoCodigo === "CONFIGURACAO_AUSENTE";
  const textoErro = estado.data?.erroCodigo === "WEBHOOK_AUTENTICACAO_RECUSADA"
    ? textos.atendimentos.painel.resumoIa.autenticacaoRecusada
    : solicitar.error instanceof Error && "status" in solicitar.error && solicitar.error.status === 503
      ? textos.atendimentos.painel.resumoIa.indisponivel
      : textos.atendimentos.painel.resumoIa.erro;
  const erro = estado.data?.status === "FALHOU"
    || (erroLocal && estado.data?.status !== "CONCLUIDO");

  function gerar() {
    if (processando || enviando.current) return;
    setErroLocal(false);
    enviando.current = true;
    if (!chave.current || chave.current.atendimentoId !== atendimentoId
      || estado.data?.solicitacaoId === chave.current.id && (estado.data.status === "CONCLUIDO" || estado.data.status === "FALHOU")) {
      chave.current = { atendimentoId, id: crypto.randomUUID() };
    }
    solicitar.mutate({ solicitacaoId: chave.current.id }, {
      onError: () => setErroLocal(true),
      onSettled: () => { enviando.current = false; },
    });
  }

  const acao = podeSolicitar ? (
    <Button type="button" size="sm" variant={temResumo ? "outline" : "default"}
      onClick={gerar} disabled={processando}>
      {aguardandoConferencia || cicloObsoleto || configuracaoAusente
        ? textos.atendimentos.painel.resumoIa.aguardandoConferenciaLabel
        : processando
          ? textos.atendimentos.painel.resumoIa.processando
          : temResumo
            ? textos.atendimentos.painel.resumoIa.regerar
            : textos.atendimentos.painel.resumoIa.gerar}
    </Button>
  ) : undefined;

  return (
    <SecaoColapsavel
      icone={<Sparkles className="size-(--tamanho-icone-interface) text-primary" />}
      titulo={titulo}
      acao={visualV2 ? undefined : acao}
      abertaPorPadrao={visualV2 && temResumo}
    >
      <div className="space-y-2">
        <p role={erro || aguardandoConferencia || cicloObsoleto || configuracaoAusente ? "alert" : "status"} className="text-xs text-muted-foreground">
          {configuracaoAusente
            ? textos.atendimentos.painel.resumoIa.indisponivel
            : cicloObsoleto
            ? textos.atendimentos.painel.resumoIa.cicloObsoleto
            : aguardandoConferencia
            ? textos.atendimentos.painel.resumoIa.aguardandoConferencia
            : processando
            ? estado.data?.status === "PENDENTE"
              ? textos.atendimentos.painel.resumoIa.pendente
              : textos.atendimentos.painel.resumoIa.processando
            : erro
              ? textoErro
              : ""}
        </p>
        {processando && !aguardandoConferencia && !cicloObsoleto && !configuracaoAusente ? (
          <div
            className="space-y-2 rounded-lg border border-border bg-muted/40 p-3"
            aria-label={textos.atendimentos.painel.resumoIa.processando}
          >
            <div className="h-3 w-11/12 animate-pulse rounded bg-muted" />
            <div className="h-3 w-8/12 animate-pulse rounded bg-muted" />
            <div className="h-3 w-9/12 animate-pulse rounded bg-muted" />
          </div>
        ) : (
          <>
            <div className={visualV2 ? fichaV2.resumo : "flex items-start gap-2 rounded-lg border border-primary/25 bg-primary/5 p-3"}>
              {visualV2 ? <div className={fichaV2.resumoTitulo}>
                <Sparkles aria-hidden />
                <span>{textos.atendimentos.painel.resumoIa.tituloCartao}</span>
                <span>{textos.atendimentos.painel.resumoIa.selo}</span>
              </div> : <Sparkles className="mt-0.5 size-(--tamanho-icone-interface) shrink-0 text-primary" />}
              <p className={visualV2 ? undefined : "whitespace-pre-wrap text-sm text-foreground"}>{resumo}</p>
            </div>
            {atualizadoEm && (
              <p className="text-xs text-muted-foreground">
                {textos.atendimentos.painel.resumoIa.ultimaGeracao.replace("{data}", atualizadoEm)}
              </p>
            )}
          </>
        )}
        {visualV2 && acao}
      </div>
    </SecaoColapsavel>
  );
}

function SecaoDeNotasInternas({ lead }: { lead: LeadFicha }) {
  const textos = useTextos().atendimentos.painel;
  const salvar = useSalvarFicha(lead.id);
  const podeEditar = useCapacidades().pode("contatos.editar");
  const [valor, setValor] = useState(lead.notas ?? "");
  const [confirmado, setConfirmado] = useState(lead.notas ?? "");
  const [feedback, setFeedback] = useState<"salvo" | "erro" | null>(null);

  function salvarNota() {
    if (valor === confirmado || salvar.isPending) return;
    salvar.mutate(
      { notas: valor },
      {
        onSuccess: (atualizado) => {
          const novaNota = atualizado.notas ?? "";
          setConfirmado(novaNota);
          setValor(novaNota);
          setFeedback("salvo");
        },
        onError: () => {
          setValor(confirmado);
          setFeedback("erro");
        },
      },
    );
  }

  return (
    <SecaoColapsavel
      icone={<StickyNote className="size-(--tamanho-icone-interface) text-cor-atencao" />}
      titulo={textos.notasInternas}
    >
      <div className="space-y-2 rounded-lg border border-border bg-muted/40 p-3">
        <label htmlFor={`notas-internas-${lead.id}`} className="sr-only">
          {textos.notasInternas}
        </label>
        <Textarea
          id={`notas-internas-${lead.id}`}
          className="min-h-24 w-full resize-y rounded-md border border-input bg-background p-2 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
          placeholder={textos.notas.placeholder}
          value={valor}
          readOnly={!podeEditar}
          disabled={salvar.isPending}
          onChange={(evento) => {
            setFeedback(null);
            setValor(evento.target.value);
          }}
        />
        <div className="flex items-center justify-between gap-2">
          <p
            role={feedback ? "status" : undefined}
            className={feedback === "erro" ? "text-xs text-destructive" : "text-xs text-cor-sucesso"}
          >
            {feedback === "salvo" ? textos.notas.salvo : feedback === "erro" ? textos.notas.erro : ""}
          </p>
          {podeEditar && (
            <Button
              type="button"
              size="sm"
              onClick={salvarNota}
              disabled={salvar.isPending || valor === confirmado}
            >
              {salvar.isPending ? textos.notas.salvando : textos.notas.salvar}
            </Button>
          )}
        </div>
      </div>
    </SecaoColapsavel>
  );
}

function SecaoDeMidias({ leadId }: { leadId: string }) {
  const textos = useTextos().atendimentos.painel;
  const contagem = useContagemMidiasDoLead(leadId);
  return (
    <>
      {(["midias", "documentos"] as const).map((categoria) => (
        <SecaoColapsavel
          key={categoria}
          icone={categoria === "midias"
            ? <ImageIcon className="size-(--tamanho-icone-interface) text-primary" />
            : <FileText className="size-(--tamanho-icone-interface) text-primary" />}
          titulo={categoria === "midias" ? textos.secoes.midiasDaFicha : textos.secoes.documentos}
          contagem={contagem.isError ? undefined : contagem.data?.[categoria]}
        >
          <ListaDeMidiasDoLead leadId={leadId} categoria={categoria} />
        </SecaoColapsavel>
      ))}
      {contagem.isError && <p role="alert" className="text-xs text-destructive">{textos.erroArquivos}</p>}
    </>
  );
}

function InformacaoDoPainel({
  icone,
  rotulo,
  valor,
  vazio,
  acao,
  legenda,
}: {
  icone: React.ReactNode;
  rotulo: string;
  valor: string | null;
  vazio?: string;
  acao?: React.ReactNode;
  legenda?: string;
}) {
  if (!valor && !acao) return null;
  return (
    <div className="flex items-center gap-2.5 text-primary" title={rotulo} data-slot="ficha-dado">
      {icone}
      {legenda && <span>{legenda}</span>}
      <div className="flex min-w-0 flex-1 items-center gap-1">
        <p className="min-w-0 flex-1 truncate text-sm text-foreground">{valor || vazio}</p>
        {acao}
      </div>
    </div>
  );
}

function CopiarTelefone({ valor }: { valor: string }) {
  const { media, mensagem } = useTextos().atendimentos;
  const [resultado, setResultado] = useState<boolean | null>(null);

  return (
    <>
      <Button type="button" variant="ghost" size="icon-sm" data-slot="ficha-copiar-telefone"
        aria-label={media.copiarTelefone ?? mensagem.acoes.copiar}
        onClick={async () => setResultado(await copiarTexto(valor))}>
        <Copy aria-hidden />
      </Button>
      <span role="status" className="sr-only">
        {resultado === true ? mensagem.acoes.copiada : resultado === false ? mensagem.acoes.copiarErro : ""}
      </span>
    </>
  );
}

function EditarLocalizacao({ leadId, valor }: { leadId: string; valor: string | null }) {
  const catalogo = useTextos();
  const textos = catalogo.painelLead.dados;
  const salvar = useSalvarFicha(leadId);
  const [rascunho, setRascunho] = useState<string | null>(null);

  function encerrar() {
    setRascunho(null);
    salvar.reset();
  }

  return (
    <>
      <Button type="button" size="icon-sm" variant="ghost" aria-label={textos.editarLocalizacao}
        onClick={() => setRascunho(valor ?? "")}>
        <Pencil aria-hidden />
      </Button>
      <Dialog open={rascunho !== null} onOpenChange={(aberto) => { if (!aberto && !salvar.isPending) encerrar(); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>{textos.editarLocalizacao}</DialogTitle></DialogHeader>
          <form className="space-y-4" onSubmit={(evento) => {
            evento.preventDefault();
            if (rascunho === null || salvar.isPending) return;
            const localizacao = rascunho.trim();
            if (localizacao === (valor ?? "")) { encerrar(); return; }
            salvar.mutate({ localizacao }, { onSuccess: encerrar });
          }}>
            <Input aria-label={textos.localizacao} value={rascunho ?? ""} maxLength={200} disabled={salvar.isPending}
              onChange={(evento) => setRascunho(evento.target.value)} />
            {salvar.isError && <p role="alert" className="text-sm text-destructive">{textos.erroLocalizacao}</p>}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={encerrar} disabled={salvar.isPending}>
                {catalogo.configuracoes.descartar}
              </Button>
              <Button type="submit" disabled={salvar.isPending}>{catalogo.painelLead.edicao.salvar}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

const TAMANHO_MAXIMO_CODIGO = 20;

function somenteDigitos(texto: string): string {
  return texto.replace(/\D/g, "").slice(0, TAMANHO_MAXIMO_CODIGO);
}

function CampoCodigoDoLead({
  leadId,
  valorAtual,
}: {
  leadId: string;
  valorAtual: string | null;
}) {
  const textos = useTextos().painelLead.dados;
  const salvar = useSalvarFicha(leadId);
  const podeEditar = useCapacidades().pode("contatos.editar");
  const idCampo = useId();
  const [valor, setValor] = useState(valorAtual ?? "");
  const [erro, setErro] = useState(false);

  function persistir() {
    const canonico = somenteDigitos(valor);
    setValor(canonico);
    if (canonico === (valorAtual ?? "")) return;
    salvar.mutate(
      { codigo: canonico },
      {
        onError: () => setErro(true),
        onSuccess: () => setErro(false),
      },
    );
  }

  if (!podeEditar) {
    if (!valorAtual) return null;
    return (
      <div className="flex items-center gap-2.5 text-primary">
        <Hash className="size-(--tamanho-icone-interface) shrink-0" aria-hidden />
        <p className="min-w-0 flex-1 font-mono text-sm tabular-nums" aria-label={textos.codigo}>
          {valorAtual}
        </p>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2.5 text-primary">
      <Hash className="size-(--tamanho-icone-interface) shrink-0" aria-hidden />
      <div className="min-w-0 flex-1">
        <label htmlFor={idCampo} className="sr-only">
          {textos.codigo}
        </label>
        <Input
          id={idCampo}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          maxLength={TAMANHO_MAXIMO_CODIGO}
          placeholder={textos.codigoPlaceholder}
          value={valor}
          disabled={salvar.isPending}
          aria-invalid={erro || undefined}
          className="h-8 font-mono text-sm tabular-nums"
          onChange={(evento) => {
            setErro(false);
            setValor(somenteDigitos(evento.target.value));
          }}
          onBlur={persistir}
          onKeyDown={(evento) => {
            if (evento.key === "Enter") evento.currentTarget.blur();
          }}
        />
        {erro && (
          <p role="alert" className="mt-1 text-[0.65rem] text-destructive">
            {textos.codigoInvalido}
          </p>
        )}
      </div>
    </div>
  );
}

function SecaoColapsavel({
  icone,
  titulo,
  contagem,
  abertaPorPadrao,
  acao,
  children,
}: {
  icone: React.ReactNode;
  titulo: string;
  contagem?: number;
  abertaPorPadrao?: boolean;
  acao?: React.ReactNode;
  children: React.ReactNode;
}) {
  const [aberta, setAberta] = useState(Boolean(abertaPorPadrao));
  const idPainel = useId();
  return (
    <div
      className={cn(
        "w-full overflow-hidden rounded-lg border bg-background",
        aberta ? "border-primary/40" : "border-border",
      )}
      data-slot="secao-colapsavel"
    >
      <div
        className={cn(
          "flex w-full items-center gap-2.5 p-2.5 hover:bg-muted",
          aberta && "border-b border-border",
        )}
        data-slot="secao-colapsavel-cabecalho"
      >
        <button
          type="button"
          aria-expanded={aberta}
          aria-controls={idPainel}
          onClick={() => setAberta((atual) => !atual)}
          className="flex min-w-0 flex-1 items-center gap-2.5 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
          data-slot="secao-colapsavel-controle"
        >
          {icone}
          <span className="min-w-0 flex-1 text-sm font-semibold text-foreground">
            {titulo}
          </span>
          {contagem !== undefined && (
            <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-bold text-muted-foreground">
              {contagem}
            </span>
          )}
        </button>
        {acao}
        <button
          type="button"
          aria-label={titulo}
          title={titulo}
          aria-expanded={aberta}
          aria-controls={idPainel}
          className="flex size-8 shrink-0 items-center justify-center p-0 text-muted-foreground transition-colors hover:text-foreground focus-visible:text-foreground focus-visible:outline-none"
          data-slot="secao-colapsavel-chevron"
          onClick={() => setAberta((atual) => !atual)}
        >
          {aberta ? (
            <ChevronUp
              aria-hidden="true"
              className="size-(--tamanho-icone-interface)"
            />
          ) : (
            <ChevronDown
              aria-hidden="true"
              className="size-(--tamanho-icone-interface)"
            />
          )}
        </button>
      </div>
      {aberta && (
        <div id={idPainel} className="p-2.5" data-slot="secao-colapsavel-corpo">
          {children}
        </div>
      )}
    </div>
  );
}

function SecaoDeProgramadas({
  leadId,
  leadNome,
  titulo,
  vazio,
}: {
  leadId: string;
  leadNome: string;
  titulo: string;
  vazio: string;
}) {
  const textos = useTextos();
  const cache = useQueryClient();
  const programadas = useMensagensProgramadasDoLead(leadId);
  const capacidades = useCapacidades();
  const podeCriar = capacidades.pode("mensagens_programadas.criar");
  const podeEditarCancelar = capacidades.pode("mensagens_programadas.editar_cancelar");
  const [formulario, setFormulario] = useState<"novo" | MensagemProgramada | null>(null);
  const [itemParaRemover, setItemParaRemover] = useState<MensagemProgramada | null>(null);
  const [erro, setErro] = useState(false);
  const chave = ["mensagens-programadas", "lead", leadId] as const;
  const remover = useMutation({
    mutationFn: cancelarMensagemProgramada,
    onMutate: async (id) => {
      await cache.cancelQueries({ queryKey: chave });
      const anterior = cache.getQueryData<PaginaMensagensProgramadas>(chave);
      cache.setQueryData<PaginaMensagensProgramadas>(chave, (atual) =>
        atual
          ? { ...atual, mensagens: atual.mensagens.filter((item) => item.id !== id) }
          : atual,
      );
      return { anterior };
    },
    onError: (_erro, _id, contexto) => {
      if (contexto?.anterior) cache.setQueryData(chave, contexto.anterior);
      setErro(true);
    },
    onSuccess: () => {
      setErro(false);
      setItemParaRemover(null);
    },
    onSettled: () => cache.invalidateQueries({ queryKey: chave }),
  });
  const itens = programadas.data?.mensagens ?? [];
  return (
    <SecaoColapsavel
      icone={<CalendarClock className="size-(--tamanho-icone-interface) text-primary" />}
      titulo={titulo}
      contagem={itens.length}
    >
      <div className="space-y-2">
        {podeCriar && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="w-full"
            onClick={() => setFormulario("novo")}
          >
            <Plus className="size-[calc(var(--tamanho-icone-interface)*0.875)]" aria-hidden />
            {textos.atendimentos.painel.adicionar}
          </Button>
        )}
        {itens.length === 0 ? (
          <p className="p-2 text-center text-xs text-muted-foreground">{vazio}</p>
        ) : (
          <div className="space-y-1.5">
            {itens.map((item) => (
              <MensagemProgramadaDoPainel
                key={item.id}
                item={item}
                textos={textos}
                onEditar={podeEditarCancelar ? () => setFormulario(item) : undefined}
                onRemover={podeEditarCancelar
                  ? () => {
                      setErro(false);
                      setItemParaRemover(item);
                    }
                  : undefined}
              />
            ))}
          </div>
        )}
      </div>
      {formulario !== null && (
        (formulario === "novo" ? podeCriar : podeEditarCancelar) && (
        <FormularioMensagemProgramada
          key={formulario === "novo" ? "nova" : formulario.id}
          aberto
          leadId={leadId}
          leadNome={leadNome}
          existente={formulario === "novo" ? undefined : formulario}
          onFechar={() => setFormulario(null)}
        />
        )
      )}
      <DialogConfirmarRemocao
        aberto={Boolean(itemParaRemover) && podeEditarCancelar}
        item={itemParaRemover?.conteudo ?? ""}
        textos={textos.atendimentos.painel}
        processando={remover.isPending}
        erro={erro}
        onFechar={() => setItemParaRemover(null)}
        onConfirmar={() => itemParaRemover && remover.mutate(itemParaRemover.id)}
      />
    </SecaoColapsavel>
  );
}

function MensagemProgramadaDoPainel({
  item,
  textos,
  onEditar,
  onRemover,
}: {
  item: MensagemProgramada;
  textos: ReturnType<typeof useTextos>;
  onEditar?: () => void;
  onRemover?: () => void;
}) {
  const enviada = item.status === "ENVIADA";
  const cancelada = item.status === "CANCELADA";
  const classeDoCartao = enviada
    ? "rounded-lg border-2 border-cor-sucesso bg-cor-sucesso/10 p-2.5 shadow-sm"
    : cancelada
      ? "rounded-lg border border-border bg-muted/30 p-2.5"
      : "rounded-lg border-2 border-primary bg-primary/10 p-2.5 shadow-sm";

  return (
    <div
      data-slot="mensagem-programada"
      data-status={item.status}
      className={classeDoCartao}
    >
      <div className="flex items-start gap-2">
        {enviada && (
          <span
            data-slot="indicador-concluido"
            className="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border border-cor-sucesso bg-cor-sucesso"
            aria-hidden
          >
            <Check className="size-3 text-white" />
          </span>
        )}
        <p
          className={`text-xs font-medium ${enviada ? "text-muted-foreground line-through" : cancelada ? "text-muted-foreground" : "text-foreground"}`}
        >
          {item.conteudo}
        </p>
      </div>
      <p className="mt-1 text-[0.7rem] text-muted-foreground">
        {new Intl.DateTimeFormat("pt-BR", {
          dateStyle: "short",
          timeStyle: "short",
        }).format(new Date(item.dataEnvio))}
      </p>
      {item.status === "AGENDADA" ? (
        onEditar && onRemover && (
        <div className="mt-2 flex justify-end gap-1">
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            aria-label={`${textos.atendimentos.painel.editar} ${item.conteudo}`}
            onClick={onEditar}
          >
            <Pencil className="size-[calc(var(--tamanho-icone-interface)*0.875)]" aria-hidden />
          </Button>
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            className="text-destructive hover:text-destructive hover:bg-destructive/10 focus-visible:ring-destructive"
            aria-label={`${textos.atendimentos.painel.remover} ${item.conteudo}`}
            onClick={onRemover}
          >
            <Trash2 className="size-[calc(var(--tamanho-icone-interface)*0.875)]" aria-hidden />
          </Button>
        </div>
        )
      ) : (
        <div className="mt-2">
          <PillDeStatus tom={enviada ? "sucesso" : "neutro"}>
            {enviada
              ? textos.mensagensProgramadas.status.enviada
              : textos.mensagensProgramadas.status.cancelada}
          </PillDeStatus>
        </div>
      )}
    </div>
  );
}

function SecaoDeLembretes({
  leadId,
  leadNome,
  titulo,
  vazio,
}: {
  leadId: string;
  leadNome: string;
  titulo: string;
  vazio: string;
}) {
  const textos = useTextos();
  const cache = useQueryClient();
  const lembretes = useLembretesDoLead(leadId);
  const capacidades = useCapacidades();
  const podeCriar = capacidades.pode("lembretes.criar");
  const podeEditarExcluir = capacidades.pode("lembretes.editar_excluir");
  const itens = lembretes.data?.lembretes ?? [];
  const [formulario, setFormulario] = useState<"novo" | Lembrete | null>(null);
  const [itemParaRemover, setItemParaRemover] = useState<Lembrete | null>(null);
  const [erro, setErro] = useState(false);
  const chave = ["lembretes", "lead", leadId] as const;
  const remover = useMutation({
    mutationFn: removerLembrete,
    onMutate: async (id) => {
      await cache.cancelQueries({ queryKey: chave });
      const anterior = cache.getQueryData<PaginaLembretes>(chave);
      cache.setQueryData<PaginaLembretes>(chave, (atual) =>
        atual
          ? { ...atual, lembretes: atual.lembretes.filter((item) => item.id !== id) }
          : atual,
      );
      return { anterior };
    },
    onError: (_erro, _id, contexto) => {
      if (contexto?.anterior) cache.setQueryData(chave, contexto.anterior);
      setErro(true);
    },
    onSuccess: () => {
      setErro(false);
      setItemParaRemover(null);
    },
    onSettled: () => cache.invalidateQueries({ queryKey: chave }),
  });
  return (
    <SecaoColapsavel
      icone={<Bell className="size-(--tamanho-icone-interface) text-cor-atencao" />}
      titulo={titulo}
      contagem={itens.length}
    >
      <div className="space-y-2">
        {podeCriar && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="w-full"
            onClick={() => setFormulario("novo")}
          >
            <Plus className="size-[calc(var(--tamanho-icone-interface)*0.875)]" aria-hidden />
            {textos.atendimentos.painel.adicionar}
          </Button>
        )}
        {itens.length === 0 ? (
          <p className="p-2 text-center text-xs text-muted-foreground">{vazio}</p>
        ) : (
          <div className="space-y-1.5">
            {itens.map((item) => (
              <div
                key={item.id}
                data-slot="lembrete"
                data-status={item.status}
                className={
                  item.status === "CONCLUIDO"
                    ? "rounded-lg border-2 border-cor-sucesso bg-cor-sucesso/10 p-2.5 shadow-sm"
                    : "rounded-lg border border-border bg-muted/30 p-2.5"
                }
              >
                <div className="flex items-start gap-2">
                  {item.status === "CONCLUIDO" && (
                    <span
                      data-slot="indicador-concluido"
                      className="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border border-cor-sucesso bg-cor-sucesso"
                      aria-hidden
                    >
                      <Check className="size-3 text-white" />
                    </span>
                  )}
                  <p
                    className={`text-xs font-medium ${item.status === "CONCLUIDO" ? "text-muted-foreground line-through" : "text-foreground"}`}
                  >
                    {item.texto}
                  </p>
                </div>
                <p className="mt-1 text-[0.7rem] text-muted-foreground">
                  {new Intl.DateTimeFormat("pt-BR", {
                    dateStyle: "short",
                    timeStyle: "short",
                  }).format(new Date(item.dataHora))}
                </p>
                {item.status === "CONCLUIDO" && (
                  <div className="mt-2">
                    <PillDeStatus tom="sucesso">{textos.lembretes.status.concluido}</PillDeStatus>
                  </div>
                )}
                {podeEditarExcluir && (
                <div className="mt-2 flex justify-end gap-1">
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="ghost"
                    aria-label={`${textos.atendimentos.painel.editar} ${item.texto}`}
                    onClick={() => setFormulario(item)}
                  >
                    <Pencil className="size-[calc(var(--tamanho-icone-interface)*0.875)]" aria-hidden />
                  </Button>
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="ghost"
                    className="text-destructive hover:text-destructive hover:bg-destructive/10 focus-visible:ring-destructive"
                    aria-label={`${textos.atendimentos.painel.remover} ${item.texto}`}
                    onClick={() => {
                      setErro(false);
                      setItemParaRemover(item);
                    }}
                  >
                    <Trash2 className="size-[calc(var(--tamanho-icone-interface)*0.875)]" aria-hidden />
                  </Button>
                </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
      {formulario !== null && (
        (formulario === "novo" ? podeCriar : podeEditarExcluir) && (
        <FormularioLembrete
          key={formulario === "novo" ? "novo" : formulario.id}
          aberto
          leadId={leadId}
          leadNome={leadNome}
          existente={formulario === "novo" ? undefined : formulario}
          onFechar={() => setFormulario(null)}
        />
        )
      )}
      <DialogConfirmarRemocao
        aberto={Boolean(itemParaRemover) && podeEditarExcluir}
        item={itemParaRemover?.texto ?? ""}
        textos={textos.atendimentos.painel}
        processando={remover.isPending}
        erro={erro}
        onFechar={() => setItemParaRemover(null)}
        onConfirmar={() => itemParaRemover && remover.mutate(itemParaRemover.id)}
      />
    </SecaoColapsavel>
  );
}

function DialogConfirmarRemocao({
  aberto,
  item,
  textos,
  processando,
  erro,
  onFechar,
  onConfirmar,
}: {
  aberto: boolean;
  item: string;
  textos: ReturnType<typeof useTextos>["atendimentos"]["painel"];
  processando: boolean;
  erro: boolean;
  onFechar: () => void;
  onConfirmar: () => void;
}) {
  return (
    <Dialog open={aberto} onOpenChange={(novo) => !novo && onFechar()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{textos.remover}</DialogTitle>
          <DialogDescription>
            {textos.confirmarRemocao.replace("{item}", item)}
          </DialogDescription>
        </DialogHeader>
        {erro && <p role="alert" className="text-sm text-destructive">{textos.erroOperacao}</p>}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onFechar} disabled={processando}>
            {textos.cancelarRemocao}
          </Button>
          <Button type="button" variant="destructive" onClick={onConfirmar} disabled={processando}>
            {textos.remover}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
