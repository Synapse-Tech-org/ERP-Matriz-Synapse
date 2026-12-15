"use client";

import { useId, useState } from "react";
import { Plus, Trash2 } from "lucide-react";

import { preencher } from "@/components/gestao/apoio";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  LIMITE_AVISO_FORA_DO_EXPEDIENTE, escreverForaDoExpediente, escreverPeriodos, lerForaDoExpediente,
  lerPeriodos, periodoValido, type ForaDoExpediente, type Periodo,
} from "@/lib/automacao/conteudo-expedientes";
import type { ParametroAutomacao } from "@/lib/automacao/types";
import { useAtualizarParametroAutomacao } from "@/lib/automacao/use-automacao";
import { useTextos } from "@/lib/config/textos-provider";
import { DIAS_DA_SEMANA, chaveDoDia, lerDia, CHAVES_CONFIGURACOES_GERAIS } from "@/lib/gestao/configuracoes-gerais";

import estilos from "../automacao-v2.module.css";
import { Cartao, ConteudoInvalido, LinkDeConfiguracoesGerais } from "./cartao";
import { useAlteracaoPendente, useAutomacaoV2 } from "./contexto";

/** A automação conta os dias a partir de domingo (0); a tela mostra a semana a partir de segunda. */
const DIAS_EM_ORDEM = [1, 2, 3, 4, 5, 6, 0] as const;
const NOVO_PERIODO = { inicio: "08:00", fim: "18:00" };

function useGravacao() {
  const comum = useTextos().automacao.v2.comum;
  const atualizar = useAtualizarParametroAutomacao();
  const { avisarErro } = useAutomacaoV2();
  async function gravar(chave: string, valor: string): Promise<boolean> {
    try {
      await atualizar.mutateAsync({ chave, valor });
      return true;
    } catch {
      avisarErro(comum.erroSalvar);
      return false;
    }
  }
  return { gravar, gravando: atualizar.isPending, falhou: atualizar.isError };
}

interface PropsDoEditor {
  parametro: ParametroAutomacao;
  podeEditar: boolean;
  onAbrirAvancado?: () => void;
}

/** `sistematicas.expediente`: janelas próprias das mensagens sistemáticas. */
export function EditorDeExpediente({ parametro, podeEditar, onAbrirAvancado, restrito }: PropsDoEditor & {
  /** `sistematicas.somente_horario_comercial` ligado. */
  restrito: boolean;
}) {
  const periodos = lerPeriodos(parametro.valor);
  if (!periodos) return <ConteudoInvalido motivo="formato" onAbrirAvancado={onAbrirAvancado} />;
  return <JanelasDaSemana chave={parametro.chave} gravados={periodos} podeEditar={podeEditar} restrito={restrito} />;
}

