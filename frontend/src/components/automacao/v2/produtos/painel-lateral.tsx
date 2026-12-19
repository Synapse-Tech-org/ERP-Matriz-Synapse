"use client";

import type { ReactNode } from "react";
import { XIcon } from "lucide-react";

import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useTextos } from "@/lib/config/textos-provider";

import estilos from "./produtos.module.css";

/** Dialog do Base UI como painel à direita; ocupa a tela inteira no celular (§7). */
export function PainelLateral({ aberto, onFechar, titulo, descricao, largo = false, rodape, children }: {
  aberto: boolean;
  onFechar: () => void;
  titulo: string;
  descricao?: string;
  largo?: boolean;
  rodape?: ReactNode;
  children: ReactNode;
}) {
  const t = useTextos().automacao.v2.produtos;
  return (
    <Dialog open={aberto} onOpenChange={(proximo) => !proximo && onFechar()}>
      <DialogContent showCloseButton={false} className={estilos.painel} data-largo={largo}>
        <header className={estilos.painelTopo}>
          <div>
            <DialogTitle render={<h2 />}>{titulo}</DialogTitle>
            {descricao && <DialogDescription>{descricao}</DialogDescription>}
          </div>
          <DialogClose className={estilos.fechar} aria-label={t.fechar}>
            <XIcon aria-hidden />
          </DialogClose>
        </header>
        <div className={estilos.painelCorpo}>{children}</div>
        {rodape && <footer className={estilos.painelRodape}>{rodape}</footer>}
      </DialogContent>
    </Dialog>
  );
}
