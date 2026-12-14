"use client";

import { useCallback, useId } from "react";

import { preencher } from "@/components/gestao/apoio";
import { IconeFrontendV2 } from "@/components/shell/icone-frontend-v2";
import { Input } from "@/components/ui/input";
import { SeloEmBreve } from "@/components/ui/selo-em-breve";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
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
import { Vazio } from "./cartao";
import { useAutomacaoV2 } from "./contexto";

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
  const podeAlterar = capacidades.pode("automacao.editar_parametros");
  const telemetria = useTelemetriaAutomacao(podeVer);
  const data = podeVer ? telemetria.data : undefined;
  const t = textos.telemetria;
  return (
    <section className={estilos.resumo} aria-label={v2.resumo.titulo}>
      <div className={estilos.resumoTopo}>
        <span className={estilos.robo}><IconeFrontendV2 nome="robot-2-fill" /></span>
        <div>
          <h2>{v2.resumo.titulo}</h2>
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
          <p className={estilos.conexao} data-conectado={data.crmOnline}>
            <span aria-hidden />{t.statusDoCrm} · {data.crmOnline ? t.online : t.offline}
          </p>
          <p className={estilos.conexao} data-conectado={data.conexaoAutomacaoAtiva}>
            <span aria-hidden />{t.conexaoAutomacao} · {data.conexaoAutomacaoAtiva ? t.conectado : t.desconectado}
          </p>
        </>
      )}
      {podeVer && telemetria.isError && <p className={estilos.conexao}>{t.erro}</p>}
    </section>
  );
}

/** Desenho da aba: os dados ficam no banco da automação e nada é lido nem gravado aqui. */
export function PainelPersonalidade() {
  const textos = useTextos().automacao;
  const t = textos.v2.personalidade;
  const id = useId();
  const limite = 4000;
  return (
    <div className={estilos.paineis}>
      <div className={estilos.alerta}>
        {textos.emBreve && <SeloEmBreve texto={textos.emBreve.selo} className="self-start" />}
        <p>{t.aviso}</p>
      </div>
      <fieldset disabled className={estilos.cartao}>
        <div className={estilos.ajusteEmpilhado}>
          <label htmlFor={`${id}-nome`} className={estilos.ajusteRotulo}>{t.nome}</label>
          <Input id={`${id}-nome`} placeholder={t.nomeExemplo} disabled />
        </div>
        <div className={estilos.ajusteEmpilhado}>
          <label htmlFor={`${id}-instrucoes`} className={estilos.ajusteRotulo}>{t.instrucoes}</label>
          <div className={estilos.campo}>
            <Textarea id={`${id}-instrucoes`} rows={6} maxLength={limite} placeholder={t.instrucoesExemplo} disabled />
            <span className={estilos.contador}>{preencher(textos.v2.comum.contador, { atual: 0, maximo: limite })}</span>
          </div>
        </div>
        {[
          { nome: "tom", rotulo: t.tom, opcoes: Object.entries(t.tons) },
          { nome: "tamanho", rotulo: t.tamanho, opcoes: Object.entries(t.tamanhos) },
        ].map((grupo) => (
          <fieldset key={grupo.nome} className={estilos.ajusteEmpilhado}>
            <legend className={estilos.ajusteRotulo}>{grupo.rotulo}</legend>
            <div className={estilos.opcoes}>
              {grupo.opcoes.map(([valor, rotulo]) => (
                <label key={valor}><input type="radio" name={`${id}-${grupo.nome}`} value={valor} disabled />{rotulo}</label>
              ))}
            </div>
          </fieldset>
        ))}
      </fieldset>
    </div>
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
      <p className={estilos.alerta}>{t.aviso}</p>
      {itens.length === 0 ? <Vazio texto={t.vazio} /> : (
        <fieldset disabled={!podeEditar} className={estilos.cartao}>
          <div className="space-y-3">
            {itens.map((parametro) => (
              <LinhaParametro
                key={parametro.chave}
                parametro={parametro}
                editavel={podeEditar && !PARAMETROS_SEM_EFEITO.has(parametro.chave)}
                emBreve={PARAMETROS_SEM_EFEITO.has(parametro.chave)}
                onPendencia={onPendencia}
              />
            ))}
          </div>
        </fieldset>
      )}
    </div>
  );
}