function JanelasDaSemana({ chave, gravados, podeEditar, restrito }: {
  chave: string;
  gravados: Periodo[];
  podeEditar: boolean;
  restrito: boolean;
}) {
  const textos = useTextos().automacao.v2;
  const t = textos.expediente;
  /** `null`: sem alteração, a tela acompanha o que está gravado. */
  const [rascunho, setRascunho] = useState<Periodo[] | null>(null);
  const periodos = rascunho ?? gravados;
  const [salvo, setSalvo] = useState(false);
  const { gravar, gravando, falhou } = useGravacao();
  const id = useId();
  const sujo = rascunho !== null && escreverPeriodos(rascunho) !== escreverPeriodos(gravados);
  const valido = periodos.every(periodoValido);
  useAlteracaoPendente(sujo);
  const dias = t.dias as Record<string, string>;

  function editar(proximos: Periodo[]) {
    setSalvo(false);
    setRascunho(proximos);
  }

  function alterar(posicao: number, mudanca: Partial<Periodo>) {
    editar(periodos.map((periodo, indice) => (indice === posicao ? { ...periodo, ...mudanca } as Periodo : periodo)));
  }

  async function salvar() {
    if (!await gravar(chave, escreverPeriodos(periodos))) return;
    setRascunho(null);
    setSalvo(true);
  }

  return (
    <fieldset className={estilos.expediente} disabled={!podeEditar || gravando}>
      <legend className={estilos.ajusteRotulo}>{t.titulo}</legend>
      <p className={estilos.nota}>{t.ajuda}</p>
      {restrito && periodos.length === 0 && <p role="alert" className={estilos.atencao}>{t.nadaSai}</p>}
      {DIAS_EM_ORDEM.map((dia) => {
        const nome = dias[`d${dia}`];
        const doDia = periodos.map((periodo, posicao) => ({ periodo, posicao })).filter(({ periodo }) => periodo.dia === dia);
        return (
          <div key={dia} className={estilos.dia} role="group" aria-label={nome}>
            <span className={estilos.diaNome}>{nome}</span>
            <div className={estilos.diaPeriodos}>
              {doDia.length === 0 && <span className={estilos.nota}>{t.semHorario}</span>}
              {doDia.map(({ periodo, posicao }) => (
                <div key={posicao} className={estilos.periodo}>
                  <label htmlFor={`${id}-${posicao}-inicio`}>{t.inicio}</label>
                  <Input id={`${id}-${posicao}-inicio`} type="time" value={periodo.inicio} aria-invalid={!periodoValido(periodo)} onChange={(evento) => alterar(posicao, { inicio: evento.target.value })} />
                  <label htmlFor={`${id}-${posicao}-fim`}>{t.fim}</label>
                  <Input id={`${id}-${posicao}-fim`} type="time" value={periodo.fim} aria-invalid={!periodoValido(periodo)} onChange={(evento) => alterar(posicao, { fim: evento.target.value })} />
                  <Button type="button" variant="ghost" size="icon-sm" aria-label={preencher(t.remover, { dia: nome })} onClick={() => editar(periodos.filter((_, indice) => indice !== posicao))}>
                    <Trash2 aria-hidden className="size-(--tamanho-icone-interface)" />
                  </Button>
                  {!periodoValido(periodo) && <p role="alert" className={estilos.erro}>{t.erroPeriodo}</p>}
                </div>
              ))}
            </div>
            {podeEditar && (
              <Button type="button" variant="ghost" size="sm" aria-label={`${t.adicionar}: ${nome}`} onClick={() => editar([...periodos, { dia, ...NOVO_PERIODO }])}>
                <Plus aria-hidden className="size-(--tamanho-icone-interface)" />{t.adicionar}
              </Button>
            )}
          </div>
        );
      })}
      {falhou && <p role="alert" className={estilos.erro}>{textos.comum.erroSalvar}</p>}
      {podeEditar && (
        <div className={estilos.rodape}>
          <span role="status">{salvo && !sujo ? textos.comum.salvo : ""}</span>
          <Button type="button" size="sm" disabled={!sujo || !valido} onClick={() => void salvar()}>
            {gravando ? textos.comum.salvando : textos.comum.salvar}
          </Button>
        </div>
      )}
    </fieldset>
  );
}

/** `ia.distribuicao.fora_expediente`: `{ ativa, avisoFallback? }`. */
export function EditorForaDoExpediente({ parametro, podeEditar, onAbrirAvancado }: PropsDoEditor) {
  const config = lerForaDoExpediente(parametro.valor);
  if (!config) return <ConteudoInvalido motivo="formato" onAbrirAvancado={onAbrirAvancado} />;
  return <ForaDoExpedienteFormulario chave={parametro.chave} config={config} podeEditar={podeEditar} />;
}

