"use client";

import { useId, type ReactNode } from "react";

import { preencher } from "@/components/gestao/apoio";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useAuthStore } from "@/lib/auth/auth-store";
import { destinoDaChave, parametrosDoGrupo, type GrupoDeCartao } from "@/lib/automacao/mapa-de-chaves";
import type { ParametroAutomacao } from "@/lib/automacao/types";
import { useAtualizarParametroAutomacao } from "@/lib/automacao/use-automacao";
import { useTextos } from "@/lib/config/textos-provider";

import estilos from "../automacao-v2.module.css";
import { Cartao, LinkDeConfiguracoesGerais } from "./cartao";
import { useAutomacaoV2 } from "./contexto";
import { useRascunhos } from "./use-rascunhos";
import { ehNumerico, limitesDe } from "./valor-do-parametro";

/** Teto de um corpo de texto do WhatsApp; vale para os textos longos sem limite próprio. */
const LIMITE_TEXTO_LONGO = 4096;
const EDITORES_EM_LINHA = new Set(["generico", "texto-longo", "leitura"]);

/** `unidade` só quando a tela mostra algo diferente da unidade gravada no parâmetro. */
type TextoDaChave = { rotulo: string; ajuda: string; unidade?: string };

export function useTextoDaChave(): (chave: string) => TextoDaChave {
  const chaves = useTextos().automacao.v2.chaves as Record<string, TextoDaChave | undefined>;
  return (chave) => chaves[chave] ?? { rotulo: chave, ajuda: "" };
}

/** O nome técnico da chave só aparece aqui, recolhido e só para administrador. */
export function DetalhesTecnicos({ chaves }: { chaves: readonly string[] }) {
  const titulo = useTextos().automacao.v2.comum.detalhesTecnicos;
  const textoDe = useTextoDaChave();
  const administrador = useAuthStore((estado) => estado.papel) === "ADMINISTRADOR";
  if (!administrador || chaves.length === 0) return null;
  return (
    <details className={estilos.detalhes}>
      <summary>{titulo}</summary>
      <ul>
        {chaves.map((chave) => (
          <li key={chave}>
            {textoDe(chave).rotulo !== chave && <span>{textoDe(chave).rotulo}: </span>}
            <code>{chave}</code>
          </li>
        ))}
      </ul>
    </details>
  );
}

export function CartaoDeAjustes({ grupo, parametros, podeEditar, children }: {
  grupo: GrupoDeCartao;
  parametros: ParametroAutomacao[];
  podeEditar: boolean;
  /** Editor próprio do grupo (expediente, fora do expediente). */
  children?: ReactNode;
}) {
  const textos = useTextos().automacao.v2;
  const comum = textos.comum;
  const doGrupo = parametrosDoGrupo(parametros, grupo);
  const emLinha = doGrupo.filter((p) => EDITORES_EM_LINHA.has(destinoDaChave(p.chave).editor));
  const editaveis = emLinha.filter((p) => p.tipo !== "BOOLEAN" && destinoDaChave(p.chave).editor !== "leitura");
  const temLeitura = emLinha.some((p) => destinoDaChave(p.chave).editor === "leitura");
  const rascunhos = useRascunhos(editaveis);

  if (doGrupo.length === 0 && !children) return null;

  const { titulo, descricao } = textos.grupos[grupo];

  return (
    <Cartao assunto={grupo} titulo={titulo} descricao={descricao} acao={temLeitura ? <LinkDeConfiguracoesGerais /> : undefined}>
      {emLinha.map((parametro) => {
        if (destinoDaChave(parametro.chave).editor === "leitura") {
          return <AjusteDeLeitura key={parametro.chave} parametro={parametro} />;
        }
        if (parametro.tipo === "BOOLEAN") {
          return <AjusteBooleano key={parametro.chave} parametro={parametro} podeEditar={podeEditar} />;
        }
        return (
          <AjusteEditavel
            key={parametro.chave}
            parametro={parametro}
            valor={rascunhos.valorDe(parametro)}
            desabilitado={!podeEditar || rascunhos.salvando}
            erro={rascunhos.erroDe(parametro)}
            onChange={(valor) => rascunhos.editar(parametro.chave, valor)}
          />
        );
      })}
      {children}
      {podeEditar && editaveis.length > 0 && (
        <div className={estilos.rodape}>
          <span role="status">{rascunhos.salvo ? comum.salvo : ""}</span>
          <Button type="button" size="sm" disabled={!rascunhos.sujo || rascunhos.invalido || rascunhos.salvando} onClick={() => void rascunhos.salvar()}>
            {rascunhos.salvando ? comum.salvando : comum.salvar}
          </Button>
        </div>
      )}
      <DetalhesTecnicos chaves={doGrupo.map((p) => p.chave)} />
    </Cartao>
  );
}

