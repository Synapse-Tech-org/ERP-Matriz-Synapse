"use client";

import { useEffect, useId, useRef, useState, type ComponentProps, type KeyboardEvent } from "react";

import { preencher } from "@/components/gestao/apoio";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useTextos } from "@/lib/config/textos-provider";
import { identificadorDaCelula } from "@/lib/planilha/navegacao";
import type { TipoDeColuna, ValorDaCelula } from "@/lib/produtos/types";
import { apresentar, centavosDigitados, formatarMoeda, formatarNumero, lerNumero, vazio } from "@/lib/produtos/valores";

import type { ColunaDaTabela } from "./colunas-da-tabela";
import estilos from "./produtos.module.css";

export interface PropsDaCelula {
  linhaId: string;
  coluna: ColunaDaTabela;
  nomeDoProduto: string;
  valor: ValorDaCelula | null;
  emEdicao: boolean;
  /** Pode editar esta célula (permissão, e não é campo do ERP). */
  editavel: boolean;
  /** Texto do motivo da recusa, já resolvido pelo catálogo. */
  erro: string | null;
  /** Selo ao lado do valor (produto novo, vem do ERP). */
  selo?: string;
  onEditar: () => void;
  onAlterar: (valor: ValorDaCelula | null) => void;
  onSair: () => void;
  onTeclaNaEdicao: (evento: KeyboardEvent) => void;
  onTeclaNaGrade: (evento: KeyboardEvent) => void;
}

const NUMERICOS: readonly TipoDeColuna[] = ["NUMERO", "MOEDA"];
const CONTROLES: readonly TipoDeColuna[] = ["SIM_NAO", "LISTA"];

export function CelulaDeProduto(props: PropsDaCelula) {
  const { coluna, editavel, emEdicao, erro } = props;
  const idDoErro = useId();
  const controle = CONTROLES.includes(coluna.tipo);
  return (
    <div
      role="cell"
      className={`${estilos.celula} ${coluna.fixaNaTela ? `${estilos.fixa} ${estilos.ultimaFixa}` : ""}`}
      style={coluna.fixaNaTela ? { left: coluna.esquerda } : undefined}
      data-coluna={coluna.chave}
      data-numerica={NUMERICOS.includes(coluna.tipo)}
      data-editando={emEdicao && !controle}
      data-invalida={erro !== null}
      title={erro ?? undefined}
    >
      {!editavel ? <Leitura {...props} />
        : coluna.tipo === "SIM_NAO" ? <ControleSimNao {...props} idDoErro={idDoErro} />
          : coluna.tipo === "LISTA" ? <ControleDeLista {...props} idDoErro={idDoErro} />
            : emEdicao ? <Editor {...props} idDoErro={idDoErro} />
              : <BotaoDaCelula {...props} idDoErro={idDoErro} />}
      {erro && <span id={idDoErro} className={estilos.somenteLeitor}>{erro}</span>}
    </div>
  );
}

function useTextoDoValor(tipo: TipoDeColuna, valor: ValorDaCelula | null): string {
  const t = useTextos().automacao.v2.produtos;
  if (tipo === "SIM_NAO" && typeof valor === "boolean") return valor ? t.sim : t.nao;
  return apresentar(tipo, valor);
}

function Leitura({ coluna, valor, selo }: PropsDaCelula) {
  const texto = useTextoDoValor(coluna.tipo, valor);
  return (
    <span>
      <span className={estilos.texto}>{texto}</span>
      {selo && <span className={estilos.selo}>{selo}</span>}
    </span>
  );
}

function BotaoDaCelula({ linhaId, coluna, nomeDoProduto, valor, selo, erro, idDoErro, onEditar, onTeclaNaGrade }: PropsDaCelula & { idDoErro: string }) {
  const t = useTextos().automacao.v2.produtos;
  const texto = useTextoDoValor(coluna.tipo, valor);
  const semValor = vazio(valor);
  return (
    <button
      type="button"
      data-celula={identificadorDaCelula({ id: linhaId, coluna: coluna.chave })}
      aria-label={preencher(t.editarCelula, { coluna: coluna.rotulo, nome: nomeDoProduto, texto: semValor ? t.celulaVazia : texto })}
      aria-describedby={erro ? idDoErro : undefined}
      onClick={onEditar}
      onKeyDown={onTeclaNaGrade}
    >
      <span className={estilos.texto} data-vazia={semValor}>{texto}</span>
      {selo && <span className={estilos.selo}>{selo}</span>}
    </button>
  );
}

