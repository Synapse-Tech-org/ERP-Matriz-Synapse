"use client";

import { useEffect, useLayoutEffect, useState } from "react";
import { usePathname } from "next/navigation";

import { SinalizadorShellPronto } from "@/components/auth/sinalizador-shell-pronto";
import { AvisoContaTeste } from "@/components/auth/aviso-conta-teste";
import { NavegacaoInferior } from "@/components/shell/navegacao-inferior";
import { ProvedorDeLigacao } from "@/components/telefonia/janela/provedor-de-ligacao";
import { Sidebar } from "@/components/shell/sidebar";
import { useAuthStore } from "@/lib/auth/auth-store";
import { ProvedorConversaEmTelaCheia, useConversaEmTelaCheia } from "@/lib/navegacao/conversa-em-tela-cheia";
import { useTelaEstreita } from "@/lib/navegacao/tela-estreita";
import { cn } from "@/lib/utils";
import { useFuncionalidadesHabilitadas } from "@/lib/config/use-funcionalidades";
import { FLAG_TELEFONIA } from "@/lib/telefonia/use-telefonia";
import { useDensidadeDasListas } from "@/lib/config/preferencia-densidade";
import { usePreferenciasAparencia } from "@/lib/config/preferencias-aparencia";
import { fonteFrontendV2 } from "@/lib/config/fonte-frontend-v2";
import estilosV2 from "./shell-v2.module.css";

import { estiloDaLarguraDoSlot, useExpansaoDaSidebar } from "./expansao-da-sidebar";

const ROTAS_RECURSOS_V2 = new Set(["/templates-whatsapp", "/tags", "/mensagens-programadas", "/lembretes"]);

const ROTAS_GESTAO_V2 = new Set(["/gestao", "/campanhas", "/automacao", "/administracao", "/feedbacks", "/cancelamentos"]);

export function ShellComSidebar({ children }: { children: React.ReactNode }) {
  return (
    <ProvedorConversaEmTelaCheia>
      <LigacaoNoShell>
        <ShellInterno>{children}</ShellInterno>
      </LigacaoNoShell>
    </ProvedorConversaEmTelaCheia>
  );
}

/**
 * Janela de ligação (E236 §5) acima das rotas: a ligação não cai ao trocar de página. Só com a flag
 * `telefonia`; a consulta de flags é a mesma do shell (mesma chave, sem requisição a mais) e não
 * roda com o token provisório da troca de senha.
 */
function LigacaoNoShell({ children }: { children: React.ReactNode }) {
  const precisaTrocarSenha = useAuthStore((estado) => estado.precisaTrocarSenha);
  const funcionalidades = useFuncionalidadesHabilitadas(!precisaTrocarSenha);
  const ligada = !precisaTrocarSenha && (funcionalidades.data?.includes(FLAG_TELEFONIA) ?? false);
  return <ProvedorDeLigacao ligada={ligada}>{children}</ProvedorDeLigacao>;
}

