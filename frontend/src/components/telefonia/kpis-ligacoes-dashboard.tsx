"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { IconeFrontendV2 } from "@/components/shell/icone-frontend-v2";
import { useTextos } from "@/lib/config/textos-provider";
import { somarCanais, taxaDeAtendimento } from "@/lib/telefonia/calculos";
import { formatarNumero, formatarPercentual } from "@/lib/telefonia/formatacao";
import { periodoDoDashboard, type FiltroDoDashboard } from "@/lib/telefonia/periodo-do-dashboard";
import { useFonteDeTelefonia, useHoje, usePainelDaTelefonia } from "@/lib/telefonia/use-telefonia";

import estilos from "./kpis-ligacoes-dashboard.module.css";

/** Mesmo tom das duas métricas no mockup (DashboardV2.dc.html:543-548); o ciano de lá não tem token, a turquesa é a mais próxima. */
const TOM = "var(--v2-turquesa)";

type IconeDoCard = React.ComponentProps<typeof IconeFrontendV2>["nome"];

interface CardDeLigacaoProps {
  chave: "ligacoesClientes" | "ligacoesAtendidas";
  icone: IconeDoCard;
  titulo: string;
  valor: string | null;
  apoio: string;
  carregando: boolean;
  demonstracao: boolean;
}

function CardDeLigacao({ chave, icone, titulo, valor, apoio, carregando, demonstracao }: CardDeLigacaoProps) {
  const textos = useTextos();
  const t = textos.telefonia.dashboard;
  return (
    <Card data-dashboard-kpi={chave} aria-busy={carregando || undefined} style={{ "--tom": TOM } as React.CSSProperties}>
      <CardHeader>
        <span className="shrink-0 text-[var(--tom)]"><IconeFrontendV2 nome={icone} /></span>
        <CardTitle>{titulo}</CardTitle>
        <span data-slot="dashboard-selo-novo">{t.novo}</span>
      </CardHeader>
      <CardContent data-slot="dashboard-kpi-leitura">
        <div>
          <span data-slot="dashboard-kpi-valor" data-testid={`kpi-${chave}`}>{valor ?? textos.dashboard.v2.valorIndisponivel}</span>
          <p className="text-xs text-muted-foreground">{apoio}</p>
          {demonstracao && (
            <span data-slot="dashboard-selo-demonstracao" className={estilos.demonstracao} title={t.demonstracaoAjuda}>
              <IconeFrontendV2 nome="information-line" />
              {t.demonstracao}
              <span className="sr-only">: {t.demonstracaoAjuda}</span>
            </span>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

/**
 * Cards "Ligações de clientes" e "Ligações atendidas" do Dashboard (E236 §7). Leem a mesma porta
 * da tela Telefonia; quem decide a flag é a página. "Ligações de clientes" conta só as recebidas,
 * como diz a nota do mockup; a taxa é atendidas ÷ recebidas (`taxaDeAtendimento`).
 */
export function KpisDeLigacoesDoDashboard({ filtro }: { filtro: FiltroDoDashboard }) {
  const { telefonia: textos, dashboard } = useTextos();
  const t = textos.dashboard;
  const hoje = useHoje();
  const fonte = useFonteDeTelefonia();
  const periodo = periodoDoDashboard(filtro, hoje);
  const painel = usePainelDaTelefonia(fonte.data, periodo, hoje);

  const carregando = fonte.isLoading || painel.isLoading;
  const erro = fonte.isError || painel.isError;
  const demonstracao = fonte.data?.modo === "demonstracao";
  const total = painel.data ? somarCanais(painel.data.metricas.fixo, painel.data.metricas.whatsapp) : null;

  // Sem ligação recebida não há taxa: "sem dado", como os outros percentuais do Dashboard, e não 0%.
  const taxa = total && (total.recebidas > 0 ? formatarPercentual(taxaDeAtendimento(total), textos.formatos) : dashboard.semDado);

  const comum = { carregando, demonstracao };
  return (
    <>
      <CardDeLigacao
        chave="ligacoesClientes"
        icone="phone-fill"
        titulo={t.ligacoes}
        valor={total ? formatarNumero(total.recebidas) : null}
        apoio={erro ? t.erro : t.ligacoesApoio}
        {...comum}
      />
      <CardDeLigacao
        chave="ligacoesAtendidas"
        icone="headphone-fill"
        titulo={t.atendidas}
        valor={taxa}
        apoio={erro ? t.erro : t.atendidasApoio}
        {...comum}
      />
    </>
  );
}