/** Editor aberto: texto, número, moeda, link e o painel expandido do texto longo. */
function Editor({ coluna, nomeDoProduto, valor, erro, idDoErro, onAlterar, onSair, onTeclaNaEdicao }: PropsDaCelula & { idDoErro: string }) {
  useAoFechar(onSair);
  const rotulo = `${coluna.rotulo}, ${nomeDoProduto}`;
  const comum = {
    autoFocus: true,
    "aria-label": rotulo,
    "aria-invalid": erro !== null || undefined,
    "aria-describedby": erro ? idDoErro : undefined,
    onBlur: onSair,
    onKeyDown: onTeclaNaEdicao,
  };
  if (coluna.tipo === "TEXTO_LONGO") {
    return (
      <div className={estilos.expandido}>
        <textarea {...comum} value={typeof valor === "string" ? valor : ""}
          onFocus={(evento) => evento.currentTarget.setSelectionRange(evento.currentTarget.value.length, evento.currentTarget.value.length)}
          onChange={(evento) => onAlterar(evento.target.value)} />
      </div>
    );
  }
  if (coluna.tipo === "MOEDA") {
    return (
      <input {...comum} inputMode="numeric" value={typeof valor === "number" ? formatarMoeda(valor) : ""}
        onChange={(evento) => onAlterar(centavosDigitados(evento.target.value))} />
    );
  }
  if (coluna.tipo === "NUMERO") return <EditorDeNumero {...comum} valor={valor} onAlterar={onAlterar} />;
  return (
    <input {...comum} type={coluna.tipo === "URL" ? "url" : "text"} value={valor === null ? "" : String(valor)}
      onFocus={(evento) => evento.currentTarget.setSelectionRange(evento.currentTarget.value.length, evento.currentTarget.value.length)}
      onChange={(evento) => onAlterar(evento.target.value)} />
  );
}

/**
 * O editor some quando a navegação muda de célula, e o navegador não dispara `blur` em elemento removido:
 * sair da célula é avisado também ao desmontar, para a linha não ficar com alteração sem gravar.
 */
function useAoFechar(aoFechar: () => void) {
  const atual = useRef(aoFechar);
  useEffect(() => {
    atual.current = aoFechar;
  });
  useEffect(() => () => atual.current(), []);
}

/** Mantém o que foi digitado (`12,`) enquanto o valor gravado é o número lido; texto inválido vai como está. */
function EditorDeNumero({ valor, onAlterar, ...comum }: Omit<ComponentProps<"input">, "value"> & {
  valor: ValorDaCelula | null;
  onAlterar: (valor: ValorDaCelula | null) => void;
}) {
  const [texto, setTexto] = useState(() => (typeof valor === "number" ? formatarNumero(valor).replace(/\./g, "") : valor === null ? "" : String(valor)));
  return (
    <input {...comum} inputMode="decimal" value={texto} onChange={(evento) => {
      const digitado = evento.target.value;
      setTexto(digitado);
      const numero = lerNumero(digitado);
      onAlterar(numero === null ? null : Number.isNaN(numero) ? digitado : numero);
    }} />
  );
}

/** Interruptor e lista ficam sempre na célula; em edição pelo teclado, recebem o foco. */
function useFocoNaEdicao<T extends HTMLElement>(emEdicao: boolean) {
  const referencia = useRef<T>(null);
  useEffect(() => {
    if (emEdicao) referencia.current?.focus();
  }, [emEdicao]);
  return referencia;
}

function ControleSimNao({ linhaId, coluna, nomeDoProduto, valor, emEdicao, erro, idDoErro, onAlterar, onSair, onTeclaNaEdicao, onTeclaNaGrade }: PropsDaCelula & { idDoErro: string }) {
  const referencia = useFocoNaEdicao<HTMLButtonElement>(emEdicao);
  return (
    <div className={estilos.controle} data-centro="true">
      <Switch
        ref={referencia}
        data-celula={identificadorDaCelula({ id: linhaId, coluna: coluna.chave })}
        aria-label={`${coluna.rotulo}, ${nomeDoProduto}`}
        aria-invalid={erro !== null || undefined}
        aria-describedby={erro ? idDoErro : undefined}
        checked={valor === true}
        onCheckedChange={(marcado) => { onAlterar(marcado); onSair(); }}
        onKeyDown={emEdicao ? onTeclaNaEdicao : onTeclaNaGrade}
      />
    </div>
  );
}

function ControleDeLista({ linhaId, coluna, nomeDoProduto, valor, emEdicao, erro, idDoErro, onAlterar, onSair, onTeclaNaEdicao, onTeclaNaGrade }: PropsDaCelula & { idDoErro: string }) {
  const t = useTextos().automacao.v2.produtos;
  const referencia = useFocoNaEdicao<HTMLButtonElement>(emEdicao);
  const opcoes = coluna.opcoes ?? [];
  const atual = typeof valor === "string" && valor ? valor : null;
  return (
    <div className={estilos.controle}>
      <Select
        value={atual}
        items={[{ value: null, label: t.semOpcao }, ...opcoes.map((opcao) => ({ value: opcao, label: opcao }))]}
        onValueChange={(escolhido) => { onAlterar(escolhido ?? null); onSair(); }}
      >
        <SelectTrigger
          ref={referencia}
          data-celula={identificadorDaCelula({ id: linhaId, coluna: coluna.chave })}
          aria-label={`${coluna.rotulo}, ${nomeDoProduto}`}
          aria-invalid={erro !== null || undefined}
          aria-describedby={erro ? idDoErro : undefined}
          onKeyDown={(evento) => {
            // Cima e baixo abrem a lista; só Tab, Esc e as setas laterais navegam pela tabela.
            if (evento.key === "ArrowUp" || evento.key === "ArrowDown") return;
            (emEdicao ? onTeclaNaEdicao : onTeclaNaGrade)(evento);
          }}
        >
          <SelectValue placeholder={t.semOpcao} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={null}>{t.semOpcao}</SelectItem>
          {opcoes.map((opcao) => <SelectItem key={opcao} value={opcao}>{opcao}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  );
}
