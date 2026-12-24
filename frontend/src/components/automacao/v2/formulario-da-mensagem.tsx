"use client";

import { useId, useRef } from "react";

import { preencher } from "@/components/gestao/apoio";
import { IconeFrontendV2 } from "@/components/shell/icone-frontend-v2";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { emBranco } from "@/lib/automacao/conteudo-faq";
import {
  limiteDoTexto, temTextoPadrao, variaveisNaoFornecidas, variaveisUsadas, type EventoDeMensagem, type ItemMensagem,
} from "@/lib/automacao/conteudo-mensagens";
import type { TextosAutomacaoV2 } from "@/lib/config/textos-automacao-v2.padrao";
import { useTextos } from "@/lib/config/textos-provider";

import elementos from "./elementos.module.css";
import { ICONE_DA_MENSAGEM, TOM_DA_ETAPA } from "./identidade";
import estilos from "./mensagens.module.css";

interface Props {
  evento: EventoDeMensagem;
  item: ItemMensagem | undefined;
  texto: string;
  sujo: boolean;
  tentouLigarVazia: boolean;
  podeEditar: boolean;
  ocupado: boolean;
  onEditar: (texto: string) => void;
  onAlternar: (ativo: boolean) => void;
}

/** O que acontece hoje neste momento quando a mensagem não está ligada. */
function semEnvio(evento: EventoDeMensagem, item: ItemMensagem | undefined, t: TextosAutomacaoV2["mensagens"]): string {
  const padrao = temTextoPadrao(evento.chave) ? t.textosPadrao[evento.chave] : null;
  if (!item) return padrao ? preencher(t.semTextoProprio, { texto: padrao }) : t.naoConfigurada;
  return padrao ? preencher(t.desligadaComPadrao, { texto: padrao }) : t.desligada;
}

export function FormularioDaMensagem({ evento, item, texto, sujo, tentouLigarVazia, podeEditar, ocupado, onEditar, onAlternar }: Props) {
  const t = useTextos().automacao.v2.mensagens;
  const id = useId();
  const campo = useRef<HTMLTextAreaElement>(null);
  const { nome, quando } = t.eventos[evento.chave];
  const ligada = item?.ativo ?? false;
  const limite = limiteDoTexto(evento.chave, item?.texto ?? "");
  const vazio = emBranco(texto);
  const erro = tentouLigarVazia && vazio ? t.erroAtivaVazia
    : sujo && vazio ? t.erroTextoVazio
    : texto.length > limite ? preencher(t.erroLimite, { maximo: limite })
    : null;

  /** Insere o marcador onde está o cursor, no formato `{{variavel}}`. */
  function inserir(variavel: string) {
    const marcador = `{{${variavel}}}`;
    const inicio = campo.current?.selectionStart ?? texto.length;
    const fim = campo.current?.selectionEnd ?? inicio;
    onEditar(texto.slice(0, inicio) + marcador + texto.slice(fim));
    requestAnimationFrame(() => {
      campo.current?.focus();
      campo.current?.setSelectionRange(inicio + marcador.length, inicio + marcador.length);
    });
  }

  return (
    <section className={estilos.formulario} aria-labelledby={`${id}-nome`} data-evento-aberto={evento.chave}>
      <header>
        <span className={`${elementos.tom} ${elementos.selo} ${estilos.iconeDoTitulo}`} data-tom={TOM_DA_ETAPA[evento.etapa]}>
          <IconeFrontendV2 nome={ICONE_DA_MENSAGEM[evento.chave]} />
        </span>
        <div>
          <p>{t.etapas[evento.etapa]}</p>
          <h2 id={`${id}-nome`}>{nome}</h2>
        </div>
        <span className={estilos.situacao} data-ligada={ligada}>{ligada ? t.situacaoLigada : t.situacaoDesligada}</span>
        <Switch aria-label={preencher(t.ativa, { nome })} checked={ligada} disabled={!podeEditar || ocupado} onCheckedChange={onAlternar} />
      </header>

      <h3>{t.quandoTitulo}</h3>
      <div className={estilos.quando}>
        <IconeFrontendV2 nome="flashlight-line" />
        <p>{quando}</p>
      </div>
      {evento.somenteFila && <p className={estilos.nota}>{t.somenteFila}</p>}

      <label htmlFor={`${id}-texto`}>{t.texto}</label>
      <Textarea
        ref={campo}
        id={`${id}-texto`}
        rows={6}
        maxLength={limite}
        value={texto}
        disabled={!podeEditar || ocupado}
        aria-invalid={erro !== null}
        aria-describedby={`${id}-apoio${erro ? ` ${id}-erro` : ""}`}
        onChange={(mudanca) => onEditar(mudanca.target.value)}
      />
      <div id={`${id}-apoio`} className={estilos.apoio}>
        <span>{evento.variaveis.length > 0 ? t.variaveisTitulo : t.semVariaveis}</span>
        <span>{preencher(t.caracteres, { total: texto.length })}</span>
      </div>
      {evento.variaveis.length > 0 && (
        <div className={estilos.variaveis}>
          {evento.variaveis.map((variavel) => (
            <button
              key={variavel}
              type="button"
              disabled={!podeEditar || ocupado}
              aria-label={preencher(t.inserir, { variavel: t.variaveis[variavel] })}
              onClick={() => inserir(variavel)}
            >
              <code>{`{{${variavel}}}`}</code>{t.variaveis[variavel]}
            </button>
          ))}
        </div>
      )}
      {erro && <p id={`${id}-erro`} role="alert" className={estilos.erro}>{erro}</p>}
      <AvisosDoTexto evento={evento} texto={texto} />
      {!ligada && <p className={estilos.nota} data-slot="sem-envio">{semEnvio(evento, item, t)}</p>}
    </section>
  );
}

function AvisosDoTexto({ evento, texto }: { evento: EventoDeMensagem; texto: string }) {
  const t = useTextos().automacao.v2.mensagens;
  const invalidas = variaveisNaoFornecidas(texto, evento.variaveis);
  const usaNome = variaveisUsadas(texto).includes("nome") && evento.variaveis.includes("nome");
  return (
    <>
      {invalidas.length > 0 && (
        <p role="alert" className={estilos.atencao}>{preencher(t.variavelInvalida, { variaveis: invalidas.map((v) => `{{${v}}}`).join(", ") })}</p>
      )}
      {usaNome && <p className={estilos.nota}>{evento.semNomeUsaPadrao ? t.avisoNomeComPadrao : t.avisoNome}</p>}
    </>
  );
}
