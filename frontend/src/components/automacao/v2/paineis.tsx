"use client";

import { useId } from "react";

import { IconeFrontendV2 } from "@/components/shell/icone-frontend-v2";
import { ErroDeCarregamento } from "@/components/ui/erro-de-carregamento";
import { Switch } from "@/components/ui/switch";
import { parametrosDoGrupo, type GrupoDeChaves } from "@/lib/automacao/mapa-de-chaves";
import type { ParametroAutomacao } from "@/lib/automacao/types";
import { useAtualizarParametroAutomacao, useAtualizarResumoIa, useRecursosIa } from "@/lib/automacao/use-automacao";
import { useTextos } from "@/lib/config/textos-provider";
import { useCapacidades } from "@/lib/gestao/use-capacidades";

import { AtendentesDisponiveis } from "../atendentes-disponiveis";
import estilos from "../automacao-v2.module.css";
import { ClassificacaoDoFunil } from "../classificacao-do-funil";
import { Vazio } from "./cartao";
import { CartaoDeAjustes, DetalhesTecnicos } from "./cartao-de-ajustes";
import { useAutomacaoV2 } from "./contexto";
import { EditorDeExpediente, EditorForaDoExpediente, HorarioDeAtendimento } from "./editores-de-horario";
import { EditorDeFaq } from "./editor-faq";
import { EditorDeMensagens } from "./editor-mensagens";

export interface PropsDoPainel {
  parametros: ParametroAutomacao[];
  podeEditar: boolean;
  /** Ausente para quem não pode abrir a aba Avançado. */
  onAbrirAvancado?: () => void;
}

const porChave = (parametros: ParametroAutomacao[], chave: string) => parametros.find((p) => p.chave === chave);

export function PainelComportamento({ parametros, podeEditar }: PropsDoPainel) {
  const cartao = (grupo: GrupoDeChaves) => <CartaoDeAjustes grupo={grupo} parametros={parametros} podeEditar={podeEditar} />;
  return (
    <div className={estilos.paineis}>
      {cartao("saudacao")}
      {cartao("respostas")}
      {cartao("transferencia")}
      <CartaoDeAjustes grupo="ficha" parametros={parametros} podeEditar={podeEditar} antes={<ResumoPorIa podeEditar={podeEditar} />} />
      {cartao("comandos")}
      <ClassificacaoDoFunil parametros={parametros} podeEditar={podeEditar} />
    </div>
  );
}

/** O resumo automático tem rota própria (`recursos-ia`), fora das chaves de configuração. */
function ResumoPorIa({ podeEditar }: { podeEditar: boolean }) {
  const textos = useTextos().automacao;
  const t = textos.recursosIa;
  const recursos = useRecursosIa();
  const atualizar = useAtualizarResumoIa();
  const { avisarErro } = useAutomacaoV2();
  const id = useId();
  if (recursos.isLoading) return null;
  if (recursos.isError || !recursos.data) {
    return <ErroDeCarregamento mensagem={textos.erro} onTentarNovamente={() => recursos.refetch()} />;
  }
  const { resumo } = recursos.data;
  return (
    <div className={estilos.ajuste}>
      <div className={estilos.ajusteTexto}>
        <span id={`${id}-rotulo`} className={estilos.ajusteRotulo}>{t.resumo}</span>
        <p id={`${id}-ajuda`}>{t.resumoDescricao}</p>
        {atualizar.isError && <p role="alert" className={estilos.erro}>{textos.v2.comum.erroSalvar}</p>}
      </div>
      <Switch
        aria-labelledby={`${id}-rotulo`}
        aria-describedby={`${id}-ajuda`}
        checked={resumo.ativo}
        disabled={!podeEditar || atualizar.isPending}
        onCheckedChange={(ativo) => atualizar.mutate({ ...resumo, ativo }, { onError: () => avisarErro(textos.v2.comum.erroSalvar) })}
      />
    </div>
  );
}

export function PainelConhecimento({ parametros, podeEditar, onAbrirAvancado }: PropsDoPainel) {
  return <EditorDeFaq parametro={porChave(parametros, "ia.faq")} podeEditar={podeEditar} onAbrirAvancado={onAbrirAvancado} />;
}

