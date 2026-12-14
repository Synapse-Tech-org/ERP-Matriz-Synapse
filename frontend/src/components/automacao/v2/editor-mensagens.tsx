"use client";

import { useId, useRef, useState } from "react";

import { preencher } from "@/components/gestao/apoio";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { emBranco } from "@/lib/automacao/conteudo-faq";
import {
  EVENTOS_DE_MENSAGEM, eDaFila, escreverMensagens, gravarMensagem, lerMensagens, outrasMensagens, preverMensagem,
  variaveisNaoFornecidas, variaveisUsadas, type EventoDeMensagem, type ItemMensagem,
} from "@/lib/automacao/conteudo-mensagens";
import type { ParametroAutomacao } from "@/lib/automacao/types";
import { useAtualizarParametroAutomacao } from "@/lib/automacao/use-automacao";
import { useTextos } from "@/lib/config/textos-provider";

import estilos from "../automacao-v2.module.css";
import { ConteudoInvalido, Vazio } from "./cartao";
import { DetalhesTecnicos } from "./cartao-de-ajustes";
import { useAlteracaoPendente, useAutomacaoV2 } from "./contexto";

export function EditorDeMensagens({ parametro, podeEditar, onAbrirAvancado }: {
  parametro: ParametroAutomacao | undefined;
  podeEditar: boolean;
  onAbrirAvancado?: () => void;
}) {
  const t = useTextos().automacao.v2.mensagens;
  if (!parametro) return <Vazio texto={t.semChave} />;
  const leitura = lerMensagens(parametro.valor);
  if (!leitura.valido) {
    return <ConteudoInvalido motivo={leitura.motivo} posicao={leitura.posicao} onAbrirAvancado={onAbrirAvancado} />;
  }
  return <ListaDeMensagens chave={parametro.chave} itens={leitura.itens} podeEditar={podeEditar} />;
}

type Mudanca = { texto?: string; ativo?: boolean };

function ListaDeMensagens({ chave, itens, podeEditar }: { chave: string; itens: ItemMensagem[]; podeEditar: boolean }) {
  const textos = useTextos().automacao.v2;
  const t = textos.mensagens;
  const atualizar = useAtualizarParametroAutomacao();
  const { avisarErro } = useAutomacaoV2();

  /** Grava o array inteiro; o que o CRM recusaria nem é enviado. */
  async function gravar(evento: string, mudanca: Mudanca): Promise<boolean> {
    const valor = escreverMensagens(gravarMensagem(itens, evento, mudanca));
    if (!lerMensagens(valor).valido) {
      avisarErro(textos.comum.erroSalvar);
      return false;
    }
    try {
      await atualizar.mutateAsync({ chave, valor });
      return true;
    } catch {
      avisarErro(textos.comum.erroSalvar);
      return false;
    }
  }

  const outras = outrasMensagens(itens);
  const nomes = t.outrosNomes as Record<string, string | undefined>;

  return (
    <div className={estilos.paineis}>
      {EVENTOS_DE_MENSAGEM.map((evento) => (
        <CartaoDeMensagem
          key={evento.chave}
          evento={evento}
          item={itens.find((item) => item.chave === evento.chave)}
          podeEditar={podeEditar}
          ocupado={atualizar.isPending}
          onGravar={(mudanca) => gravar(evento.chave, mudanca)}
        />
      ))}
      {outras.length > 0 && (
        <section className={estilos.cartao} aria-label={t.outrasTitulo}>
          <div className={estilos.cartaoCabecalho}>
            <div><h2>{t.outrasTitulo}</h2><p>{t.outrasDescricao}</p></div>
          </div>
          {outras.map((item) => (
            <div key={item.chave} className={estilos.ajusteEmpilhado} data-inativo={!item.ativo}>
              <div className={estilos.ajusteTexto}>
                <span className={estilos.ajusteRotulo}>{nomes[item.chave] ?? item.chave}</span>
                <p className={estilos.resposta}>{item.texto}</p>
              </div>
            </div>
          ))}
        </section>
      )}
      <DetalhesTecnicos chaves={[chave]} />
    </div>
  );
}