/** Interruptor: grava na hora. */
export function AjusteBooleano({ parametro, podeEditar, textos }: {
  parametro: ParametroAutomacao;
  podeEditar: boolean;
  /** Troca o rótulo do catálogo quando o contexto pede outra pergunta. */
  textos?: { rotulo: string; ajuda: string };
}) {
  const comum = useTextos().automacao.v2.comum;
  const doCatalogo = useTextoDaChave()(parametro.chave);
  const { rotulo, ajuda } = textos ?? doCatalogo;
  const atualizar = useAtualizarParametroAutomacao();
  const { avisarErro } = useAutomacaoV2();
  const id = useId();
  return (
    <div className={estilos.ajuste}>
      <div className={estilos.ajusteTexto}>
        <span id={`${id}-rotulo`} className={estilos.ajusteRotulo}>{rotulo}</span>
        <p id={`${id}-ajuda`}>{ajuda}</p>
        {atualizar.isError && <p role="alert" className={estilos.erro}>{comum.erroSalvar}</p>}
      </div>
      <Switch
        aria-labelledby={`${id}-rotulo`}
        aria-describedby={`${id}-ajuda`}
        checked={parametro.valor === "true"}
        disabled={!podeEditar || atualizar.isPending}
        onCheckedChange={(ligado) => atualizar.mutate(
          { chave: parametro.chave, valor: String(ligado) },
          { onError: () => avisarErro(comum.erroSalvar) },
        )}
      />
    </div>
  );
}

function AjusteEditavel({ parametro, valor, desabilitado, erro, onChange }: {
  parametro: ParametroAutomacao;
  valor: string;
  desabilitado: boolean;
  erro: string | null;
  onChange: (valor: string) => void;
}) {
  const comum = useTextos().automacao.v2.comum;
  const { rotulo, ajuda, unidade: unidadeDaTela } = useTextoDaChave()(parametro.chave);
  const id = useId();
  const longo = destinoDaChave(parametro.chave).editor === "texto-longo";
  const numerico = ehNumerico(parametro);
  const { min, max, unidade: unidadeDoParametro } = limitesDe(parametro);
  const unidade = unidadeDaTela ?? unidadeDoParametro;
  const limiteDoTexto = numerico ? undefined : max ?? (longo ? LIMITE_TEXTO_LONGO : undefined);
  // Valor já gravado acima do limite continua editável, sem ser cortado pelo navegador.
  const maximoDeCaracteres = limiteDoTexto && Math.max(limiteDoTexto, parametro.valor.length);
  const comuns = {
    id,
    value: valor,
    disabled: desabilitado,
    "aria-invalid": erro !== null,
    "aria-describedby": erro ? `${id}-ajuda ${id}-erro` : `${id}-ajuda`,
  };
  return (
    <div className={longo ? estilos.ajusteEmpilhado : estilos.ajuste}>
      <div className={estilos.ajusteTexto}>
        <label htmlFor={id} className={estilos.ajusteRotulo}>{rotulo}</label>
        <p id={`${id}-ajuda`}>{ajuda}</p>
      </div>
      <div className={estilos.campo}>
        <div className={estilos.campoLinha}>
          {longo ? (
            <Textarea {...comuns} rows={3} maxLength={maximoDeCaracteres} onChange={(evento) => onChange(evento.target.value)} />
          ) : (
            <Input
              {...comuns}
              type={numerico ? "number" : "text"}
              inputMode={parametro.tipo === "INT" ? "numeric" : parametro.tipo === "DECIMAL" ? "decimal" : undefined}
              step={parametro.tipo === "DECIMAL" ? "any" : numerico ? "1" : undefined}
              min={numerico ? min : undefined}
              max={numerico ? max : undefined}
              maxLength={maximoDeCaracteres}
              className={numerico ? "w-28" : "w-full"}
              onChange={(evento) => onChange(evento.target.value)}
            />
          )}
          {numerico && unidade && <span className={estilos.unidade}>{unidade}</span>}
        </div>
        {maximoDeCaracteres !== undefined && (
          <span className={estilos.contador}>{preencher(comum.contador, { atual: valor.length, maximo: maximoDeCaracteres })}</span>
        )}
        {erro && <p id={`${id}-erro`} role="alert" className={estilos.erro}>{erro}</p>}
      </div>
    </div>
  );
}

/** Chave editada em outra tela: aqui só leitura. */
function AjusteDeLeitura({ parametro }: { parametro: ParametroAutomacao }) {
  const comum = useTextos().automacao.v2.comum;
  const { rotulo, ajuda } = useTextoDaChave()(parametro.chave);
  const { unidade } = limitesDe(parametro);
  const exibido = parametro.tipo === "BOOLEAN"
    ? parametro.valor === "true" ? comum.ligado : comum.desligado
    : parametro.valor.trim()
      ? [parametro.valor, unidade].filter(Boolean).join(" ")
      : comum.semValor;
  return (
    <div className={estilos.ajuste}>
      <div className={estilos.ajusteTexto}>
        <span className={estilos.ajusteRotulo}>{rotulo}</span>
        <p>{ajuda}</p>
      </div>
      <span className={estilos.valorDeLeitura}>{exibido}</span>
    </div>
  );
}
