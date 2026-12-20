"use client";

import { useRef, useState } from "react";
import { Upload } from "lucide-react";

import estilos from "./produtos.module.css";

/** Arrastar e soltar um arquivo, com o botão de escolher como alternativa para teclado e toque. */
export function AreaDeSoltar({ titulo, ou, botao, formatos, aceitar, desabilitado = false, onArquivo }: {
  titulo: string;
  ou: string;
  botao: string;
  formatos: string;
  aceitar: string;
  desabilitado?: boolean;
  onArquivo: (arquivo: File) => void;
}) {
  const entrada = useRef<HTMLInputElement>(null);
  const [sobre, setSobre] = useState(false);
  return (
    <div
      className={estilos.soltar}
      data-sobre={sobre}
      onDragOver={(evento) => {
        if (desabilitado) return;
        evento.preventDefault();
        setSobre(true);
      }}
      onDragLeave={() => setSobre(false)}
      onDrop={(evento) => {
        evento.preventDefault();
        setSobre(false);
        const arquivo = evento.dataTransfer.files[0];
        if (arquivo && !desabilitado) onArquivo(arquivo);
      }}
    >
      <Upload aria-hidden />
      <strong>{titulo}</strong>
      <span>{ou}</span>
      <button type="button" className={estilos.botao} disabled={desabilitado} onClick={() => entrada.current?.click()}>{botao}</button>
      <span>{formatos}</span>
      <input ref={entrada} type="file" accept={aceitar} tabIndex={-1} aria-hidden="true" aria-label={botao} disabled={desabilitado}
        onChange={(evento) => {
          const arquivo = evento.target.files?.[0];
          evento.target.value = "";
          if (arquivo) onArquivo(arquivo);
        }} />
    </div>
  );
}