function CartaoDeMensagem({ evento, item, podeEditar, ocupado, onGravar }: {
  evento: EventoDeMensagem;
  item: ItemMensagem | undefined;
  podeEditar: boolean;
  ocupado: boolean;
  onGravar: (mudanca: Mudanca) => Promise<boolean>;
}) {
  const textos = useTextos().automacao.v2;
  const t = textos.mensagens;
  const { nome, quando } = t.eventos[evento.chave];
  const id = useId();
  const campo = useRef<HTMLTextAreaElement>(null);
  const gravado = item?.texto ?? "";
  const [rascunho, setRascunho] = useState<string | null>(null);
  const [tentouLigarVazia, setTentouLigarVazia] = useState(false);
  const [salvo, setSalvo] = useState(false);
  const texto = rascunho ?? gravado;
  const sujo = rascunho !== null && rascunho !== gravado;
  useAlteracaoPendente(sujo);

  // Texto já gravado acima do limite continua editável, sem ser cortado.
  const limite = Math.max(evento.limite, gravado.length);
  const vazio = emBranco(texto);
  const invalidas = variaveisNaoFornecidas(texto, evento.variaveis);
  const usaNome = variaveisUsadas(texto).includes("nome") && evento.variaveis.includes("nome");
  const erro = tentouLigarVazia && vazio ? t.erroAtivaVazia
    : sujo && vazio ? t.erroTextoVazio
    : texto.length > limite ? preencher(t.erroLimite, { maximo: limite })
    : null;
  const textoPadrao = eDaFila(evento.chave) ? t.textosPadrao[evento.chave] : null;
  const semEnvio = !item
    ? textoPadrao ? preencher(t.semTextoProprio, { texto: textoPadrao }) : t.naoConfigurada
    : textoPadrao ? preencher(t.desligadaComPadrao, { texto: textoPadrao }) : t.desligada;
  const situacao = item?.ativo ? t.ligada : semEnvio;
  const nomeDaVariavel = t.variaveis as Record<string, string>;

  function editar(valor: string) {
    setSalvo(false);
    setTentouLigarVazia(false);
    setRascunho(valor);
  }

  /** Insere o marcador onde está o cursor, no formato `{{variavel}}`. */
  function inserir(variavel: string) {
    const marcador = `{{${variavel}}}`;
    const inicio = campo.current?.selectionStart ?? texto.length;
    const fim = campo.current?.selectionEnd ?? inicio;
    editar(texto.slice(0, inicio) + marcador + texto.slice(fim));
    requestAnimationFrame(() => {
      campo.current?.focus();
      campo.current?.setSelectionRange(inicio + marcador.length, inicio + marcador.length);
    });
  }

  async function salvar() {
    if (await onGravar({ texto })) {
      setRascunho(null);
      setSalvo(true);
    }
  }

  async function alternar(ativo: boolean) {
    // Mensagem nova precisa de texto para ser gravada; ligada sem texto, a automação falha.
    if (ativo && !item) {
      if (vazio) { setTentouLigarVazia(true); return; }
      if (await onGravar({ texto, ativo })) setRascunho(null);
      return;
    }
    await onGravar({ ativo });
  }

  return (
    <section className={estilos.cartao} aria-labelledby={`${id}-nome`} data-evento={evento.chave}>
      <div className={estilos.cartaoCabecalho}>
        <div><h2 id={`${id}-nome`}>{nome}</h2><p>{quando}</p></div>
        <Switch
          aria-label={preencher(t.ativa, { nome })}
          checked={item?.ativo ?? false}
          disabled={!podeEditar || ocupado}
          onCheckedChange={(ativo) => void alternar(ativo)}
        />
      </div>
      <p className={estilos.situacao}>{situacao}</p>
      {textoPadrao && <p className={estilos.nota}>{t.somenteFila}</p>}

      <div className={estilos.mensagem}>
        <div className={estilos.campo}>
          <label htmlFor={`${id}-texto`} className={estilos.ajusteRotulo}>{t.texto}</label>
          <Textarea
            ref={campo}
            id={`${id}-texto`}
            rows={4}
            maxLength={limite}
            value={texto}
            disabled={!podeEditar || ocupado}
            aria-invalid={erro !== null}
            aria-describedby={erro ? `${id}-erro` : undefined}
            onChange={(evento_) => editar(evento_.target.value)}
          />
          <span className={estilos.contador}>{preencher(textos.comum.contador, { atual: texto.length, maximo: limite })}</span>
          {evento.variaveis.length > 0 ? (
            <div className={estilos.chips}>
              <span>{t.variaveisTitulo}</span>
              {evento.variaveis.map((variavel) => (
                <button
                  key={variavel}
                  type="button"
                  disabled={!podeEditar || ocupado}
                  aria-label={preencher(t.inserir, { variavel: nomeDaVariavel[variavel] })}
                  onClick={() => inserir(variavel)}
                >
                  {nomeDaVariavel[variavel]}
                </button>
              ))}
            </div>
          ) : <p className={estilos.nota}>{t.semVariaveis}</p>}
          {erro && <p id={`${id}-erro`} role="alert" className={estilos.erro}>{erro}</p>}
          {invalidas.length > 0 && (
            <p role="alert" className={estilos.atencao}>{preencher(t.variavelInvalida, { variaveis: invalidas.map((v) => `{{${v}}}`).join(", ") })}</p>
          )}
          {usaNome && <p className={estilos.nota}>{evento.semNomeUsaPadrao ? t.avisoNomeComPadrao : t.avisoNome}</p>}
        </div>

        <div className={estilos.previa}>
          <span>{t.previa}</span>
          <p data-slot="previa-mensagem">{vazio ? t.previaVazia : preverMensagem(texto, t.amostras)}</p>
        </div>
      </div>

      {podeEditar && (
        <div className={estilos.rodape}>
          <span role="status">{salvo && !sujo ? textos.comum.salvo : ""}</span>
          <Button type="button" size="sm" disabled={!sujo || vazio || texto.length > limite || ocupado} onClick={() => void salvar()}>
            {textos.comum.salvar}
          </Button>
        </div>
      )}
    </section>
  );
}
