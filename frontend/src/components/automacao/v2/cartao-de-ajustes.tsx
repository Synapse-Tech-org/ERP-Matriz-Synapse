"use client";

import { useId, useState, type ReactNode } from "react";

import { preencher } from "@/components/gestao/apoio";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useAuthStore } from "@/lib/auth/auth-store";
import { destinoDaChave, parametrosDoGrupo, type GrupoDeChaves } from "@/lib/automacao/mapa-de-chaves";
import type { ParametroAutomacao } from "@/lib/automacao/types";
import { useAtualizarParametroAutomacao } from "@/lib/automacao/use-automacao";
import type { TextosAutomacaoV2 } from "@/lib/config/textos-automacao-v2.padrao";
import { useTextos } from "@/lib/config/textos-provider";

import estilos from "../automacao-v2.module.css";
import { Cartao, LinkDeConfiguracoesGerais } from "./cartao";
import { useAlteracaoPendente, useAutomacaoV2 } from "./contexto";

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

export function limitesDe(parametro: ParametroAutomacao) {
  const destino = destinoDaChave(parametro.chave);
  return {
    min: parametro.valorMin ?? destino.min,
    max: parametro.valorMax ?? destino.max,
    unidade: parametro.unidade ?? destino.unidade,
  };
}

/** Mesmas recusas do CRM (vazio, tipo e faixa), mostradas no campo antes de enviar. */
export function erroDoValor(parametro: ParametroAutomacao, valor: string, t: TextosAutomacaoV2["comum"]): string | null {
  const limpo = valor.trim();
  if (!limpo) return t.valorObrigatorio;
  if (parametro.tipo !== "INT" && parametro.tipo !== "DECIMAL") return null;
  if (parametro.tipo === "INT" && !/^-?\d+$/.test(limpo)) return t.erroNumero;
  const numero = Number(limpo);
  if (!Number.isFinite(numero)) return t.erroDecimal;
  const { min, max } = limitesDe(parametro);
  if ((min != null && numero < min) || (max != null && numero > max)) {
    if (min != null && max != null) return preencher(t.erroFaixa, { min, max });
    return min != null ? preencher(t.erroMinimo, { min }) : preencher(t.erroMaximo, { max: max! });
  }
  return null;
}

export function CartaoDeAjustes({ grupo, parametros, podeEditar, antes, children }: {
  grupo: GrupoDeChaves;
  parametros: ParametroAutomacao[];
  podeEditar: boolean;
  /** Conteúdo antes dos ajustes do grupo (ex.: o resumo automático, que tem rota própria). */
  antes?: ReactNode;
  /** Editor próprio do grupo (expediente, fora do expediente). */
  children?: ReactNode;
}) {
  const textos = useTextos().automacao.v2;
  const comum = textos.comum;
  const atualizar = useAtualizarParametroAutomacao();
  const { avisarErro } = useAutomacaoV2();
  const [rascunhos, setRascunhos] = useState<Record<string, string>>({});
  const [falhas, setFalhas] = useState<ReadonlySet<string>>(new Set());
  const [salvando, setSalvando] = useState(false);
  const [salvo, setSalvo] = useState(false);

  const doGrupo = parametrosDoGrupo(parametros, grupo);
  const emLinha = doGrupo.filter((p) => EDITORES_EM_LINHA.has(destinoDaChave(p.chave).editor));
  const editaveis = emLinha.filter((p) => p.tipo !== "BOOLEAN" && destinoDaChave(p.chave).editor !== "leitura");
  const pendentes = editaveis.filter((p) => rascunhos[p.chave] !== undefined && rascunhos[p.chave] !== p.valor);
  const temInvalido = pendentes.some((p) => erroDoValor(p, rascunhos[p.chave], comum) !== null);
  const temLeitura = emLinha.some((p) => destinoDaChave(p.chave).editor === "leitura");
  useAlteracaoPendente(pendentes.length > 0);

  if (doGrupo.length === 0 && !antes && !children) return null;

  function editar(chave: string, valor: string) {
    setSalvo(false);
    setFalhas((atuais) => new Set([...atuais].filter((item) => item !== chave)));
    setRascunhos((atuais) => ({ ...atuais, [chave]: valor }));
  }

  async function salvar() {
    setSalvando(true);
    setSalvo(false);
    const comFalha = new Set<string>();
    for (const parametro of pendentes) {
      const digitado = rascunhos[parametro.chave];
      const valor = parametro.tipo === "TEXT" ? digitado : digitado.trim();
      try {
        await atualizar.mutateAsync({ chave: parametro.chave, valor });
        setRascunhos((atuais) => Object.fromEntries(Object.entries(atuais).filter(([chave]) => chave !== parametro.chave)));
      } catch {
        comFalha.add(parametro.chave);
      }
    }
    setFalhas(comFalha);
    setSalvando(false);
    if (comFalha.size > 0) avisarErro(comum.erroSalvar);
    else setSalvo(true);
  }

  const { titulo, descricao } = textos.grupos[grupo];

  return (
    <Cartao titulo={titulo} descricao={descricao} acao={temLeitura ? <LinkDeConfiguracoesGerais /> : undefined}>
      {antes}
      {emLinha.map((parametro) => {
        if (destinoDaChave(parametro.chave).editor === "leitura") {
          return <AjusteDeLeitura key={parametro.chave} parametro={parametro} />;
        }
        if (parametro.tipo === "BOOLEAN") {
          return <AjusteBooleano key={parametro.chave} parametro={parametro} podeEditar={podeEditar} />;
        }
        const rascunho = rascunhos[parametro.chave];
        const alterado = rascunho !== undefined && rascunho !== parametro.valor;
        return (
          <AjusteEditavel
            key={parametro.chave}
            parametro={parametro}
            valor={rascunho ?? parametro.valor}
            desabilitado={!podeEditar || salvando}
            erro={(alterado ? erroDoValor(parametro, rascunho, comum) : null) ?? (falhas.has(parametro.chave) ? comum.erroSalvar : null)}
            onChange={(valor) => editar(parametro.chave, valor)}
          />
        );
      })}
      {children}
      {podeEditar && editaveis.length > 0 && (
        <div className={estilos.rodape}>
          <span role="status">{salvo && pendentes.length === 0 ? comum.salvo : ""}</span>
          <Button type="button" size="sm" disabled={pendentes.length === 0 || temInvalido || salvando} onClick={() => void salvar()}>
            {salvando ? comum.salvando : comum.salvar}
          </Button>
        </div>
      )}
      <DetalhesTecnicos chaves={doGrupo.map((p) => p.chave)} />
    </Cartao>
  );
}

/** Interruptor: grava na hora. */
function AjusteBooleano({ parametro, podeEditar }: { parametro: ParametroAutomacao; podeEditar: boolean }) {
  const comum = useTextos().automacao.v2.comum;
  const { rotulo, ajuda } = useTextoDaChave()(parametro.chave);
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
  const numerico = parametro.tipo === "INT" || parametro.tipo === "DECIMAL";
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
