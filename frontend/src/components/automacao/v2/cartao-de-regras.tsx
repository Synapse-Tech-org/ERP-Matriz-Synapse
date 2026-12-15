"use client";

import { useId, type ComponentProps, type ReactNode } from "react";

import { preencher } from "@/components/gestao/apoio";
import { IconeFrontendV2 } from "@/components/shell/icone-frontend-v2";
import { ErroDeCarregamento } from "@/components/ui/erro-de-carregamento";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { CHAVE_LIMITE_DIARIO_DO_RESUMO } from "@/lib/automacao/mapa-de-chaves";
import type { ParametroAutomacao } from "@/lib/automacao/types";
import { useAtualizarParametroAutomacao, useAtualizarResumoIa, useRecursosIa } from "@/lib/automacao/use-automacao";
import type { TextosAutomacaoV2 } from "@/lib/config/textos-automacao-v2.padrao";
import { useTextos } from "@/lib/config/textos-provider";

import { Cartao } from "./cartao";
import { useTextoDaChave } from "./cartao-de-ajustes";
import { useAutomacaoV2 } from "./contexto";
import estilos from "./personalidade.module.css";
import type { Rascunhos } from "./use-rascunhos";
import { limitesDe } from "./valor-do-parametro";

type ChaveDaRegra = Exclude<keyof TextosAutomacaoV2["regras"]["itens"], "resumo" | "transferirApos">;

/** Só entram regras que têm uma chave de verdade por trás. */
const REGRAS_COM_INTERRUPTOR: readonly { texto: ChaveDaRegra; chave: string; secao: "conversa" | "depois" }[] = [
  { texto: "saudacao", chave: "ia.saudacao.habilitada", secao: "conversa" },
  { texto: "apresentacao", chave: "ia.comportamento.apresentar_assistente_virtual", secao: "conversa" },
  { texto: "precos", chave: "ia.comportamento.informar_precos_da_base", secao: "conversa" },
  { texto: "preenchimento", chave: "ia.preenchimento_automatico", secao: "depois" },
];
const CHAVE_TRANSFERIR_APOS = "ia.transferir_apos_mensagens";

export function CartaoDeRegras({ parametros, rascunhos, podeEditar }: {
  parametros: ParametroAutomacao[];
  rascunhos: Rascunhos;
  podeEditar: boolean;
}) {
  const textos = useTextos().automacao;
  const t = textos.v2.regras;
  const recursos = useRecursosIa();
  const resumo = recursos.data?.resumo;
  const transferirApos = parametros.find((p) => p.chave === CHAVE_TRANSFERIR_APOS);
  const limiteDiario = parametros.find((p) => p.chave === CHAVE_LIMITE_DIARIO_DO_RESUMO);
  const comInterruptor = REGRAS_COM_INTERRUPTOR.flatMap((regra) => {
    const parametro = parametros.find((p) => p.chave === regra.chave && p.tipo === "BOOLEAN");
    return parametro ? [{ ...regra, parametro }] : [];
  });
  const total = comInterruptor.length + (resumo ? 1 : 0);
  const ativas = comInterruptor.filter(({ parametro }) => parametro.valor === "true").length + (resumo?.ativo ? 1 : 0);
  if (total === 0 && !transferirApos && !limiteDiario && !recursos.isError) return null;

  const daSecao = (secao: "conversa" | "depois") => comInterruptor
    .filter((regra) => regra.secao === secao)
    .map((regra) => <RegraDeParametro key={regra.chave} parametro={regra.parametro} textos={t.itens[regra.texto]} podeEditar={podeEditar} />);
  const conversa = daSecao("conversa");
  const depois = daSecao("depois");

  return (
    <Cartao assunto="regras" titulo={t.titulo} descricao={t.descricao} selo={total > 0 ? preencher(t.contagem, { ativas, total }) : undefined}>
      <div className={estilos.regrasCabecalho} aria-hidden>
        <span>{t.quando}</span><span /><span>{t.aIaVai}</span>
      </div>
      {conversa.length > 0 && <Secao titulo={t.conversa}>{conversa}</Secao>}
      {transferirApos && (
        <Secao titulo={t.transferencia}>
          <RegraDeTransferencia parametro={transferirApos} rascunhos={rascunhos} podeEditar={podeEditar} />
        </Secao>
      )}
      {(depois.length > 0 || resumo || limiteDiario || recursos.isError) && (
        <Secao titulo={t.depois}>
          {resumo && <RegraDoResumo resumo={resumo} podeEditar={podeEditar} />}
          {depois}
          {limiteDiario && (
            <LimiteDiario parametro={limiteDiario} rascunhos={rascunhos} podeEditar={podeEditar} resumoLigado={resumo?.ativo ?? true} />
          )}
          {recursos.isError && <li><ErroDeCarregamento mensagem={textos.erro} onTentarNovamente={() => recursos.refetch()} /></li>}
        </Secao>
      )}
    </Cartao>
  );
}

function Secao({ titulo, children }: { titulo: string; children: ReactNode }) {
  const id = useId();
  return (
    <section className={estilos.secao} aria-labelledby={id}>
      <h3 id={id}>{titulo}</h3>
      <ul>{children}</ul>
    </section>
  );
}

