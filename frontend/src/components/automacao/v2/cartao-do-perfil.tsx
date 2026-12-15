"use client";

import { useId, type ReactNode } from "react";

import { preencher } from "@/components/gestao/apoio";
import { IconeFrontendV2 } from "@/components/shell/icone-frontend-v2";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { TAMANHOS_DE_RESPOSTA, TONS_DE_VOZ } from "@/lib/automacao/opcoes-da-ia";
import { destinoDaChave } from "@/lib/automacao/mapa-de-chaves";
import type { ParametroAutomacao } from "@/lib/automacao/types";
import { useTextos } from "@/lib/config/textos-provider";

import { Cartao } from "./cartao";
import { ControleSegmentado } from "./controle-segmentado";
import estilos from "./personalidade.module.css";
import type { Rascunhos } from "./use-rascunhos";

const CHAVES = {
  nome: "ia.perfil.nome",
  tom: "ia.perfil.tom",
  tamanho: "ia.perfil.tamanho",
  instrucoes: "ia.perfil.instrucoes",
} as const;

/** A partir daqui o contador muda de cor. */
const PROPORCAO_DE_AVISO = 0.9;

interface Props {
  parametros: ParametroAutomacao[];
  rascunhos: Rascunhos;
  podeEditar: boolean;
  onAbrirBase: () => void;
}

/** Quem é a assistente. Campo vazio não apaga nada: a automação segue com o valor do painel dela. */
export function CartaoDoPerfil({ parametros, rascunhos, podeEditar, onAbrirBase }: Props) {
  const t = useTextos().automacao.v2.personalidade;
  const id = useId();
  const campo = (chave: string) => {
    const parametro = parametros.find((p) => p.chave === chave);
    return {
      valor: parametro ? rascunhos.valorDe(parametro) : "",
      erro: parametro ? rascunhos.erroDe(parametro) : null,
      limite: Math.max(destinoDaChave(chave).max ?? 0, parametro?.valor.length ?? 0),
      desabilitado: !parametro || !podeEditar || rascunhos.salvando,
      editar: (valor: string) => rascunhos.editar(chave, valor),
    };
  };
  const nome = campo(CHAVES.nome);
  const tom = campo(CHAVES.tom);
  const tamanho = campo(CHAVES.tamanho);
  const instrucoes = campo(CHAVES.instrucoes);
  const semChaves = !parametros.some((p) => destinoDaChave(p.chave).grupo === "perfil");
  const quase = instrucoes.valor.length >= instrucoes.limite * PROPORCAO_DE_AVISO;

  return (
    <Cartao assunto="perfil" titulo={t.titulo} descricao={t.descricao}>
      <div className={estilos.perfil}>
        <Campo id={`${id}-nome`} rotulo={t.nome} erro={nome.erro}>
          <Input
            id={`${id}-nome`}
            value={nome.valor}
            maxLength={nome.limite}
            placeholder={t.nomeExemplo}
            disabled={nome.desabilitado}
            aria-describedby={`${id}-vazio`}
            onChange={(evento) => nome.editar(evento.target.value)}
          />
        </Campo>
        <Escolha campo={tom} rotulo={t.tom} opcoes={TONS_DE_VOZ.map(({ valor, texto }) => ({ valor, rotulo: t.tons[texto] }))} />
        <Escolha campo={tamanho} rotulo={t.tamanho} opcoes={TAMANHOS_DE_RESPOSTA.map(({ valor, texto }) => ({ valor, rotulo: t.tamanhos[texto] }))} />
      </div>
      <div className={estilos.instrucoes}>
        <Campo id={`${id}-instrucoes`} rotulo={t.instrucoes} erro={instrucoes.erro}>
          <Textarea
            id={`${id}-instrucoes`}
            rows={11}
            value={instrucoes.valor}
            maxLength={instrucoes.limite}
            placeholder={t.instrucoesExemplo}
            disabled={instrucoes.desabilitado}
            aria-describedby={`${id}-dica ${id}-contador`}
            onChange={(evento) => instrucoes.editar(evento.target.value)}
          />
        </Campo>
      </div>
      <div className={estilos.dica}>
        <p id={`${id}-dica`}>
          <IconeFrontendV2 nome="lightbulb-line" />
          <span>{t.dica} <button type="button" onClick={onAbrirBase}>{t.base}</button></span>
        </p>
        <span id={`${id}-contador`} data-quase={quase}>
          {preencher(t.contador, {
            atual: instrucoes.valor.length.toLocaleString("pt-BR"), maximo: instrucoes.limite.toLocaleString("pt-BR"),
          })}
        </span>
      </div>
      <p id={`${id}-vazio`} className={estilos.vazio}>{semChaves ? t.semChaves : t.vazio}</p>
    </Cartao>
  );
}

function Campo({ id, rotulo, erro, children }: { id: string; rotulo: string; erro: string | null; children: ReactNode }) {
  return (
    <div className={estilos.campo}>
      <label htmlFor={id}>{rotulo}</label>
      {children}
      {erro && <p role="alert">{erro}</p>}
    </div>
  );
}

function Escolha({ campo, rotulo, opcoes }: {
  campo: { valor: string; erro: string | null; desabilitado: boolean; editar: (valor: string) => void };
  rotulo: string;
  opcoes: readonly { valor: string; rotulo: string }[];
}) {
  const t = useTextos().automacao.v2.personalidade;
  const id = useId();
  return (
    <div className={estilos.campo}>
      <div className={estilos.rotuloComAcao}>
        <span id={id}>{rotulo}</span>
        {campo.valor !== "" && !campo.desabilitado && (
          <button type="button" aria-label={preencher(t.limparCampo, { campo: rotulo })} onClick={() => campo.editar("")}>{t.limpar}</button>
        )}
      </div>
      <ControleSegmentado rotuladoPor={id} opcoes={opcoes} valor={campo.valor} desabilitado={campo.desabilitado} onEscolher={campo.editar} />
      {campo.erro && <p role="alert">{campo.erro}</p>}
    </div>
  );
}
