"use client";

import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { MessageSquare } from "lucide-react";

import { IconeFrontendV2 } from "@/components/shell/icone-frontend-v2";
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
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { listarTemplatesWhatsApp, obterCapacidadeDoCanal } from "@/lib/atendimento/api";
import type { TemplateWhatsApp } from "@/lib/atendimento/types";
import { interpolarCorpoDoTemplate } from "@/lib/atendimento/variaveis-do-template";
import type { PedidoDeNovoContato } from "@/lib/atendimento/types";
import { useTextos } from "@/lib/config/textos-provider";

import estilosV2 from "./dialogo-novo-contato-v2.module.css";
import { chaveDoTemplate, ModalDeTemplates } from "./modal-de-templates";

type Props = {
  aberto: boolean;
  onFechar: () => void;
  onConfirmar: (pedido: PedidoDeNovoContato) => void;
  pendente?: boolean;
  erro?: string | null;
  /** E211: nome e telefone vindos de um contato compartilhado; o usuário revisa e confirma. */
  valoresIniciais?: { nome: string; telefone: string } | null;
  /** E236 §6: só a apresentação muda no V2; validações, máscara, template e pedido são os mesmos. */
  layoutV2?: boolean;
};

export function mascararTelefoneBr(valor: string): string {
  const digitos = valor.replace(/\D/g, "").slice(0, 11);
  if (digitos.length === 0) return "";
  if (digitos.length <= 2) return `(${digitos}`;
  const ddd = digitos.slice(0, 2);
  const resto = digitos.slice(2);
  if (resto.length <= 4) return `(${ddd}) ${resto}`;
  if (digitos.length <= 10) {
    return `(${ddd}) ${resto.slice(0, 4)}-${resto.slice(4)}`;
  }
  return `(${ddd}) ${resto.slice(0, 5)}-${resto.slice(5)}`;
}