function ShellInterno({ children }: { children: React.ReactNode }) {
  const expansao = useExpansaoDaSidebar();
  const pathname = usePathname();
  const naTrocaDeSenha = pathname === "/trocar-senha";
  const precisaTrocarSenha = useAuthStore((estado) => estado.precisaTrocarSenha);
  const { compacta } = useDensidadeDasListas();
  const { escuro, paleta, destaque, tamanho } = usePreferenciasAparencia();
  // Layout effect: o shell só monta no cliente, e a marca precisa estar no <html> antes da primeira
  // pintura, senão quem escolheu uma cor vê por um quadro a paleta da instância.
  useLayoutEffect(() => {
    const raiz = document.documentElement;
    raiz.classList.toggle("dark", escuro);
    raiz.dataset.paleta = paleta;
    raiz.dataset.corDestaque = destaque;
    raiz.dataset.tamanhoTexto = tamanho.valor;
    return () => {
      raiz.classList.remove("dark");
      delete raiz.dataset.paleta;
      delete raiz.dataset.corDestaque;
      delete raiz.dataset.tamanhoTexto;
    };
  }, [escuro, paleta, destaque, tamanho.valor]);
  const funcionalidades = useFuncionalidadesHabilitadas(!precisaTrocarSenha);
  const dashboardV2 = funcionalidades.data?.includes("dashboard_layout_v2") ?? false;
  const atendimentosV2 = funcionalidades.data?.includes("atendimentos_layout_v2") ?? false;
  const [dashboardFixada, setDashboardFixada] = useState<boolean | null>(null);
  const noDashboard = pathname === "/dashboard";
  const secao = "/" + pathname.split("/")[1];
  const visualV2 = pathname === "/configuracoes" || naTrocaDeSenha
    || (noDashboard && dashboardV2)
    || ((pathname === "/atendimentos" || pathname === "/chat-interno") && atendimentosV2)
    || (pathname === "/relatorios" && funcionalidades.data?.includes("relatorios"))
    || (pathname === "/banco-arquivos" && funcionalidades.data?.includes("banco_arquivos"))
    || (["/cancelamentos", "/automacao", "/agenda", "/agenda-consultas"].includes(pathname) && funcionalidades.data?.includes("variante_clinica"))
    || (pathname === "/agenda" && funcionalidades.data?.includes("agenda_layout_v2"))
    || (pathname === "/mensagens-rapidas" && funcionalidades.data?.includes("mensagens_rapidas_layout_v2"))
    || (ROTAS_RECURSOS_V2.has(pathname) && funcionalidades.data?.includes("recursos_layout_v2"))
    || (ROTAS_GESTAO_V2.has(secao) && funcionalidades.data?.includes("gestao_layout_v2"));
  // Menus e seletores abrem em portal, fora do canvas: a marca no <html> permite estilizá-los no V2.
  useEffect(() => {
    const raiz = document.documentElement;
    if (visualV2) raiz.dataset.visual = "v2";
    else delete raiz.dataset.visual;
    return () => { delete raiz.dataset.visual; };
  }, [visualV2]);
  const fixada = noDashboard ? dashboardFixada ?? !dashboardV2 : expansao.fixada;
  const expandida = noDashboard ? fixada || expansao.expandida : expansao.expandida;
  const alternarFixacao = noDashboard
    ? () => setDashboardFixada((atual) => !(atual ?? !dashboardV2))
    : expansao.alternarFixacao;
  const telaEstreita = useTelaEstreita();
  const { ativa: conversaEmTelaCheia } = useConversaEmTelaCheia();
  const mostrarBarraInferior = !precisaTrocarSenha && telaEstreita && !conversaEmTelaCheia;

  // Sem as flags ainda não dá para saber se a tela é V1 ou V2: desenhar já seria mostrar o
  // layout antigo por um instante no F5 e trocar logo depois. Com erro, segue no layout padrão.
  // Troca de senha já é V2. O token provisório não pode consultar flags e, ao adotar o
  // token normal, esperar a consulta desmontaria o formulário antes da etapa de primeiro acesso.
  if (funcionalidades.isPending && !naTrocaDeSenha) {
    return (
      <div className="flex min-h-0 flex-1 bg-[var(--fundo-canvas)]" data-slot="page-canvas" aria-busy="true">
        <SinalizadorShellPronto />
      </div>
    );
  }

  return (
    <div
      className={cn("flex min-h-0 flex-1 overflow-hidden bg-[var(--fundo-canvas)]", visualV2 && [estilosV2.canvas, fonteFrontendV2.variable])}
      data-slot="page-canvas"
      data-densidade={visualV2 && compacta ? "compacta" : undefined}
    >
      {!precisaTrocarSenha && !telaEstreita && (
        <div
          className="relative h-full shrink-0"
          style={visualV2
            ? { ...estiloDaLarguraDoSlot(fixada), width: fixada ? 288 : 88 }
            : estiloDaLarguraDoSlot(fixada)}
          data-slot="sidebar-slot"
          data-fixada={fixada ? "true" : "false"}
          data-expandida={expandida ? "true" : "false"}
          data-sobreposta={expandida && !fixada ? "true" : "false"}
        >
          <Sidebar
            visualV2={visualV2}
            retraida={!expandida}
            fixada={fixada}
            onAlternar={alternarFixacao}
            onPonteiroEntrar={expansao.aoPonteiroEntrar}
            onPonteiroSair={expansao.aoPonteiroSair}
            onFocoDentro={expansao.aoFocoDentro}
            onFocoFora={expansao.aoFocoFora}
          />
        </div>
      )}
      <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        {!precisaTrocarSenha && <AvisoContaTeste />}
        {/*
          `[&>*]:shrink-0` é o que faz esta superfície ROLAR de verdade, e não é cosmético.
          Como o <main> é um flex column com altura definida, todo filho direto nasce com
          `flex-shrink: 1`: quando o conteúdo da página passa da altura da tela, o Flexbox
          ENCOLHE o filho até caber em vez de deixá-lo transbordar, e o encolhimento cascateia
          para os filhos dele — o último cartão do Dashboard chegava a 32px de altura com 282px
          de conteúdo, cortado pelo `overflow-hidden` do próprio Card. O resultado é o pior dos
          dois mundos: quase nada rola (scrollHeight 939 vs clientHeight 760) e o fim da página
          some. O `overflow-hidden` do page-canvas não tinha parte nisso — o corte acontecia
          dentro do <main>, antes de chegar lá.

          Com `shrink-0`, o filho fica no tamanho natural do conteúdo e o <main> rola. Páginas de
          painel (Atendimentos) não mudam: a raiz delas usa `h-full flex-1` (flex-basis 0 +
          grow 1), então continua resolvendo exatamente para a altura do <main> — o shrink nunca
          participava daquele cálculo, e a rolagem interna dos painéis segue intacta.
        */}
        <main
          className={cn(
            "flex h-full min-h-0 flex-1 flex-col overflow-y-auto [&>*]:shrink-0",
            mostrarBarraInferior && "pb-[calc(4.5rem+env(safe-area-inset-bottom,0px))]",
          )}
          data-slot="page-surface"
        >
          {children}
        </main>
        {mostrarBarraInferior && <NavegacaoInferior />}
        <SinalizadorShellPronto />
      </div>
    </div>
  );
}
