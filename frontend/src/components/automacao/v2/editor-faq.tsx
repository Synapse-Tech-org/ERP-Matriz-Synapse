"use client";

import { useId, useState } from "react";
import { Pencil, Plus, Search, Trash2 } from "lucide-react";

import { preencher, useConfirmacaoDeDescarte } from "@/components/gestao/apoio";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  LIMITE_PERGUNTA, LIMITE_RESPOSTA, adicionarPergunta, alterarPergunta, buscarPerguntas, emBranco,
  escreverFaq, excluirPergunta, lerFaq, type ItemFaq,
} from "@/lib/automacao/conteudo-faq";
import type { ParametroAutomacao } from "@/lib/automacao/types";
import { useAtualizarParametroAutomacao } from "@/lib/automacao/use-automacao";
import { useTextos } from "@/lib/config/textos-provider";

import estilos from "../automacao-v2.module.css";
import { ConteudoInvalido, Vazio } from "./cartao";
import { DetalhesTecnicos } from "./cartao-de-ajustes";
import { useAlteracaoPendente, useAutomacaoV2 } from "./contexto";

/** Acima disso (ou com quebra de linha) a resposta começa recolhida. */
const TAMANHO_DA_PREVIA = 160;

export function EditorDeFaq({ parametro, podeEditar, onAbrirAvancado }: {
  parametro: ParametroAutomacao | undefined;
  podeEditar: boolean;
  onAbrirAvancado?: () => void;
}) {
  const t = useTextos().automacao.v2.faq;
  if (!parametro) return <Vazio texto={t.semChave} />;
  const leitura = lerFaq(parametro.valor);
  if (!leitura.valido) {
    return <ConteudoInvalido motivo={leitura.motivo} posicao={leitura.posicao} onAbrirAvancado={onAbrirAvancado} />;
  }
  return <ListaDePerguntas chave={parametro.chave} itens={leitura.itens} podeEditar={podeEditar} />;
}