export function DialogoNovoContato({
  aberto,
  onFechar,
  onConfirmar,
  pendente = false,
  erro = null,
  valoresIniciais = null,
  layoutV2 = false,
}: Props) {
  return (
    <Dialog open={aberto} onOpenChange={(valor) => !valor && onFechar()}>
      <DialogContent className={layoutV2 ? estilosV2.janela : "sm:max-w-md"} showCloseButton={!layoutV2}>
        {aberto ? (
          <FormularioNovoContato
            onFechar={onFechar}
            onConfirmar={onConfirmar}
            pendente={pendente}
            erro={erro}
            valoresIniciais={valoresIniciais}
            layoutV2={layoutV2}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function FormularioNovoContato({
  onFechar,
  onConfirmar,
  pendente,
  erro,
  valoresIniciais,
  layoutV2: v2 = false,
}: Omit<Props, "aberto">) {
  const catalogo = useTextos();
  const textos = catalogo.atendimentos.novoContato;
  const [nome, setNome] = useState(valoresIniciais?.nome ?? "");
  const [telefone, setTelefone] = useState(mascararTelefoneBr(valoresIniciais?.telefone ?? ""));
  const [primeiraMensagem, setPrimeiraMensagem] = useState("");
  const [templateSelecionado, setTemplateSelecionado] = useState<TemplateWhatsApp | null>(null);
  const [parametros, setParametros] = useState<Record<string, string[]>>({});
  const [tentouEnviar, setTentouEnviar] = useState(false);
  const [modalDeTemplateAberto, setModalDeTemplateAberto] = useState(false);
  const capacidade = useQuery({
    queryKey: ["config", "canal"],
    queryFn: obterCapacidadeDoCanal,
  });
  const exigeTemplate = capacidade.data?.exigeTemplateForaDaJanela === true;
  const templates = useQuery({
    queryKey: ["whatsapp-templates"],
    queryFn: listarTemplatesWhatsApp,
    enabled: exigeTemplate,
  });
  const temTemplateAprovado = (templates.data ?? []).some((item) => item.status === "APROVADO");

  const nomeValido = nome.trim().length > 0;
  const telefoneValido = telefone.replace(/\D/g, "").length >= 10;
  const erroNome = tentouEnviar && !nomeValido;
  const erroTelefone = tentouEnviar && !telefoneValido;

  function confirmar() {
    setTentouEnviar(true);
    if (!nomeValido || !telefoneValido || pendente) return;
    const mensagem = primeiraMensagem.trim();
    const valoresDoTemplate = templateSelecionado
      ? parametros[`${templateSelecionado.nome}:${templateSelecionado.idioma}`]
        ?? Array(templateSelecionado.quantidadeDeParametros).fill("")
      : undefined;
    if (exigeTemplate && templateSelecionado && valoresDoTemplate?.some((valor) => valor.trim() === "")) {
      return;
    }
    onConfirmar({
      nome: nome.trim(),
      telefone,
      ...(exigeTemplate && templateSelecionado
        ? {
            template: {
              nome: templateSelecionado.nome,
              idioma: templateSelecionado.idioma,
              parametros: valoresDoTemplate ?? [],
              corpoRenderizado: interpolarCorpoDoTemplate(
                templateSelecionado.corpo,
                valoresDoTemplate ?? [],
              ),
            },
          }
        : !exigeTemplate && mensagem
          ? { primeiraMensagem: mensagem }
          : {}),
    });
  }

  return (
    <>
      <DialogHeader className={v2 ? estilosV2.cabecalho : undefined}>
        <div className={v2 ? "contents" : "flex items-start gap-3 pr-6"}>
          <div className={v2 ? estilosV2.icone : "flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary"}>
            {v2
              ? <IconeFrontendV2 nome="chat-new-line" />
              : <MessageSquare className="size-[calc(var(--tamanho-icone-interface)*1.25)]" aria-hidden />}
          </div>
          <div className={v2 ? estilosV2.titulos : "space-y-1"}>
            <DialogTitle>{textos.titulo}</DialogTitle>
            <DialogDescription>{textos.descricao}</DialogDescription>
          </div>
          {v2 && (
            <DialogClose className={estilosV2.fechar} aria-label={textos.fechar} title={textos.fechar}>
              <IconeFrontendV2 nome="close-line" />
            </DialogClose>
          )}
        </div>
      </DialogHeader>

      <div className={v2 ? estilosV2.corpo : "space-y-3"}>
        <CamposLadoALado v2={v2}>
        <div className={v2 ? estilosV2.campo : "space-y-1.5"}>
          <Label htmlFor="novo-contato-nome">{textos.nome}</Label>
          <Input
            id="novo-contato-nome"
            value={nome}
            onChange={(evento) => setNome(evento.target.value)}
            placeholder={textos.nomePlaceholder}
            autoComplete="name"
            required
            aria-invalid={erroNome}
            aria-describedby={erroNome ? "novo-contato-nome-erro" : undefined}
          />
          {erroNome && (
            <p id="novo-contato-nome-erro" className="text-sm text-destructive">
              {textos.nomeObrigatorio}
            </p>
          )}
        </div>
        <div className={v2 ? `${estilosV2.campo} ${estilosV2.campoTelefone}` : "space-y-1.5"}>
          <Label htmlFor="novo-contato-telefone">{v2 ? textos.whatsapp : textos.telefone}</Label>
          <Input
            id="novo-contato-telefone"
            value={telefone}
            onChange={(evento) => setTelefone(mascararTelefoneBr(evento.target.value))}
            placeholder={textos.telefonePlaceholder}
            inputMode="tel"
            autoComplete="tel"
            required
            aria-invalid={erroTelefone}
            aria-describedby={erroTelefone ? "novo-contato-telefone-erro" : undefined}
          />
          {erroTelefone && (
            <p id="novo-contato-telefone-erro" className="text-sm text-destructive">
              {textos.telefoneObrigatorio}
            </p>
          )}
        </div>
        </CamposLadoALado>
        <div className={v2 ? estilosV2.campo : "space-y-1.5"}>
          {exigeTemplate ? (
            <Label>{textos.primeiraMensagem}</Label>
          ) : (
            <Label htmlFor="novo-contato-mensagem">{textos.primeiraMensagem}</Label>
          )}
          {capacidade.isPending ? (
            <p className="text-sm text-muted-foreground" role="status">
              {catalogo.atendimentos.composer.templatesCarregando}
            </p>
          ) : capacidade.isError ? (
            <p className="text-sm text-destructive" role="alert">
              {catalogo.atendimentos.composer.templatesErro}
            </p>
          ) : exigeTemplate ? (
            templates.isLoading ? (
              <p className="text-sm text-muted-foreground" role="status">
                {catalogo.atendimentos.composer.templatesCarregando}
              </p>
            ) : templates.isError ? (
              <p className="text-sm text-destructive" role="alert">
                {catalogo.atendimentos.composer.templatesErro}
              </p>
            ) : temTemplateAprovado ? (
              <>
                {templateSelecionado && (
                  <p className="text-sm text-foreground">{templateSelecionado.nome}</p>
                )}
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setModalDeTemplateAberto(true)}
                >
                  {catalogo.atendimentos.composer.escolherTemplate}
                </Button>
                <ModalDeTemplates
                  aberto={modalDeTemplateAberto}
                  onAbertoChange={setModalDeTemplateAberto}
                  textos={catalogo.atendimentos.composer}
                  rotulosDeCategoria={catalogo.templatesWhatsApp.categorias}
                  rotulosDeStatus={catalogo.templatesWhatsApp.status}
                  templates={templates}
                  parametros={parametros}
                  onParametros={(chave, valores) =>
                    setParametros((atual) => ({ ...atual, [chave]: valores }))
                  }
                  onTemplateExcluido={() => setTemplateSelecionado(null)}
                  enviando={Boolean(pendente)}
                  templateSelecionado={
                    templateSelecionado ? chaveDoTemplate(templateSelecionado) : null
                  }
                  rotuloAcao={catalogo.atendimentos.composer.escolherTemplate}
                  onEnviar={(template, valores) => {
                    setParametros((atual) => ({
                      ...atual,
                      [chaveDoTemplate(template)]: valores,
                    }));
                    setTemplateSelecionado(template);
                    setModalDeTemplateAberto(false);
                  }}
                />
              </>
            ) : (
              <p className="text-sm text-muted-foreground">
                {catalogo.atendimentos.composer.semTemplates}
              </p>
            )
          ) : (
            <>
              <Textarea
                id="novo-contato-mensagem"
                value={primeiraMensagem}
                onChange={(evento) => setPrimeiraMensagem(evento.target.value)}
                placeholder={textos.primeiraMensagemPlaceholder}
              />
              {v2 ? (
                <div className={estilosV2.aviso}>
                  <IconeFrontendV2 nome="information-line" />
                  <p>{textos.avisoTemplate}</p>
                </div>
              ) : (
                <div className="rounded-xl border border-primary/20 bg-primary/10 p-3">
                  <p className="text-sm text-foreground">{textos.avisoTemplate}</p>
                </div>
              )}
            </>
          )}
        </div>
        {erro && (
          <p role="alert" className="text-sm text-destructive">
            {erro}
          </p>
        )}
      </div>

      <DialogFooter className={v2 ? estilosV2.rodape : undefined}>
        <Button type="button" variant="outline" onClick={onFechar} disabled={pendente}>
          {textos.cancelar}
        </Button>
        <Button type="button" onClick={confirmar} disabled={pendente}>
          {v2
            ? <IconeFrontendV2 nome="send-plane-2-fill" />
            : <MessageSquare className="size-(--tamanho-icone-interface)" aria-hidden />}
          {textos.confirmar}
        </Button>
      </DialogFooter>
    </>
  );
}

/** No V2 nome e WhatsApp ficam na mesma linha; no V1 a pilha continua a mesma, sem elemento extra. */
function CamposLadoALado({ v2, children }: { v2: boolean; children: ReactNode }) {
  return v2 ? <div className={estilosV2.campos}>{children}</div> : <>{children}</>;
}