export function PainelDistribuicao({ parametros, podeEditar, onAbrirAvancado }: PropsDoPainel) {
  const podeVerEquipe = useCapacidades().pode("equipe.ver");
  const porBotoes = porChave(parametros, "ia.distribuicao.por_botoes");
  const foraDoExpediente = porChave(parametros, "ia.distribuicao.fora_expediente");
  return (
    <div className={estilos.paineis}>
      {podeVerEquipe && <AtendentesDisponiveis visualV2 />}
      {porBotoes && <FormaDeTriagem parametro={porBotoes} podeEditar={podeEditar} />}
      <CartaoDeAjustes grupo="escolha" parametros={parametros} podeEditar={podeEditar} />
      <CartaoDeAjustes grupo="semAtendente" parametros={parametros} podeEditar={podeEditar} />
      <CartaoDeAjustes grupo="foraExpediente" parametros={parametros} podeEditar={podeEditar}>
        {foraDoExpediente && <EditorForaDoExpediente parametro={foraDoExpediente} podeEditar={podeEditar} onAbrirAvancado={onAbrirAvancado} />}
      </CartaoDeAjustes>
      <HorarioDeAtendimento parametros={parametros} />
    </div>
  );
}

function FormaDeTriagem({ parametro, podeEditar }: { parametro: ParametroAutomacao; podeEditar: boolean }) {
  const textos = useTextos().automacao.v2;
  const t = textos.distribuicao;
  const atualizar = useAtualizarParametroAutomacao();
  const { avisarErro } = useAutomacaoV2();
  const opcoes = [
    { valor: "true", titulo: t.lista, descricao: t.listaAjuda, icone: "contacts-book-3-line" },
    { valor: "false", titulo: t.rodizio, descricao: t.rodizioAjuda, icone: "arrow-left-right-line" },
  ] as const;
  return (
    <section className={estilos.cartao} aria-labelledby="automacao-triagem">
      <div className={estilos.cartaoTopo}>
        <span className={estilos.iconeTriagem}><IconeFrontendV2 nome="arrow-left-right-line" /></span>
        <div>
          <h2 id="automacao-triagem">{t.triagemTitulo}</h2>
          <p>{t.triagemDescricao}</p>
        </div>
      </div>
      <fieldset className={estilos.triagem} disabled={!podeEditar || atualizar.isPending}>
        <legend className="sr-only">{t.triagemTitulo}</legend>
        {opcoes.map((opcao) => (
          <label key={opcao.valor}>
            <span className={estilos.iconeOpcao}><IconeFrontendV2 nome={opcao.icone} /></span>
            <strong>{opcao.titulo}</strong>
            <input
              type="radio"
              name="triagem"
              checked={parametro.valor === opcao.valor}
              onChange={() => atualizar.mutate(
                { chave: parametro.chave, valor: opcao.valor },
                { onError: () => avisarErro(textos.comum.erroSalvar) },
              )}
            />
            <span className={estilos.descricaoOpcao}>{opcao.descricao}</span>
          </label>
        ))}
      </fieldset>
      {atualizar.isError && <p role="alert" className={estilos.erro}>{textos.comum.erroSalvar}</p>}
      <DetalhesTecnicos chaves={[parametro.chave]} />
    </section>
  );
}

export function PainelSistema({ parametros, podeEditar, onAbrirAvancado }: PropsDoPainel) {
  const expediente = porChave(parametros, "sistematicas.expediente");
  const restrito = porChave(parametros, "sistematicas.somente_horario_comercial")?.valor === "true";
  const cartao = (grupo: GrupoDeChaves) => <CartaoDeAjustes grupo={grupo} parametros={parametros} podeEditar={podeEditar} />;
  return (
    <div className={estilos.paineis}>
      <EditorDeMensagens parametro={porChave(parametros, "automacao.mensagens_sistema")} podeEditar={podeEditar} onAbrirAvancado={onAbrirAvancado} />
      <CartaoDeAjustes grupo="envio" parametros={parametros} podeEditar={podeEditar}>
        {expediente && <EditorDeExpediente parametro={expediente} podeEditar={podeEditar} restrito={restrito} onAbrirAvancado={onAbrirAvancado} />}
      </CartaoDeAjustes>
      {cartao("modeloMeta")}
      {cartao("avaliacao")}
      {cartao("proativo")}
      <HorarioDeAtendimento parametros={parametros} />
    </div>
  );
}

export function PainelFinalizacao({ parametros, podeEditar }: PropsDoPainel) {
  const semConfiguracoes = useTextos().automacao.v2.comum.semConfiguracoes;
  const grupos = ["encerramento", "emMassa"] as const;
  if (grupos.every((grupo) => parametrosDoGrupo(parametros, grupo).length === 0)) return <Vazio texto={semConfiguracoes} />;
  return (
    <div className={estilos.paineis}>
      {grupos.map((grupo) => <CartaoDeAjustes key={grupo} grupo={grupo} parametros={parametros} podeEditar={podeEditar} />)}
    </div>
  );
}
