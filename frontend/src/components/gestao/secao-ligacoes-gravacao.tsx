"use client";

import type { ReactNode } from "react";
import { ArrowUpRight, Phone } from "lucide-react";

import { IconeFrontendV2, type NomeIconeFrontendV2 } from "@/components/shell/icone-frontend-v2";
import { useTextosTelefonia } from "@/components/telefonia/apoio";
import { Button } from "@/components/ui/button";
import { ErroDeCarregamento } from "@/components/ui/erro-de-carregamento";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { modoDaConfiguracao } from "@/lib/telefonia/gravacao";
import type { CanalDeCliente, ConfiguracaoDeGravacao, ModoDeGravacao } from "@/lib/telefonia/tipos";
import { useConfiguracaoDeGravacao, useFonteDeTelefonia, useSalvarConfiguracaoDeGravacao } from "@/lib/telefonia/use-telefonia";
import { cn } from "@/lib/utils";

import { LinhaConfiguracao, SecaoConfiguracoes } from "./campos-configuracoes-gerais";

type Textos = ReturnType<typeof useTextosTelefonia>["gestao"];

/** Prévia da janela (GestaoV2.dc.html:740-745): ícone, travado e tom de cada modo. */
const PREVIA: Record<ModoDeGravacao, { icone: NomeIconeFrontendV2; travado: boolean; tom: "gravando" | "desligado" | "inativo" }> = {
  livre: { icone: "record-circle-fill", travado: false, tom: "gravando" },
  obrigatoria: { icone: "record-circle-fill", travado: true, tom: "gravando" },
  manual: { icone: "record-circle-line", travado: false, tom: "desligado" },
  desligada: { icone: "record-circle-line", travado: true, tom: "inativo" },
};

const TOM_DA_PREVIA = {
  gravando: "bg-[var(--chamada-perdida-suave)] text-[var(--chamada-perdida-texto)]",
  desligado: "bg-card text-foreground ring-1 ring-border shadow-xs",
  inativo: "bg-muted text-muted-foreground",
} as const;

const PRAZOS = ["d90", "d180", "d365", "d730", "d1825"] as const;

/**
 * Gestão › Configurações gerais › "Ligações e gravação" (E236 §7), só com a flag `telefonia`.
 * O endpoint de configurações só atualiza chave que já existe (ConfiguracaoAutomacaoController,
 * PUT /{chave} → 404), então as regras ficam na fonte da Telefonia: na demonstração valem só nesta
 * aba e a seção diz isso. "Salvo" só aparece quando a fonte confirma que guardou.
 */
export function SecaoLigacoesEGravacao({ editavel, onAbrirPerfis }: { editavel: boolean; onAbrirPerfis: () => void }) {
  const t = useTextosTelefonia().gestao;
  const fonte = useFonteDeTelefonia();
  const configuracao = useConfiguracaoDeGravacao(fonte.data);
  const salvar = useSalvarConfiguracaoDeGravacao(fonte.data);

  const selos = (
    <>
      <span data-slot="selo-novo" className="rounded-full bg-accent px-2 py-0.5 text-[10.5px] font-semibold text-accent-foreground">{t.novo}</span>
      {fonte.data?.modo === "demonstracao" ? (
        <span role="status" title={t.naoSalvoAjuda} data-slot="gravacao-nao-salvo"
          className="rounded-full bg-[var(--chamada-caixa-suave)] px-2 py-0.5 text-[10.5px] font-semibold text-[var(--chamada-caixa-texto)]">
          {t.naoSalvo}
        </span>
      ) : salvar.data?.persistida && (
        <span role="status" className="rounded-full bg-muted px-2 py-0.5 text-[10.5px] font-semibold text-muted-foreground">{t.salvo}</span>
      )}
    </>
  );

  let conteudo: ReactNode;
  if (fonte.isError || configuracao.isError) {
    conteudo = <div className="py-4"><ErroDeCarregamento mensagem={t.erro} onTentarNovamente={() => void (fonte.isError ? fonte.refetch() : configuracao.refetch())} /></div>;
  } else if (!configuracao.data) {
    conteudo = <div className="py-4"><Skeleton className="h-40 w-full rounded-xl" /></div>;
  } else {
    conteudo = (
      <Regras configuracao={configuracao.data} textos={t} bloqueado={!editavel || salvar.isPending}
        erro={salvar.isError} onAlterar={(nova) => salvar.mutate(nova)} onAbrirPerfis={onAbrirPerfis} />
    );
  }

  return (
    <SecaoConfiguracoes icone={Phone} titulo={t.titulo} descricao={t.descricao} selos={selos}>
      <div data-slot="ligacoes-e-gravacao">{conteudo}</div>
    </SecaoConfiguracoes>
  );
}

