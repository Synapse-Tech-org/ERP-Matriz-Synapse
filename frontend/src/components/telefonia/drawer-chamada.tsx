"use client";

import { useState } from "react";
import Link from "next/link";
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";

import { IconeFrontendV2, type NomeIconeFrontendV2 } from "@/components/shell/icone-frontend-v2";
import type { TextosTelefonia } from "@/lib/config/schema-telefonia";
import { formatarDuracao, formatarHora } from "@/lib/telefonia/formatacao";
import { isoLocal } from "@/lib/telefonia/periodo";
import type { FonteDeTelefonia } from "@/lib/telefonia/porta";
import type { Chamada, EventoDoCaminho, PassoDoCaminho } from "@/lib/telefonia/tipos";

import { BotaoLigar, ChipCanal, estilos, PilulaStatus, preencher, SeloLead, useTextosTelefonia } from "./apoio";
import { PlayerDeGravacao } from "./player-gravacao";

const DIA = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit" });
const HORA_COM_SEGUNDOS = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit" });

const ICONE_DO_EVENTO: Partial<Record<EventoDoCaminho, NomeIconeFrontendV2>> = {
  iniciada_no_crm: "phone-line",
  chamando_cliente: "time-line",
  recebida_whatsapp: "whatsapp-line",
  recebida_whatsapp_video: "whatsapp-line",
  atendida_por: "check-line",
  atendida_no_ramal: "check-line",
  atendida_no_ramal_por: "check-line",
  cliente_atendeu: "check-line",
  encerrada: "stop-circle-line",
  encerrada_gravada: "stop-circle-line",
  cliente_desligou: "stop-circle-line",
  ninguem_atendeu: "close-line",
  sem_atendimento_em: "close-line",
  desistiu: "close-line",
  cliente_nao_atendeu: "subtract-line",
  interna_nao_atendida: "subtract-line",
  aguardando_retorno: "time-line",
  aguardando_retorno_curto: "time-line",
  ramal_discou: "git-merge-line",
  discado_do_ramal: "phone-line",
  entrou_pela_linha: "router-line",
  grupo_de_toque: "group-line",
  transferida: "share-forward-line",
  caixa_postal: "voiceprint-line",
};

/** Separa "título|detalhe" do catálogo e preenche os valores (segundos viram duração legível). */
export function textoDoPasso(passo: PassoDoCaminho, textos: TextosTelefonia): { titulo: string; detalhe: string } {
  const valores: Record<string, string> = { ...passo.valores };
  for (const chave of ["espera", "duracao"] as const) {
    if (valores[chave] !== undefined) valores[chave] = formatarDuracao(Number(valores[chave]), textos.formatos);
  }
  const [titulo, detalhe = ""] = textos.caminho[passo.evento].split("|");
  return { titulo: preencher(titulo, valores), detalhe: preencher(detalhe, valores) };
}

type Props = {
  chamada: Chamada | null;
  fonte: FonteDeTelefonia;
  podeOuvir: boolean;
  hoje: Date;
  onFechar: () => void;
};

