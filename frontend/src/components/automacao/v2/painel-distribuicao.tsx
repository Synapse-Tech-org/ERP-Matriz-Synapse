"use client";

import { useId } from "react";

import { IconeFrontendV2 } from "@/components/shell/icone-frontend-v2";
import { POLITICAS_DE_INDISPONIVEL } from "@/lib/automacao/opcoes-da-ia";
import type { ParametroAutomacao } from "@/lib/automacao/types";
import { useAtualizarParametroAutomacao } from "@/lib/automacao/use-automacao";
import { useTextos } from "@/lib/config/textos-provider";
import { useCapacidades } from "@/lib/gestao/use-capacidades";

import { AtendentesDisponiveis } from "../atendentes-disponiveis";
import estilos from "../automacao-v2.module.css";
import { Cartao } from "./cartao";
import { AjusteBooleano, CartaoDeAjustes, DetalhesTecnicos } from "./cartao-de-ajustes";
import { CartoesDeEscolha } from "./cartoes-de-escolha";
import { useAutomacaoV2 } from "./contexto";
import distribuicao from "./distribuicao.module.css";
import { EditorForaDoExpediente, HorarioDeAtendimento } from "./editores-de-horario";
import { porChave, type PropsDoPainel } from "./paineis";
import { useFormaDeTriagem } from "./use-forma-de-triagem";

/** A forma de triagem decide o que mais aparece; trocar de forma só esconde, nunca apaga, o resto. */
export function PainelDistribuicao({ parametros, podeEditar, onAbrirAvancado }: PropsDoPainel) {
  const podeVerEquipe = useCapacidades().pode("equipe.ver");
  const triagem = useFormaDeTriagem(parametros);
  const foraDoExpediente = porChave(parametros, "ia.distribuicao.fora_expediente");
  const comuns = { parametros, podeEditar };
  return (
    <div className={estilos.paineis}>
      {podeVerEquipe && <AtendentesDisponiveis visualV2 />}
      {triagem.existe && <FormaDeTriagem triagem={triagem} {...comuns} />}
      {triagem.porLista ? <OpcoesDaLista {...comuns} /> : (
        <>
          <CartaoDeAjustes grupo="escolha" {...comuns} />
          <CartaoDeAjustes grupo="semAtendente" {...comuns} />
        </>
      )}
      <CartaoDeAjustes grupo="foraExpediente" {...comuns}>
        {foraDoExpediente && <EditorForaDoExpediente parametro={foraDoExpediente} podeEditar={podeEditar} onAbrirAvancado={onAbrirAvancado} />}
      </CartaoDeAjustes>
      <HorarioDeAtendimento parametros={parametros} />
    </div>
  );
}

interface Comuns { parametros: ParametroAutomacao[]; podeEditar: boolean }

function FormaDeTriagem({ triagem, parametros, podeEditar }: Comuns & { triagem: ReturnType<typeof useFormaDeTriagem> }) {
  const textos = useTextos().automacao.v2;
  const t = textos.distribuicao;
  const nome = useId();
  const porSetor = porChave(parametros, "ia.distribuicao.por_setor");
  return (
    <Cartao assunto="triagem" titulo={t.triagemTitulo} descricao={t.triagemDescricao}>
      <CartoesDeEscolha
        nome={nome}
        legenda={t.triagemTitulo}
        valor={String(triagem.porLista)}
        desabilitado={!podeEditar || triagem.gravando}
        onEscolher={(valor) => void triagem.escolher(valor)}
        opcoes={[
          { valor: "true", titulo: t.lista, ajuda: t.listaAjuda, icone: "list-check-2" },
          { valor: "false", titulo: t.rodizio, ajuda: t.rodizioAjuda, icone: "loop-right-line" },
        ]}
      />
      {triagem.falhou && <p role="alert" className={estilos.erro}>{textos.comum.erroSalvar}</p>}
      {triagem.porLista && porSetor?.valor === "true" && (
        <div className={distribuicao.avisoDeSetor}>
          <IconeFrontendV2 nome="error-warning-line" />
          <AjusteBooleano parametro={porSetor} podeEditar={podeEditar} textos={{ rotulo: t.setorAntes, ajuda: t.setorAntesAjuda }} />
        </div>
      )}
      <DetalhesTecnicos chaves={triagem.chaves} />
    </Cartao>
  );
}

function OpcoesDaLista({ parametros, podeEditar }: Comuns) {
  const t = useTextos().automacao.v2.distribuicao;
  const soDisponiveis = porChave(parametros, "ia.distribuicao.lista.so_disponiveis");
  const politica = porChave(parametros, "ia.distribuicao.lista.atendente_indisponivel");
  if (!soDisponiveis) return null;
  return (
    <>
      <Cartao assunto="opcoesDaLista" titulo={t.opcoesTitulo} descricao={t.opcoesDescricao}>
        <AjusteBooleano parametro={soDisponiveis} podeEditar={podeEditar} textos={{ rotulo: t.soDisponiveis, ajuda: t.soDisponiveisAjuda }} />
        <DetalhesTecnicos chaves={[soDisponiveis.chave]} />
      </Cartao>
      {soDisponiveis.valor === "false" && politica && <AtendenteIndisponivel parametro={politica} podeEditar={podeEditar} />}
    </>
  );
}

/** Sem valor reconhecido, a automação age como "Escolha do cliente". */
const POLITICA_PADRAO = "ESCOLHA";
const ICONE_DA_POLITICA = { OBRIGATORIO: "user-received-line", NAO_OBRIGATORIO: "loop-right-line", ESCOLHA: "chat-check-line" } as const;

function AtendenteIndisponivel({ parametro, podeEditar }: { parametro: ParametroAutomacao; podeEditar: boolean }) {
  const textos = useTextos().automacao.v2;
  const t = textos.distribuicao;
  const nome = useId();
  const atualizar = useAtualizarParametroAutomacao();
  const { avisarErro } = useAutomacaoV2();
  const atual = POLITICAS_DE_INDISPONIVEL.find((politica) => politica === parametro.valor) ?? POLITICA_PADRAO;
  return (
    <Cartao assunto="indisponivel" titulo={t.indisponivelTitulo} descricao={t.indisponivelDescricao}>
      <CartoesDeEscolha
        nome={nome}
        legenda={t.indisponivelTitulo}
        valor={atual}
        desabilitado={!podeEditar || atualizar.isPending}
        onEscolher={(valor) => atualizar.mutate({ chave: parametro.chave, valor }, { onError: () => avisarErro(textos.comum.erroSalvar) })}
        opcoes={POLITICAS_DE_INDISPONIVEL.map((politica) => ({
          valor: politica,
          ...t.indisponivel[politica],
          icone: ICONE_DA_POLITICA[politica],
          complemento: politica === "ESCOLHA" ? <BotoesDoWhatsapp /> : undefined,
        }))}
      />
      {atualizar.isError && <p role="alert" className={estilos.erro}>{textos.comum.erroSalvar}</p>}
      <p className={distribuicao.nota}>{t.editarAviso}</p>
      <DetalhesTecnicos chaves={[parametro.chave]} />
    </Cartao>
  );
}

/** Amostra fiel dos dois botões: os títulos são fixos na automação. */
function BotoesDoWhatsapp() {
  const t = useTextos().automacao.v2.distribuicao;
  return (
    <div className={distribuicao.botoes} role="group" aria-label={t.botoesNoWhatsapp}>
      <small>{t.botoesNoWhatsapp}</small>
      <span>{t.botaoDisponivel}</span>
      <span>{t.botaoEsse}</span>
    </div>
  );
}