function Regras({ configuracao, textos: t, bloqueado, erro, onAlterar, onAbrirPerfis }: {
  configuracao: ConfiguracaoDeGravacao; textos: Textos; bloqueado: boolean; erro: boolean;
  onAlterar: (nova: ConfiguracaoDeGravacao) => void; onAbrirPerfis: () => void;
}) {
  const modo = modoDaConfiguracao(configuracao);
  const grava = modo !== "desligada";
  const alterar = (mudanca: Partial<ConfiguracaoDeGravacao>) => onAlterar({ ...configuracao, ...mudanca });
  const alternarCanal = (canal: CanalDeCliente) => alterar({ canais: { ...configuracao.canais, [canal]: !configuracao.canais[canal] } });

  return (
    <div className="divide-y">
      <LinhaConfiguracao
        titulo={t.gravarPorPadrao}
        descricao={t.gravarPorPadraoDescricao}
        erro={erro ? t.erroSalvar : null}
        controle={<Switch checked={configuracao.gravarPorPadrao} disabled={bloqueado} aria-label={t.gravarPorPadrao}
          onCheckedChange={(valor) => alterar({ gravarPorPadrao: valor })} />}
      >
        {configuracao.gravarPorPadrao ? (
          <LinhaFilha titulo={t.podeDesligar} descricao={t.podeDesligarDescricao} ligado={configuracao.atendentePodeDesligar}
            bloqueado={bloqueado} onAlternar={(valor) => alterar({ atendentePodeDesligar: valor })} />
        ) : (
          <LinhaFilha titulo={t.podeGravar} descricao={t.podeGravarDescricao} ligado={configuracao.atendentePodeGravar}
            bloqueado={bloqueado} onAlternar={(valor) => alterar({ atendentePodeGravar: valor })} />
        )}
      </LinhaConfiguracao>

      <LinhaConfiguracao titulo={t.previa}>
        <Previa modo={modo} textos={t} />
      </LinhaConfiguracao>

      {grava && (
        <>
          <LinhaConfiguracao titulo={t.canais} descricao={t.canaisDescricao} controle={(
            <div className="flex flex-wrap gap-2" role="group" aria-label={t.canais}>
              <ChipDeCanal rotulo={t.canalFixo} icone="phone-line" ligado={configuracao.canais.fixo} bloqueado={bloqueado} onAlternar={() => alternarCanal("fixo")} />
              <ChipDeCanal rotulo={t.canalWhatsapp} icone="whatsapp-line" ligado={configuracao.canais.whatsapp} bloqueado={bloqueado} onAlternar={() => alternarCanal("whatsapp")} />
            </div>
          )} />
          <ItemEmPausa titulo={t.aviso} descricao={t.avisoDescricao} textos={t}
            controle={<Switch checked={false} disabled aria-label={t.aviso} />} />
          <ItemEmPausa titulo={t.guarda} descricao={t.guardaDescricao} textos={t} controle={(
            <div className="inline-flex flex-wrap gap-0.5 rounded-[10px] bg-muted p-[3px]" role="group" aria-label={t.guarda}>
              {PRAZOS.map((prazo) => (
                <button key={prazo} type="button" disabled aria-pressed={false}
                  className="h-[30px] cursor-not-allowed rounded-lg px-3 text-[12.5px] font-medium text-muted-foreground opacity-70">
                  {t.prazos[prazo]}
                </button>
              ))}
            </div>
          )} />
          <ItemEmPausa titulo={t.transcricao} descricao={t.transcricaoDescricao} textos={t} beta
            controle={<Switch checked={false} disabled aria-label={t.transcricao} />} />
        </>
      )}

      <LinhaConfiguracao titulo={t.quemOuve} descricao={t.quemOuveDescricao} controle={(
        <Button variant="outline" size="sm" onClick={onAbrirPerfis}>
          {t.abrirPerfis}
          <ArrowUpRight className="size-4 text-muted-foreground" aria-hidden />
        </Button>
      )} />
    </div>
  );
}