function ListaDePerguntas({ chave, itens, podeEditar }: { chave: string; itens: ItemFaq[]; podeEditar: boolean }) {
  const textos = useTextos().automacao.v2;
  const t = textos.faq;
  const atualizar = useAtualizarParametroAutomacao();
  const { avisarErro } = useAutomacaoV2();
  const [busca, setBusca] = useState("");
  /** `posicao: null` é uma pergunta nova. */
  const [emEdicao, setEmEdicao] = useState<{ posicao: number | null } | null>(null);
  const [aExcluir, setAExcluir] = useState<number | null>(null);

  /** O valor gravado é sempre o array inteiro. */
  async function gravar(proximos: ItemFaq[]): Promise<boolean> {
    try {
      await atualizar.mutateAsync({ chave, valor: escreverFaq(proximos) });
      return true;
    } catch {
      avisarErro(textos.comum.erroSalvar);
      return false;
    }
  }

  const ativas = itens.filter((item) => item.ativo).length;
  const encontradas = buscarPerguntas(itens, busca);
  const contagem = preencher(itens.length === 1 ? t.contagemUma : t.contagem, { total: itens.length, ativas });
  const ocupado = atualizar.isPending;

  return (
    <div className={estilos.paineis}>
      {itens.length === 0 ? (
        <Vazio titulo={t.vazioTitulo} texto={t.vazioDescricao}>
          {podeEditar && (
            <Button type="button" size="sm" onClick={() => setEmEdicao({ posicao: null })}>
              <Plus aria-hidden className="size-(--tamanho-icone-interface)" />{t.criarPrimeira}
            </Button>
          )}
        </Vazio>
      ) : (
        <>
          <div className={estilos.barra}>
            <p className={estilos.contagem}>{contagem}</p>
            <div className={estilos.busca}>
              <Search aria-hidden className="size-4" />
              <Input type="search" aria-label={t.buscar} placeholder={t.buscar} value={busca} onChange={(evento) => setBusca(evento.target.value)} />
            </div>
            {podeEditar && (
              <Button type="button" size="sm" disabled={ocupado} onClick={() => setEmEdicao({ posicao: null })}>
                <Plus aria-hidden className="size-(--tamanho-icone-interface)" />{t.nova}
              </Button>
            )}
          </div>
          {encontradas.length === 0 && <Vazio texto={t.semResultado} />}
          {encontradas.map(({ item, posicao }) => (
            <CartaoDePergunta
              key={`${posicao}-${item.pergunta}`}
              item={item}
              podeEditar={podeEditar}
              ocupado={ocupado}
              onAlternar={(ativo) => void gravar(alterarPergunta(itens, posicao, { ativo }))}
              onEditar={() => setEmEdicao({ posicao })}
              onExcluir={() => setAExcluir(posicao)}
            />
          ))}
        </>
      )}
      <DetalhesTecnicos chaves={[chave]} />

      {emEdicao && (
        <DialogoDePergunta
          item={emEdicao.posicao === null ? undefined : itens[emEdicao.posicao]}
          salvando={ocupado}
          onFechar={() => setEmEdicao(null)}
          onSalvar={async (pergunta, resposta, ativo) => {
            const gravou = await gravar(emEdicao.posicao === null
              ? adicionarPergunta(itens, pergunta, resposta, ativo)
              : alterarPergunta(itens, emEdicao.posicao, { pergunta, resposta, ativo }));
            if (gravou) setEmEdicao(null);
            return gravou;
          }}
        />
      )}

      <Dialog open={aExcluir !== null} onOpenChange={(aberto) => !aberto && setAExcluir(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t.excluirTitulo}</DialogTitle>
            <DialogDescription>
              {aExcluir !== null && itens[aExcluir] ? <strong className={estilos.citacao}>{itens[aExcluir].pergunta}</strong> : null}
              {t.excluirDescricao}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setAExcluir(null)}>{t.cancelar}</Button>
            <Button
              type="button"
              variant="destructive"
              disabled={ocupado}
              onClick={async () => {
                if (aExcluir !== null && await gravar(excluirPergunta(itens, aExcluir))) setAExcluir(null);
              }}
            >
              {t.excluir}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function CartaoDePergunta({ item, podeEditar, ocupado, onAlternar, onEditar, onExcluir }: {
  item: ItemFaq;
  podeEditar: boolean;
  ocupado: boolean;
  onAlternar: (ativo: boolean) => void;
  onEditar: () => void;
  onExcluir: () => void;
}) {
  const t = useTextos().automacao.v2.faq;
  const id = useId();
  const [aberta, setAberta] = useState(false);
  const longa = item.resposta.length > TAMANHO_DA_PREVIA || item.resposta.includes("\n");
  return (
    <article className={estilos.item} data-inativo={!item.ativo} aria-labelledby={`${id}-pergunta`}>
      <div className={estilos.itemTopo}>
        <h3 id={`${id}-pergunta`}>{item.pergunta}</h3>
        {!item.ativo && <span className={estilos.selo}>{t.inativa}</span>}
        <Switch
          aria-label={preencher(t.ativar, { pergunta: item.pergunta })}
          checked={item.ativo}
          disabled={!podeEditar || ocupado}
          onCheckedChange={onAlternar}
        />
      </div>
      <p id={`${id}-resposta`} className={longa && !aberta ? estilos.respostaRecolhida : estilos.resposta}>{item.resposta}</p>
      <div className={estilos.itemAcoes}>
        {longa && (
          <button type="button" className={estilos.expandir} aria-expanded={aberta} aria-controls={`${id}-resposta`} onClick={() => setAberta((atual) => !atual)}>
            {aberta ? t.verMenos : t.verMais}
          </button>
        )}
        {podeEditar && (
          <>
            <Button type="button" variant="ghost" size="sm" disabled={ocupado} onClick={onEditar}>
              <Pencil aria-hidden className="size-(--tamanho-icone-interface)" />{t.editar}
            </Button>
            <Button type="button" variant="ghost" size="sm" disabled={ocupado} onClick={onExcluir}>
              <Trash2 aria-hidden className="size-(--tamanho-icone-interface)" />{t.excluir}
            </Button>
          </>
        )}
      </div>
    </article>
  );
}

function DialogoDePergunta({ item, salvando, onFechar, onSalvar }: {
  item: ItemFaq | undefined;
  salvando: boolean;
  onFechar: () => void;
  onSalvar: (pergunta: string, resposta: string, ativo: boolean) => Promise<boolean>;
}) {
  const textos = useTextos();
  const v2 = textos.automacao.v2;
  const t = v2.faq;
  const id = useId();
  const [pergunta, setPergunta] = useState(item?.pergunta ?? "");
  const [resposta, setResposta] = useState(item?.resposta ?? "");
  const [ativo, setAtivo] = useState(item?.ativo ?? true);
  const [falhou, setFalhou] = useState(false);
  const sujo = pergunta !== (item?.pergunta ?? "") || resposta !== (item?.resposta ?? "") || ativo !== (item?.ativo ?? true);
  const descarte = useConfirmacaoDeDescarte(sujo, textos.gestao);
  useAlteracaoPendente(sujo);
  const limiteDaPergunta = Math.max(LIMITE_PERGUNTA, item?.pergunta.length ?? 0);
  const limiteDaResposta = Math.max(LIMITE_RESPOSTA, item?.resposta.length ?? 0);
  const valido = !emBranco(pergunta) && !emBranco(resposta);

  const campos = [
    { nome: "pergunta", rotulo: t.pergunta, valor: pergunta, limite: limiteDaPergunta, gravado: item?.pergunta, onChange: setPergunta, linhas: 2 },
    { nome: "resposta", rotulo: t.resposta, valor: resposta, limite: limiteDaResposta, gravado: item?.resposta, onChange: setResposta, linhas: 6 },
  ];

  return (
    <Dialog open onOpenChange={(aberto) => !aberto && descarte.executar(onFechar)}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{item ? t.editarTitulo : t.novaTitulo}</DialogTitle>
          <DialogDescription>{t.dialogoDescricao}</DialogDescription>
        </DialogHeader>
        {campos.map((campo) => {
          const vazio = emBranco(campo.valor) && campo.valor !== (campo.gravado ?? "");
          return (
            <div key={campo.nome} className="grid gap-1.5">
              <label htmlFor={`${id}-${campo.nome}`} className="text-sm font-medium">{campo.rotulo}</label>
              <Textarea
                id={`${id}-${campo.nome}`}
                rows={campo.linhas}
                maxLength={campo.limite}
                value={campo.valor}
                aria-invalid={vazio}
                onChange={(evento) => { setFalhou(false); campo.onChange(evento.target.value); }}
              />
              <span className="text-xs text-muted-foreground">{preencher(v2.comum.contador, { atual: campo.valor.length, maximo: campo.limite })}</span>
              {vazio && <p role="alert" className="text-xs text-destructive">{v2.comum.valorObrigatorio}</p>}
            </div>
          );
        })}
        <label className="flex items-center gap-2 text-sm">
          <Switch checked={ativo} onCheckedChange={setAtivo} aria-label={t.ativa} />{t.ativa}
        </label>
        {falhou && <p role="alert" className="text-xs text-destructive">{v2.comum.erroSalvar}</p>}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => descarte.executar(onFechar)}>{t.cancelar}</Button>
          <Button type="button" disabled={!sujo || !valido || salvando} onClick={async () => setFalhou(!await onSalvar(pergunta, resposta, ativo))}>
            {salvando ? v2.comum.salvando : v2.comum.salvar}
          </Button>
        </DialogFooter>
        {descarte.dialogo}
      </DialogContent>
    </Dialog>
  );
}