interface TextoDaRegra { quando: string; acao: string }

function LinhaDaRegra({ textos, ligada, controle, complemento, erro, ajuda }: {
  textos: { quando: ReactNode; acao?: string };
  ligada: boolean;
  controle?: ReactNode;
  complemento?: ReactNode;
  erro?: string | null;
  /** Explicação da linha inteira, abaixo dela. */
  ajuda?: ReactNode;
}) {
  return (
    <li className={estilos.regra} data-ligada={ligada}>
      <span className={estilos.quando}>{textos.quando}</span>
      <IconeFrontendV2 nome="arrow-right-line" />
      <div className={estilos.acao}>
        {textos.acao && <span>{textos.acao}</span>}
        {complemento}
        {erro && <p role="alert">{erro}</p>}
      </div>
      {controle}
      {ajuda}
    </li>
  );
}

function RegraDeParametro({ parametro, textos, podeEditar }: { parametro: ParametroAutomacao; textos: TextoDaRegra; podeEditar: boolean }) {
  const v2 = useTextos().automacao.v2;
  const atualizar = useAtualizarParametroAutomacao();
  const { avisarErro } = useAutomacaoV2();
  const ligada = parametro.valor === "true";
  return (
    <LinhaDaRegra textos={textos} ligada={ligada} erro={atualizar.isError ? v2.comum.erroSalvar : null} controle={(
      <Switch
        aria-label={preencher(v2.regras.regra, { ...textos })}
        checked={ligada}
        disabled={!podeEditar || atualizar.isPending}
        onCheckedChange={(valor) => atualizar.mutate(
          { chave: parametro.chave, valor: String(valor) },
          { onError: () => avisarErro(v2.comum.erroSalvar) },
        )}
      />
    )} />
  );
}

/** O resumo automático tem rota própria (`recursos-ia`), fora das chaves de configuração. */
function RegraDoResumo({ resumo, podeEditar }: {
  resumo: NonNullable<ReturnType<typeof useRecursosIa>["data"]>["resumo"];
  podeEditar: boolean;
}) {
  const v2 = useTextos().automacao.v2;
  const textos = v2.regras.itens.resumo;
  const atualizar = useAtualizarResumoIa();
  const { avisarErro } = useAutomacaoV2();
  return (
    <LinhaDaRegra textos={textos} ligada={resumo.ativo} erro={atualizar.isError ? v2.comum.erroSalvar : null} controle={(
      <Switch
        aria-label={preencher(v2.regras.regra, { ...textos })}
        checked={resumo.ativo}
        disabled={!podeEditar || atualizar.isPending}
        onCheckedChange={(ativo) => atualizar.mutate({ ...resumo, ativo }, { onError: () => avisarErro(v2.comum.erroSalvar) })}
      />
    )} />
  );
}

interface PropsDaQuantidade { parametro: ParametroAutomacao; rascunhos: Rascunhos; podeEditar: boolean }

/** Número digitado na própria linha; quem grava é a barra de salvar da aba. */
function Quantidade({ parametro, rascunhos, podeEditar, unidade, ...campo }: PropsDaQuantidade & { unidade?: string } & ComponentProps<typeof Input>) {
  const { min, max } = limitesDe(parametro);
  return (
    <span className={estilos.quantidade}>
      <Input
        {...campo}
        type="number"
        inputMode="numeric"
        step="1"
        min={min}
        max={max}
        aria-invalid={rascunhos.erroDe(parametro) !== null}
        value={rascunhos.valorDe(parametro)}
        disabled={!podeEditar || rascunhos.salvando}
        onChange={(evento) => rascunhos.editar(parametro.chave, evento.target.value)}
      />
      {unidade}
    </span>
  );
}

/** Sempre vale: só a quantidade muda, por isso não tem interruptor nem entra na contagem. */
function RegraDeTransferencia(props: PropsDaQuantidade) {
  const textos = useTextos().automacao.v2.regras.itens.transferirApos;
  return (
    <LinhaDaRegra textos={textos} ligada erro={props.rascunhos.erroDe(props.parametro)} complemento={(
      <Quantidade {...props} unidade={textos.unidade} aria-label={`${textos.quando}: ${textos.acao} (${textos.unidade})`} />
    )} />
  );
}

/** Teto de execuções do resumo e do preenchimento; continua editável com o resumo desligado. */
function LimiteDiario({ resumoLigado, ...props }: PropsDaQuantidade & { resumoLigado: boolean }) {
  const { rotulo, ajuda, unidade } = useTextoDaChave()(props.parametro.chave);
  const id = useId();
  return (
    <LinhaDaRegra
      textos={{ quando: <label htmlFor={id}>{rotulo}</label> }}
      ajuda={<p id={`${id}-ajuda`} className={estilos.ajuda}>{ajuda}</p>}
      ligada={resumoLigado}
      erro={props.rascunhos.erroDe(props.parametro)}
      complemento={<Quantidade {...props} unidade={unidade} id={id} className={estilos.seisDigitos} aria-describedby={`${id}-ajuda`} />}
    />
  );
}