function LinhaFilha({ titulo, descricao, ligado, bloqueado, onAlternar }: {
  titulo: string; descricao: string; ligado: boolean; bloqueado: boolean; onAlternar: (valor: boolean) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
      <div className="min-w-0 flex-[1_1_240px]">
        <p className="text-[13.5px] font-semibold">{titulo}</p>
        <p className="mt-0.5 text-[13px] leading-relaxed text-muted-foreground">{descricao}</p>
      </div>
      <Switch checked={ligado} disabled={bloqueado} aria-label={titulo} onCheckedChange={onAlternar} />
    </div>
  );
}

function Previa({ modo, textos: t }: { modo: ModoDeGravacao; textos: Textos }) {
  const previa = PREVIA[modo];
  return (
    <div className="flex items-center gap-3.5" data-slot="previa-gravacao" data-modo={modo}>
      <span className={cn("grid size-11 flex-none place-items-center rounded-full text-[19px]", TOM_DA_PREVIA[previa.tom])}>
        <IconeFrontendV2 nome={previa.icone} />
      </span>
      <div className="min-w-0">
        <p className="flex items-center gap-1.5 text-[13px] font-semibold">
          {t.modos[modo]}
          {previa.travado && (
            <span role="img" aria-label={t.travado} title={t.travado} className="text-[13px] text-muted-foreground">
              <IconeFrontendV2 nome="lock-line" />
            </span>
          )}
        </p>
        <p className="mt-0.5 text-[12.5px] leading-relaxed text-muted-foreground">{t.modos[`${modo}Descricao`]}</p>
      </div>
    </div>
  );
}

function ChipDeCanal({ rotulo, icone, ligado, bloqueado, onAlternar }: {
  rotulo: string; icone: NomeIconeFrontendV2; ligado: boolean; bloqueado: boolean; onAlternar: () => void;
}) {
  return (
    <button type="button" aria-pressed={ligado} disabled={bloqueado} onClick={onAlternar}
      className={cn(
        "inline-flex h-[34px] items-center gap-1.5 rounded-[10px] border px-3 text-[13px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60",
        ligado ? "border-primary bg-[color-mix(in_srgb,var(--primary)_6%,var(--card))] text-[color-mix(in_srgb,var(--primary)_65%,var(--foreground))]" : "border-border bg-card text-muted-foreground",
      )}>
      <IconeFrontendV2 nome={ligado ? "checkbox-circle-fill" : icone} />
      {rotulo}
    </button>
  );
}

/** ⏸ do mockup: aparece igual, desabilitado e sem função (E236 §1, "não programar"). */
function ItemEmPausa({ titulo, descricao, controle, textos: t, beta = false }: {
  titulo: string; descricao: string; controle: ReactNode; textos: Textos; beta?: boolean;
}) {
  return (
    <div className="py-4" data-slot="configuracao-em-pausa" aria-disabled="true">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <div className="min-w-0 flex-[1_1_240px]">
          <p className="flex flex-wrap items-center gap-2 text-sm font-semibold">
            {titulo}
            {beta && <span className="rounded-full bg-accent px-2 py-0.5 text-[10.5px] font-semibold text-accent-foreground">{t.beta}</span>}
            <span role="img" aria-label={t.emPausa} title={t.emPausaAjuda}
              className="grid size-[22px] place-items-center rounded-full bg-[var(--chamada-caixa-suave)] text-[15px] text-[var(--chamada-caixa-texto)]">
              <IconeFrontendV2 nome="pause-circle-line" />
            </span>
          </p>
          <p className="mt-0.5 text-[13px] leading-relaxed text-muted-foreground">{descricao}</p>
        </div>
        <div className="max-w-full flex-none">{controle}</div>
      </div>
    </div>
  );
}
