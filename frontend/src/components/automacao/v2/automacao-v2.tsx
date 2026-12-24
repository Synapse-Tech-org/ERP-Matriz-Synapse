"use client";

import type { ReactNode } from "react";

import { useConfirmacaoDeDescarte, useProtecaoDeSaida } from "@/components/gestao/apoio";
import { ErroDeCarregamento } from "@/components/ui/erro-de-carregamento";
import { useAuthStore } from "@/lib/auth/auth-store";
import { useConfiguracaoAutomacao } from "@/lib/automacao/use-automacao";
import { useContagemDeProdutos } from "@/lib/produtos/use-produtos";
import { useTextos } from "@/lib/config/textos-provider";
import { useCapacidades } from "@/lib/gestao/use-capacidades";

import estilos from "../automacao-v2.module.css";
import { ABA_PADRAO, MolduraAutomacaoV2, type AbaAutomacaoV2 } from "../moldura-automacao-v2";
import { CartaoDeAjustes } from "./cartao-de-ajustes";
import { ProvedorDaAutomacaoV2, useAutomacaoV2 } from "./contexto";
import { PainelConhecimento, PainelFunilEComandos, PainelRegrasDeEnvio, PainelSistema, type PropsDoPainel } from "./paineis";
import { PainelAvancado, ResumoAutomacao } from "./paineis-simples";
import { PainelDistribuicao } from "./painel-distribuicao";
import { PainelPersonalidade } from "./painel-personalidade";
import { PainelProdutos } from "./produtos/painel-produtos";
import { useContagensDoMenu, type ContagensDoMenu } from "./use-contagens-do-menu";

/** Painéis que já existiam e são montados pela página (regras de follow-up e fidelização, abas clínicas). */
export interface PaineisExistentes {
  followUp: ReactNode;
  fidelizacao: ReactNode;
  observacoesConsultas: ReactNode;
  confirmacoesConsultas: ReactNode;
}

interface Props {
  aba: AbaAutomacaoV2;
  clinica: boolean;
  /** Flag `automacao_produtos`: desligada, a aba não existe e `?aba=produtos` cai no padrão. */
  produtos?: boolean;
  onSelecionar: (aba: AbaAutomacaoV2) => void;
  paineis: PaineisExistentes;
}

export function AutomacaoV2(props: Props) {
  return (
    <ProvedorDaAutomacaoV2>
      {props.produtos ? <ConteudoComProdutos {...props} /> : <Conteudo {...props} />}
    </ProvedorDaAutomacaoV2>
  );
}

/** A contagem do catálogo só é consultada com a flag ligada (sem flag a rota responde 404). */
function ConteudoComProdutos(props: Props) {
  const contagem = useContagemDeProdutos().data;
  return <Conteudo {...props} contagemDeProdutos={contagem ? String(contagem.total) : undefined} />;
}

function Conteudo({ aba, clinica, produtos = false, contagemDeProdutos, onSelecionar, paineis }: Props & { contagemDeProdutos?: string }) {
  const textos = useTextos();
  const t = textos.automacao;
  const capacidades = useCapacidades();
  const administrador = useAuthStore((estado) => estado.papel) === "ADMINISTRADOR";
  const { temPendencia } = useAutomacaoV2();
  const contagensDaAutomacao = useContagensDoMenu();
  const contagens: ContagensDoMenu & { produtos?: string } = { ...contagensDaAutomacao, ...(contagemDeProdutos && { produtos: contagemDeProdutos }) };
  const dialogoDeSaida = useProtecaoDeSaida(temPendencia, textos.gestao);
  const descarte = useConfirmacaoDeDescarte(temPendencia, textos.gestao);
  const abaClinica = aba === "observacoesConsultas" || aba === "confirmacoesConsultas";
  const indisponivel = (abaClinica && (!clinica || !t[aba])) || (aba === "avancado" && !administrador) || (aba === "produtos" && !produtos);
  const atual: AbaAutomacaoV2 = indisponivel ? ABA_PADRAO : aba;
  // O catálogo tem permissão própria; as outras abas seguem a dos parâmetros.
  const podeEditar = capacidades.pode(atual === "produtos" ? "automacao.produtos" : "automacao.editar_parametros");
  const somenteLeitura = atual === "produtos" ? t.v2.produtos.somenteLeitura : t.v2.comum.somenteLeitura;

  function selecionar(nova: AbaAutomacaoV2) {
    if (nova !== atual) descarte.executar(() => onSelecionar(nova));
  }

  return (
    <MolduraAutomacaoV2 aba={atual} clinica={clinica} administrador={administrador} produtos={produtos} contagens={contagens} onSelecionar={selecionar} resumo={<ResumoAutomacao />}>
      {!podeEditar && <p role="status" className={estilos.somenteLeitura}>{somenteLeitura}</p>}
      {/* `key`: rascunho de uma aba não sobrevive à troca para outra. */}
      <PainelDaAba
        key={atual}
        aba={atual}
        paineis={paineis}
        podeEditar={podeEditar}
        onAbrirAba={selecionar}
        onAbrirAvancado={administrador ? () => selecionar("avancado") : undefined}
      />
      {dialogoDeSaida}
      {descarte.dialogo}
    </MolduraAutomacaoV2>
  );
}

function PainelDaAba({ aba, paineis, podeEditar, onAbrirAba, onAbrirAvancado }: {
  aba: AbaAutomacaoV2;
  paineis: PaineisExistentes;
  podeEditar: boolean;
  onAbrirAba: (aba: AbaAutomacaoV2) => void;
  onAbrirAvancado?: () => void;
}) {
  const textos = useTextos().automacao;
  const parametros = useConfiguracaoAutomacao();

  if (aba === "observacoesConsultas" || aba === "confirmacoesConsultas") return paineis[aba];
  // O catálogo não depende dos parâmetros da automação.
  if (aba === "produtos") return <PainelProdutos podeEditar={podeEditar} />;

  // Follow-up e fidelização têm regras próprias: aparecem mesmo que a lista de parâmetros falhe.
  if (aba === "followUp" || aba === "fidelizacao") {
    return (
      <div className={estilos.paineis}>
        {parametros.isError && <ErroDeCarregamento mensagem={textos.v2.comum.erroCarregar} onTentarNovamente={() => parametros.refetch()} />}
        <CartaoDeAjustes
          grupo={aba === "followUp" ? "followUpEnvio" : "fidelizacaoEnvio"}
          parametros={parametros.data ?? []}
          podeEditar={podeEditar}
        />
        {paineis[aba]}
      </div>
    );
  }

  if (parametros.isLoading) return <p role="status" className={estilos.carregando}>{textos.v2.comum.carregando}</p>;
  if (parametros.isError || !parametros.data) {
    return <ErroDeCarregamento mensagem={textos.v2.comum.erroCarregar} onTentarNovamente={() => parametros.refetch()} />;
  }

  const props: PropsDoPainel = { parametros: parametros.data, podeEditar, onAbrirAba, onAbrirAvancado };
  switch (aba) {
    case "personalidade": return <PainelPersonalidade {...props} />;
    case "geral": return <PainelFunilEComandos {...props} />;
    case "conhecimento": return <PainelConhecimento {...props} />;
    case "distribuicao": return <PainelDistribuicao {...props} />;
    case "sistema": return <PainelSistema {...props} />;
    case "envio": return <PainelRegrasDeEnvio {...props} />;
    case "avancado": return <PainelAvancado parametros={parametros.data} podeEditar={podeEditar} />;
  }
}
