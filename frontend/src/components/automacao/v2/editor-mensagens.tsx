"use client";

import { useState } from "react";

import { emBranco } from "@/lib/automacao/conteudo-faq";
import {
  EVENTOS_DE_MENSAGEM, escreverMensagens, eventoDaChave, gravarMensagem, lerMensagens, limiteDoTexto, outrasMensagens,
  type ChaveDeEvento, type ItemMensagem,
} from "@/lib/automacao/conteudo-mensagens";
import type { ParametroAutomacao } from "@/lib/automacao/types";
import { useAtualizarParametroAutomacao } from "@/lib/automacao/use-automacao";
import { useTextos } from "@/lib/config/textos-provider";

import estilos from "../automacao-v2.module.css";
import { BarraDeSalvar } from "./barra-de-salvar";
import { Cartao, ConteudoInvalido, Vazio } from "./cartao";
import { DetalhesTecnicos } from "./cartao-de-ajustes";
import { useAlteracaoPendente, useAutomacaoV2 } from "./contexto";
import { FormularioDaMensagem } from "./formulario-da-mensagem";
import { ListaDeEventos } from "./lista-de-eventos";
import mensagens from "./mensagens.module.css";
import { PreviaDaMensagem } from "./previa-da-mensagem";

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
  return <MesaDeMensagens chave={parametro.chave} itens={leitura.itens} podeEditar={podeEditar} />;
}

type Rascunhos = Readonly<Partial<Record<ChaveDeEvento, string>>>;

function MesaDeMensagens({ chave, itens, podeEditar }: { chave: string; itens: ItemMensagem[]; podeEditar: boolean }) {
  const textos = useTextos().automacao.v2;
  const atualizar = useAtualizarParametroAutomacao();
  const { avisarErro } = useAutomacaoV2();
  const [aberta, setAberta] = useState<ChaveDeEvento>(EVENTOS_DE_MENSAGEM[0].chave);
  const [rascunhos, setRascunhos] = useState<Rascunhos>({});
  const [tentouLigarVazia, setTentouLigarVazia] = useState(false);
  const [salvo, setSalvo] = useState(false);

  const itemDe = (evento: ChaveDeEvento) => itens.find((item) => item.chave === evento);
  const gravadoEm = (evento: ChaveDeEvento) => itemDe(evento)?.texto ?? "";
  const textoDe = (evento: ChaveDeEvento) => rascunhos[evento] ?? gravadoEm(evento);
  const pendentes = EVENTOS_DE_MENSAGEM.map((evento) => evento.chave).filter((evento) => textoDe(evento) !== gravadoEm(evento));
  const invalidas = pendentes.filter((evento) => emBranco(textoDe(evento)) || textoDe(evento).length > limiteDoTexto(evento, gravadoEm(evento)));
  const sujo = pendentes.length > 0;
  useAlteracaoPendente(sujo);

  /** Grava o array inteiro; o que o CRM recusaria nem é enviado. */
  async function gravar(proximos: ItemMensagem[]): Promise<boolean> {
    const valor = escreverMensagens(proximos);
    try {
      if (!lerMensagens(valor).valido) throw new Error("mensagens inválidas");
      await atualizar.mutateAsync({ chave, valor });
      return true;
    } catch {
      avisarErro(textos.comum.erroSalvar);
      return false;
    }
  }

  function editar(texto: string) {
    setSalvo(false);
    setTentouLigarVazia(false);
    setRascunhos((atuais) => ({ ...atuais, [aberta]: texto }));
  }

  async function salvar() {
    const proximos = pendentes.reduce((lista, evento) => gravarMensagem(lista, evento, { texto: textoDe(evento) }), itens);
    if (!await gravar(proximos)) return;
    setRascunhos({});
    setSalvo(true);
  }

  async function alternar(ativo: boolean) {
    if (itemDe(aberta)) {
      await gravar(gravarMensagem(itens, aberta, { ativo }));
      return;
    }
    // Mensagem nova precisa de texto para ser gravada; ligada sem texto, a automação falha.
    const texto = textoDe(aberta);
    if (emBranco(texto)) {
      setTentouLigarVazia(true);
      return;
    }
    if (await gravar(gravarMensagem(itens, aberta, { texto, ativo }))) {
      setRascunhos((atuais) => ({ ...atuais, [aberta]: undefined }));
    }
  }

  function abrir(evento: ChaveDeEvento) {
    setTentouLigarVazia(false);
    setAberta(evento);
  }

  const evento = eventoDaChave(aberta)!;
  return (
    <div className={estilos.paineis}>
      <div className={mensagens.mesa}>
        <ListaDeEventos aberta={aberta} itens={itens} pendentes={pendentes} onAbrir={abrir} />
        <FormularioDaMensagem
          key={aberta}
          evento={evento}
          item={itemDe(aberta)}
          texto={textoDe(aberta)}
          sujo={pendentes.includes(aberta)}
          tentouLigarVazia={tentouLigarVazia}
          podeEditar={podeEditar}
          ocupado={atualizar.isPending}
          onEditar={editar}
          onAlternar={(ativo) => void alternar(ativo)}
        />
        <PreviaDaMensagem evento={evento} texto={textoDe(aberta)} usaTextoProprio={itemDe(aberta)?.ativo === true || pendentes.includes(aberta)} />
      </div>
      <OutrasMensagens itens={outrasMensagens(itens)} />
      <DetalhesTecnicos chaves={[chave]} />
      <BarraDeSalvar
        sujo={sujo}
        salvando={atualizar.isPending}
        salvo={salvo && !sujo}
        impedimento={invalidas.length > 0 ? textos.comum.corrijaParaSalvar : null}
        onSalvar={() => void salvar()}
        onDescartar={() => setRascunhos({})}
      />
    </div>
  );
}

/** Gravadas na instância, mas sem uso na automação atual: só leitura, para nada se perder. */
function OutrasMensagens({ itens }: { itens: ItemMensagem[] }) {
  const t = useTextos().automacao.v2.mensagens;
  const nomes = t.outrosNomes as Record<string, string | undefined>;
  if (itens.length === 0) return null;
  return (
    <Cartao assunto="outrasMensagens" titulo={t.outrasTitulo} descricao={t.outrasDescricao}>
      {itens.map((item) => (
        <div key={item.chave} className={estilos.ajusteEmpilhado}>
          <div className={estilos.ajusteTexto}>
            <span className={estilos.ajusteRotulo}>{nomes[item.chave] ?? item.chave}</span>
            <p className={mensagens.textoGravado}>{item.texto}</p>
          </div>
        </div>
      ))}
    </Cartao>
  );
}