function ForaDoExpedienteFormulario({ chave, config, podeEditar }: { chave: string; config: ForaDoExpediente; podeEditar: boolean }) {
  const textos = useTextos().automacao.v2;
  const t = textos.foraExpediente;
  const id = useId();
  const gravado = typeof config.avisoFallback === "string" ? config.avisoFallback : "";
  const [rascunho, setRascunho] = useState<string | null>(null);
  const [salvo, setSalvo] = useState(false);
  const { gravar, gravando, falhou } = useGravacao();
  const aviso = rascunho ?? gravado;
  const sujo = rascunho !== null && rascunho !== gravado;
  useAlteracaoPendente(sujo);

  return (
    <>
      <div className={estilos.ajuste}>
        <div className={estilos.ajusteTexto}>
          <span id={`${id}-ativa`} className={estilos.ajusteRotulo}>{t.ativa}</span>
          <p id={`${id}-ativa-ajuda`}>{t.ativaAjuda}</p>
        </div>
        <Switch
          aria-labelledby={`${id}-ativa`}
          aria-describedby={`${id}-ativa-ajuda`}
          checked={config.ativa}
          disabled={!podeEditar || gravando}
          onCheckedChange={(ativa) => void gravar(chave, escreverForaDoExpediente(config, ativa, gravado))}
        />
      </div>
      <div className={estilos.ajusteEmpilhado}>
        <div className={estilos.ajusteTexto}>
          <label htmlFor={`${id}-aviso`} className={estilos.ajusteRotulo}>{t.aviso}</label>
          <p id={`${id}-aviso-ajuda`}>{t.avisoAjuda}</p>
        </div>
        <div className={estilos.campo}>
          <Textarea
            id={`${id}-aviso`}
            rows={3}
            maxLength={LIMITE_AVISO_FORA_DO_EXPEDIENTE}
            value={aviso}
            disabled={!podeEditar || gravando}
            aria-describedby={`${id}-aviso-ajuda`}
            onChange={(evento) => { setSalvo(false); setRascunho(evento.target.value); }}
          />
          <span className={estilos.contador}>{preencher(textos.comum.contador, { atual: aviso.length, maximo: LIMITE_AVISO_FORA_DO_EXPEDIENTE })}</span>
        </div>
      </div>
      {falhou && <p role="alert" className={estilos.erro}>{textos.comum.erroSalvar}</p>}
      {podeEditar && (
        <div className={estilos.rodape}>
          <span role="status">{salvo && !sujo ? textos.comum.salvo : ""}</span>
          <Button type="button" size="sm" disabled={!sujo || gravando} onClick={async () => {
            if (await gravar(chave, escreverForaDoExpediente(config, config.ativa, aviso))) {
              setRascunho(null);
              setSalvo(true);
            }
          }}>
            {gravando ? textos.comum.salvando : textos.comum.salvar}
          </Button>
        </div>
      )}
    </>
  );
}

/** Leitura do horário da empresa: a única fonte é Gestão › Configurações gerais. */
export function HorarioDeAtendimento({ parametros }: { parametros: ParametroAutomacao[] }) {
  const textos = useTextos().automacao.v2;
  const t = textos.horario;
  const valorDe = (chave: string) => parametros.find((p) => p.chave === chave)?.valor;
  const inicio = valorDe(CHAVES_CONFIGURACOES_GERAIS.expedienteInicio);
  const fim = valorDe(CHAVES_CONFIGURACOES_GERAIS.expedienteFim);
  const porDia = DIAS_DA_SEMANA.map((dia) => ({ dia, valor: valorDe(chaveDoDia(dia)) }));
  if (inicio === undefined && fim === undefined && porDia.every(({ valor }) => valor === undefined)) return null;
  const nomes = textos.expediente.dias as Record<string, string>;
  const padrao = inicio && fim ? `${inicio}–${fim}` : textos.comum.semValor;

  return (
    <Cartao assunto="horario" titulo={t.titulo} descricao={t.descricao} acao={<LinkDeConfiguracoesGerais />}>
      <dl className={estilos.semana} aria-label={t.semana}>
        {porDia.map(({ dia, valor }, indice) => {
          const lido = lerDia(valor ?? "");
          return (
            <div key={dia}>
              {/* DIAS_DA_SEMANA começa na segunda; d0 é domingo. */}
              <dt>{nomes[`d${(indice + 1) % 7}`]}</dt>
              <dd>{lido.modo === "fechado" ? t.fechado : lido.modo === "proprio" ? `${lido.inicio}–${lido.fim}` : padrao}</dd>
            </div>
          );
        })}
      </dl>
    </Cartao>
  );
}