export function DrawerDaChamada({ chamada, fonte, podeOuvir, hoje, onFechar }: Props) {
  const textos = useTextosTelefonia();
  return (
    <DialogPrimitive.Root open={chamada !== null} onOpenChange={(aberto) => !aberto && onFechar()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Backdrop className={estilos.fundoDrawer} />
        <DialogPrimitive.Popup className={estilos.drawer} aria-label={textos.detalhe.rotulo}>
          {chamada && <ConteudoDoDrawer chamada={chamada} fonte={fonte} podeOuvir={podeOuvir} hoje={hoje} />}
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

function ConteudoDoDrawer({ chamada, fonte, podeOuvir, hoje }: Omit<Props, "onFechar" | "chamada"> & { chamada: Chamada }) {
  const textos = useTextosTelefonia();
  const t = textos.detalhe;
  const dur = (s: number) => formatarDuracao(s, textos.formatos);
  const nomeDoCanal = chamada.canal === "interno" ? textos.canais.interna : textos.canais[chamada.canal];
  const direcao = { recebida: t.recebida, feita: t.feita, interna: t.interna }[chamada.direcao];
  const dia = isoLocal(new Date(chamada.inicio)) === isoLocal(hoje) ? t.hoje : DIA.format(new Date(chamada.inicio));
  const quando = preencher(t.quando, { dia, hora: formatarHora(chamada.inicio) });
  const resumo = preencher(t.resumo, { numero: chamada.contato.numero ?? t.semValor, canal: nomeDoCanal, direcao, quando });
  const ouvir = podeOuvir && chamada.temGravacao;
  const rotuloLigar = chamada.canal === "interno"
    ? preencher(t.ligarRamal, { n: chamada.ramal ?? t.semValor })
    : chamada.canal === "whatsapp" ? t.ligarWhatsapp : t.ligarFixo;

  const fatos = [
    { rotulo: t.atendente, valor: chamada.atendente ?? t.ninguem },
    { rotulo: t.ramal, valor: chamada.ramal ?? t.semValor },
    { rotulo: t.canal, valor: chamada.video ? preencher(t.canalVideo, { canal: nomeDoCanal }) : nomeDoCanal },
    { rotulo: t.espera, valor: dur(chamada.esperaSegundos) },
    { rotulo: t.duracao, valor: chamada.duracaoSegundos > 0 ? dur(chamada.duracaoSegundos) : t.semValor },
    { rotulo: t.resultado, valor: textos.status[chamada.status] },
  ];
  const subtituloDoCaminho = chamada.canal === "whatsapp" ? t.caminhoWhatsapp : chamada.canal === "interno" ? t.caminhoInterno : t.caminhoFixo;
  const tecnica = chamada.identificacao.origem === "zapi"
    ? [
      { rotulo: t.idChamada, valor: chamada.identificacao.idDaChamada },
      { rotulo: t.origem, valor: chamada.direcao === "feita" ? t.origemFeita : t.origemRecebida },
      { rotulo: t.fonte, valor: t.fonteZapi },
    ]
    : [
      { rotulo: t.sipCallId, valor: chamada.identificacao.idDaChamada },
      { rotulo: t.encerramento, valor: chamada.identificacao.detalhe },
      { rotulo: t.fonte, valor: t.fonteFspbx },
    ];

  return (
    <>
      <div className={estilos.drawerTopo}>
        <div className={estilos.drawerTopoLinha}>
          <ChipCanal canal={chamada.canal} tamanho="grande" />
          <div>
            <DialogPrimitive.Title className={estilos.drawerTitulo}>
              {chamada.contato.nome}
              {chamada.contato.ehLead && <SeloLead />}
              <PilulaStatus status={chamada.status} />
            </DialogPrimitive.Title>
            <p className={estilos.drawerResumo}>{resumo}</p>
          </div>
          <DialogPrimitive.Close className={estilos.botaoFechar} aria-label={t.fechar}>
            <IconeFrontendV2 nome="close-line" />
          </DialogPrimitive.Close>
        </div>
        <div className={estilos.drawerAcoes}>
          <BotaoLigar
            className={estilos.botaoPrimario}
            rotulo={rotuloLigar}
            alvo={{
              nome: chamada.contato.nome,
              numero: chamada.contato.numero,
              canal: chamada.canal,
              ramal: chamada.canal === "interno" ? chamada.ramal : null,
              ehLead: chamada.contato.ehLead,
            }}
          >
            <IconeFrontendV2 nome="phone-fill" />
            {rotuloLigar}
          </BotaoLigar>
          {chamada.contato.ehLead && <AbrirConversa atendimentoId={chamada.contato.atendimentoId} />}
          {ouvir && <BaixarGravacao chamadaId={chamada.id} fonte={fonte} />}
        </div>
      </div>
      <div className={estilos.drawerCorpo}>
        {ouvir && (
          <PlayerDeGravacao gravacaoId={chamada.id} duracaoSegundos={chamada.duracaoSegundos} fonte={fonte} canal={chamada.canal} variante="grande" />
        )}
        <div className={estilos.fatos}>
          {fatos.map((fato) => (
            <div key={fato.rotulo} className={estilos.fato}>
              <span>{fato.rotulo}</span>
              <strong title={fato.valor}>{fato.valor}</strong>
            </div>
          ))}
        </div>
        <section aria-label={t.caminho}>
          <h3 className={estilos.cartaoTitulo}>{t.caminho}</h3>
          <p className={estilos.cartaoSub}>{subtituloDoCaminho}</p>
          <ol className={`${estilos.passos} mt-3.5`}>
            {chamada.caminho.map((passo, i) => {
              const { titulo, detalhe } = textoDoPasso(passo, textos);
              return (
                <li key={`${passo.evento}-${i}`} className={estilos.passo}>
                  <div className={estilos.passoTrilho}>
                    <span className={estilos.passoPonto} data-tom-passo={passo.tom}>
                      <IconeFrontendV2 nome={ICONE_DO_EVENTO[passo.evento] ?? "time-line"} />
                    </span>
                    <span className={estilos.passoLinha} />
                  </div>
                  <div className={estilos.passoTexto}>
                    <div>
                      <strong>{titulo}</strong>
                      <span className={`${estilos.mono} ${estilos.texto2}`}>
                        {passo.momento ? HORA_COM_SEGUNDOS.format(new Date(passo.momento)) : t.agora}
                      </span>
                    </div>
                    {detalhe && <p>{detalhe}</p>}
                  </div>
                </li>
              );
            })}
          </ol>
        </section>
        <div className={estilos.tecnica}>
          <strong>{t.identificacao}</strong>
          {tecnica.map((linha) => (
            <div key={linha.rotulo}>
              <span>{linha.rotulo}</span>
              <span title={linha.valor}>{linha.valor}</span>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}

function AbrirConversa({ atendimentoId }: { atendimentoId: string | null }) {
  const t = useTextosTelefonia().detalhe;
  const conteudo = (
    <>
      <IconeFrontendV2 nome="chat-smile-2-line" />
      {t.abrirConversa}
    </>
  );
  if (!atendimentoId) {
    return (
      <button type="button" className={estilos.botaoContorno} disabled title={t.abrirConversaIndisponivel}>
        {conteudo}
      </button>
    );
  }
  return (
    <Link href={`/atendimentos?atendimentoId=${encodeURIComponent(atendimentoId)}`} className={estilos.botaoContorno}>
      {conteudo}
    </Link>
  );
}

/** "Baixar" também pede um link novo à fonte; o link nunca fica guardado na tela. */
function BaixarGravacao({ chamadaId, fonte }: { chamadaId: string; fonte: FonteDeTelefonia }) {
  const t = useTextosTelefonia().detalhe;
  const [estado, setEstado] = useState<"parado" | "gerando" | "pronto" | "erro">("parado");

  async function baixar() {
    setEstado("gerando");
    try {
      const url = await fonte.obterUrlDaGravacao(chamadaId);
      if (!fonte.simulaReproducao) {
        const ancora = document.createElement("a");
        ancora.href = url;
        ancora.download = "";
        ancora.rel = "noopener noreferrer";
        ancora.click();
      }
      setEstado("pronto");
    } catch {
      setEstado("erro");
    }
  }

  return (
    <>
      <button type="button" className={estilos.botaoContorno} disabled={estado === "gerando"} onClick={() => void baixar()}>
        <IconeFrontendV2 nome="download-2-line" />
        {t.baixar}
      </button>
      {(estado === "pronto" || estado === "erro") && (
        <p role="status" className={estado === "erro" ? estilos.erroPlayer : `${estilos.texto2} self-center`}>
          {estado === "erro" ? t.baixarErro : t.baixarPronto}
        </p>
      )}
    </>
  );
}
