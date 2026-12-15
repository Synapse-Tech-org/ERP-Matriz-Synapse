"use client";

import Link from "next/link";
import { useId, type ReactNode } from "react";

import { preencher } from "@/components/gestao/apoio";
import { Button } from "@/components/ui/button";
import type { MotivoInvalido } from "@/lib/automacao/conteudo-faq";
import { useTextos } from "@/lib/config/textos-provider";

import estilos from "../automacao-v2.module.css";
import elementos from "./elementos.module.css";
import { IDENTIDADE_DO_ASSUNTO, type AssuntoDaAutomacao } from "./identidade";
import { SeloDeAssunto } from "./selo-de-assunto";

export const ROTA_CONFIGURACOES_GERAIS = "/gestao?aba=geral";

export function Cartao({ assunto, titulo, descricao, selo, acao, id: idExterno, children }: {
  /** Decide o ícone e a cor do cartão (`identidade.ts`). */
  assunto: AssuntoDaAutomacao;
  titulo: string;
  descricao?: string;
  /** Contagem ao lado do título. */
  selo?: string;
  acao?: ReactNode;
  id?: string;
  children?: ReactNode;
}) {
  const idInterno = useId();
  const id = idExterno ?? idInterno;
  return (
    <section className={`${elementos.tom} ${estilos.cartao}`} data-tom={IDENTIDADE_DO_ASSUNTO[assunto].tom} aria-labelledby={id}>
      <div className={estilos.cartaoCabecalho}>
        <SeloDeAssunto assunto={assunto} />
        <div className={estilos.cartaoTitulo}>
          <div>
            <h2 id={id}>{titulo}</h2>
            {selo && <span className={estilos.contagemDoCartao}>{selo}</span>}
          </div>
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
