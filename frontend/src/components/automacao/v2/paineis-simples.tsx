"use client";

import { useCallback } from "react";

import { IconeFrontendV2 } from "@/components/shell/icone-frontend-v2";
import { Switch } from "@/components/ui/switch";
import { lerForaDoExpediente, lerPeriodos } from "@/lib/automacao/conteudo-expedientes";
import { lerFaq } from "@/lib/automacao/conteudo-faq";
import { lerMensagens } from "@/lib/automacao/conteudo-mensagens";
import { destinoDaChave } from "@/lib/automacao/mapa-de-chaves";
import type { ParametroAutomacao } from "@/lib/automacao/types";
import { useAtualizarParametroAutomacao, useConfiguracaoAutomacao, useTelemetriaAutomacao } from "@/lib/automacao/use-automacao";
import { useTextos } from "@/lib/config/textos-provider";
import { useCapacidades } from "@/lib/gestao/use-capacidades";

import estilos from "../automacao-v2.module.css";
import { LinhaParametro, PARAMETROS_SEM_EFEITO } from "../linha-parametro";
import { Cartao, Vazio } from "./cartao";
import { useAutomacaoV2 } from "./contexto";
import elementos from "./elementos.module.css";

/** Cartão lateral: chave geral da automação e telemetria. */
export function ResumoAutomacao() {
  const textos = useTextos().automacao;
  const v2 = textos.v2;
  const capacidades = useCapacidades();
  const podeVer = capacidades.pode("clientes.acessar");
  const parametros = useConfiguracaoAutomacao();
  const atualizar = useAtualizarParametroAutomacao();
  const { avisarErro } = useAutomacaoV2();
  const habilitada = parametros.data?.find((p) => p.chave === "automacao.habilitada" && p.tipo === "BOOLEAN");
  const nome = parametros.data?.find((p) => p.chave === "ia.perfil.nome")?.valor.trim();
  const podeAlterar = capacidades.pode("automacao.editar_parametros");
  const telemetria = useTelemetriaAutomacao(podeVer);
  const data = podeVer ? telemetria.data : undefined;
  const t = textos.telemetria;
  return (
    <section className={estilos.resumo} aria-label={v2.resumo.titulo}>
      <div className={estilos.resumoTopo}>
        <span className={`${elementos.tom} ${elementos.selo} ${estilos.robo}`} data-tom="roxo"><IconeFrontendV2 nome="robot-2-fill" /></span>
        <div>
          <h2>{nome || v2.resumo.titulo}</h2>
          {habilitada && <p data-conectado={habilitada.valor === "true"}>{habilitada.valor === "true" ? v2.resumo.ativo : v2.resumo.pausado}</p>}
        </div>
        {habilitada && <Switch aria-label={v2.resumo.habilitar} checked={habilitada.valor === "true"}
          disabled={!podeAlterar || atualizar.isPending}
          onCheckedChange={(valor) => atualizar.mutate(
            { chave: habilitada.chave, valor: String(valor) },
            { onError: () => avisarErro(v2.comum.erroSalvar) },
          )} />}
      </div>
      {atualizar.isError && <p role="alert" className={estilos.erro}>{v2.comum.erroSalvar}</p>}
      {data && (
        <>
          <dl>
            <div><dt>{t.mensagensEnviadas}</dt><dd>{data.mensagensEnviadas.toLocaleString("pt-BR")}</dd></div>
            <div><dt>{t.clientesTransferidos}</dt><dd>{data.clientesTransferidos.toLocaleString("pt-BR")}</dd></div>
          </dl>
          {data.crmOnline && data.conexaoAutomacaoAtiva ? (
            <p className={estilos.conexao} data-conectado><span aria-hidden />{v2.resumo.tudoConectado}</p>
          ) : (
            <>
              <p className={estilos.conexao} data-conectado={data.crmOnline}>
                <span aria-hidden />{t.statusDoCrm} · {data.crmOnline ? t.online : t.offline}
              </p>
              <p className={estilos.conexao} data-conectado={data.conexaoAutomacaoAtiva}>
                <span aria-hidden />{t.conexaoAutomacao} · {data.conexaoAutomacaoAtiva ? t.conectado : t.desconectado}
              </p>
            </>
          )}
        </>
      )}
      {podeVer && telemetria.isError && <p className={estilos.conexao}>{t.erro}</p>}
    </section>
  );
}

/** Valor que o editor próprio não consegue ler: a correção é pelo texto cru, aqui. */
function temValorIlegivel({ chave, valor }: ParametroAutomacao): boolean {
  switch (destinoDaChave(chave).editor) {
    case "faq": return !lerFaq(valor).valido;
    case "mensagens": return !lerMensagens(valor).valido;
    case "expediente": return lerPeriodos(valor) === null;
    case "fora-expediente": return lerForaDoExpediente(valor) === null;
    default: return false;
  }
}

export function PainelAvancado({ parametros, podeEditar }: { parametros: ParametroAutomacao[]; podeEditar: boolean }) {
  const t = useTextos().automacao.v2.avancado;
  const { marcarPendencia } = useAutomacaoV2();
  const onPendencia = useCallback(
    (chave: string, pendente: boolean) => marcarPendencia(`avancado:${chave}`, pendente),
    [marcarPendencia],
  );
  const itens = parametros.filter((p) => destinoDaChave(p.chave).aba === "avancado" || temValorIlegivel(p));
  return (
    <div className={estilos.paineis}>
      {itens.length === 0 ? <Vazio texto={t.vazio} /> : (
        <Cartao assunto="avancado" titulo={t.titulo} descricao={t.aviso}>
          <fieldset disabled={!podeEditar} className="mt-3 space-y-3">
            {itens.map((parametro) => (
              <LinhaParametro
                key={parametro.chave}
                parametro={parametro}
                editavel={podeEditar && !PARAMETROS_SEM_EFEITO.has(parametro.chave)}
                emBreve={PARAMETROS_SEM_EFEITO.has(parametro.chave)}
                onPendencia={onPendencia}
              />
            ))}
          </fieldset>
        </Cartao>
      )}
    </div>
  );
}
