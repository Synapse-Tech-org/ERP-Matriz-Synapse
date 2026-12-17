"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import { Pencil } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ErroDeApi } from "@/lib/api/errors";
import { useTextos } from "@/lib/config/textos-provider";

export type ControleDoCampo = {
  id: string;
  valor: string;
  onChange: (valor: string) => void;
  invalido: boolean;
  desabilitado: boolean;
};

type Props = {
  rotulo: string;
  permitido: boolean;
  /** Rascunho com que o diálogo abre. */
  valorInicial: string;
  pendente: boolean;
  obrigatorio?: boolean;
  /** Mensagem de erro, ou `null` quando pode gravar. */
  validar?: (rascunho: string) => string | null;
  gravar: (rascunho: string, retorno: { onSuccess: () => void; onError: (falha: unknown) => void }) => void;
  campo: (controle: ControleDoCampo) => ReactNode;
};

/** Lápis → diálogo → salvar/cancelar. Enter envia o formulário e Esc fecha, como no editor de telefone. */
export function EditorDeCampo({
  rotulo,
  permitido,
  valorInicial,
  pendente,
  obrigatorio,
  validar,
  gravar,
  campo,
}: Props) {
  const textos = useTextos().painelLead.editores;
  const id = useId();
  const [rascunho, setRascunho] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const enviando = useRef(false);
  const titulo = textos.editar.replace("{campo}", rotulo);

  if (!permitido) return null;

  function fechar() {
    if (pendente) return;
    setRascunho(null);
  }

  function mensagemDaFalha(falha: unknown): string {
    if (!(falha instanceof ErroDeApi)) return textos.erroSalvar;
    if (falha.problema?.codigo === "CPF_INVALIDO") return textos.cpfInvalido;
    if (falha.problema?.codigo === "EMAIL_INVALIDO") return textos.emailInvalido;
    if (falha.status === 403) return textos.semPermissao;
    if (falha.status === 404) return textos.naoEncontrado;
    return falha.status === 400 && falha.problema?.detail ? falha.problema.detail : textos.erroSalvar;
  }

  function confirmar(evento: React.FormEvent) {
    evento.preventDefault();
    evento.stopPropagation();
    if (rascunho === null || enviando.current || pendente) return;
    const vazio = !rascunho.trim();
    const problema = obrigatorio && vazio ? textos.preenchimentoObrigatorio : (validar?.(rascunho) ?? null);
    setErro(problema);
    if (problema) return;
    enviando.current = true;
    gravar(rascunho.trim(), {
      onSuccess: () => {
        enviando.current = false;
        setRascunho(null);
      },
      onError: (falha) => {
        enviando.current = false;
        setErro(mensagemDaFalha(falha));
      },
    });
  }

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        className="size-7 shrink-0 text-muted-foreground hover:text-foreground"
        aria-label={titulo}
        title={titulo}
        onClick={() => {
          setErro(null);
          setRascunho(valorInicial);
        }}
      >
        <Pencil className="size-(--tamanho-icone-interface)" aria-hidden />
      </Button>
      <Dialog open={rascunho !== null} onOpenChange={(aberto) => !aberto && fechar()}>
        <DialogContent showCloseButton={false} className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{titulo}</DialogTitle>
          </DialogHeader>
          <form className="space-y-4" noValidate onSubmit={confirmar}>
            <div className="space-y-2">
              <label htmlFor={id} className="flex items-center justify-between gap-2 text-sm font-medium text-foreground">
                <span>{rotulo}</span>
                {obrigatorio && <span className="text-xs font-normal text-muted-foreground">{textos.campoObrigatorio}</span>}
              </label>
              {campo({
                id,
                valor: rascunho ?? "",
                invalido: erro !== null,
                desabilitado: pendente,
                onChange: (valor) => {
                  setErro(null);
                  setRascunho(valor);
                },
              })}
              {erro && (
                <p role="alert" className="text-sm text-destructive">
                  {erro}
                </p>
              )}
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" disabled={pendente} onClick={fechar}>
                {textos.cancelar}
              </Button>
              <Button type="submit" disabled={pendente}>
                {pendente ? textos.salvando : textos.salvar}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
