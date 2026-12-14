"use client";

import Link from "next/link";
import { useId, type ReactNode } from "react";

import { preencher } from "@/components/gestao/apoio";
import { Button } from "@/components/ui/button";
import type { MotivoInvalido } from "@/lib/automacao/conteudo-faq";
import { useTextos } from "@/lib/config/textos-provider";

import estilos from "../automacao-v2.module.css";

export const ROTA_CONFIGURACOES_GERAIS = "/gestao?aba=geral";

export function Cartao({ titulo, descricao, acao, children }: {
  titulo: string;
  descricao?: string;
  acao?: ReactNode;
  children?: ReactNode;
}) {
  const id = useId();
  return (
    <section className={estilos.cartao} aria-labelledby={id}>
      <div className={estilos.cartaoCabecalho}>
        <div>
          <h2 id={id}>{titulo}</h2>
          {descricao && <p>{descricao}</p>}
        </div>
        {acao}
      </div>
      {children}
    </section>
  );
}

export function Vazio({ titulo, texto, children }: { titulo?: string; texto: string; children?: ReactNode }) {
  return (
    <div className={estilos.vazio}>
      {titulo && <h2>{titulo}</h2>}
      <p>{texto}</p>
      {children}
    </div>
  );
}

export function LinkDeConfiguracoesGerais() {
  const t = useTextos().automacao.v2.comum;
  return <Link href={ROTA_CONFIGURACOES_GERAIS} className={estilos.link}>{t.alterarEmConfiguracoesGerais}</Link>;
}

/** Valor gravado que a automação não consegue ler: nada é sobrescrito sem o usuário decidir. */
export function ConteudoInvalido({ motivo, posicao, onAbrirAvancado }: {
  motivo: MotivoInvalido | "formato";
  posicao?: number;
  onAbrirAvancado?: () => void;
}) {
  const t = useTextos().automacao.v2.comum;
  return (
    <div role="alert" className={estilos.alerta}>
      <strong>{t.conteudoInvalidoTitulo}</strong>
      <p>{preencher(t.motivos[motivo], { posicao: (posicao ?? 0) + 1 })}</p>
      <p>{t.conteudoInvalidoDescricao}</p>
      {onAbrirAvancado
        ? <Button type="button" variant="outline" size="sm" onClick={onAbrirAvancado}>{t.abrirAvancado}</Button>
        : <p>{t.pecaAoAdministrador}</p>}
    </div>
  );
}
