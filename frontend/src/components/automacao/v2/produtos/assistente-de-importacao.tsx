"use client";

import { useId, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { preencher } from "@/components/gestao/apoio";
import { Button } from "@/components/ui/button";
import { ErroDeCarregamento } from "@/components/ui/erro-de-carregamento";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioItem } from "@/components/ui/radio-group";
import { Seletor } from "@/components/ui/seletor";
import type { TextosAutomacaoV2 } from "@/lib/config/textos-automacao-v2.padrao";
import { useTextos } from "@/lib/config/textos-provider";
import { analisarImportacao, enviarGoogleSheets, enviarPlanilha, preverImportacao, processarImportacao } from "@/lib/produtos/api";
import { linkDoGoogleSheetsValido } from "@/lib/produtos/google-sheets";
import {
  exemplosDaColuna, mapeamentoEfetivo, problemasDoMapeamento, tipoSugerido, type Escolhas, type ProblemaDoMapeamento,
} from "@/lib/produtos/mapeamento";
import { mensagemDoProblema } from "@/lib/produtos/problemas";
import type {
  AnaliseDaImportacao, ColunaDoProduto, ImportacaoEnviada, Mapeamento, ModoDeImportacao, PreviaDaImportacao,
} from "@/lib/produtos/types";
import { chavesDeProdutos } from "@/lib/produtos/use-produtos";

import { AreaDeSoltar } from "./area-de-soltar";
import { FormularioDeColuna } from "./formulario-de-coluna";
import { PainelLateral } from "./painel-lateral";
import { ProgressoDaImportacao } from "./progresso-da-importacao";
import estilos from "./produtos.module.css";

const PLANILHAS = ".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv";
const CRIAR = "__criar__";
const ETAPAS = ["enviar", "mapear", "previa", "processar"] as const;

type Etapa =
  | { nome: "enviar" }
  | { nome: "mapear"; envio: ImportacaoEnviada }
  | { nome: "previa"; envio: ImportacaoEnviada; mapeamento: Mapeamento[]; previa: PreviaDaImportacao }
  | { nome: "processar"; id: string };

/** Enviar → Mapear → Prévia → Importar (§5.1). Com `importacaoId`, abre direto no acompanhamento. */
export function AssistenteDeImportacao({ colunas, importacaoId, onFechar }: {
  colunas: readonly ColunaDoProduto[];
  importacaoId?: string;
  onFechar: () => void;
}) {
  const t = useTextos().automacao.v2.produtos.importacao;
  const [etapa, setEtapa] = useState<Etapa>(importacaoId ? { nome: "processar", id: importacaoId } : { nome: "enviar" });
  const [escolhas, setEscolhas] = useState<Escolhas>({});
  const [modo, setModo] = useState<ModoDeImportacao>("ADICIONAR");
  const [aba, setAba] = useState<string | undefined>(undefined);
  const atual = ETAPAS.indexOf(etapa.nome);

  return (
    <PainelLateral aberto onFechar={onFechar} titulo={t.titulo} largo>
      <ol className={estilos.passos} aria-label={t.passos}>
        {ETAPAS.map((nome, posicao) => (
          <li key={nome} aria-current={posicao === atual ? "step" : undefined} data-feito={posicao < atual}>{t[nome]}</li>
        ))}
      </ol>
      {etapa.nome === "enviar" && <EtapaEnviar onEnviado={(envio) => setEtapa({ nome: "mapear", envio })} />}
      {etapa.nome === "mapear" && (
        <EtapaMapear envio={etapa.envio} colunas={colunas} escolhas={escolhas} modo={modo} aba={aba}
          onEscolhas={setEscolhas} onModo={setModo} onAba={setAba}
          onPrevia={(mapeamento, previa) => setEtapa({ nome: "previa", envio: etapa.envio, mapeamento, previa })} />
      )}
      {etapa.nome === "previa" && (
        <EtapaPrevia envio={etapa.envio} mapeamento={etapa.mapeamento} previa={etapa.previa} colunas={colunas}
          onVoltar={() => setEtapa({ nome: "mapear", envio: etapa.envio })}
          onIniciada={() => setEtapa({ nome: "processar", id: etapa.envio.id })} />
      )}
      {etapa.nome === "processar" && <ProgressoDaImportacao id={etapa.id} />}
    </PainelLateral>
  );
}

function EtapaEnviar({ onEnviado }: { onEnviado: (envio: ImportacaoEnviada) => void }) {
  const t = useTextos().automacao.v2.produtos.importacao;
  const textos = useTextos().automacao.v2.produtos;
  const id = useId();
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [link, setLink] = useState("");
  const linkPreenchido = link.trim() !== "";
  const linkValido = linkDoGoogleSheetsValido(link);
  const envio = useMutation({
    mutationFn: () => (arquivo ? enviarPlanilha(arquivo) : enviarGoogleSheets(link.trim())),
    onSuccess: onEnviado,
  });
  const pronto = arquivo !== null || linkValido;

  return (
    <>
      <AreaDeSoltar titulo={t.soltar} ou={t.ou} botao={t.escolher} formatos={t.formatos} aceitar={PLANILHAS}
        desabilitado={envio.isPending} onArquivo={(escolhido) => { setArquivo(escolhido); setLink(""); }} />
      {arquivo && <p role="status" className={estilos.ajuda}>{preencher(t.arquivoEscolhido, { nome: arquivo.name })}</p>}
      <div className={estilos.campo}>
        <h3>{t.linkTitulo}</h3>
        <label htmlFor={`${id}-link`}>{t.link}</label>
        <Input id={`${id}-link`} type="url" inputMode="url" placeholder={t.linkExemplo} value={link}
          aria-invalid={linkPreenchido && !linkValido} aria-describedby={`${id}-ajuda`}
          onChange={(evento) => { setLink(evento.target.value); if (evento.target.value) setArquivo(null); }} />
        <span id={`${id}-ajuda`} aria-live="polite"
          className={!linkPreenchido ? estilos.ajuda : linkValido ? estilos.mensagemDeSucesso : estilos.mensagemDeErro}>
          {!linkPreenchido ? t.linkAjuda : linkValido ? t.linkValido : t.linkInvalido}
        </span>
      </div>
      {envio.isError && <p role="alert" className={estilos.mensagemDeErro}>{mensagemDoProblema(envio.error, t.erro)}</p>}
      <div className="flex justify-end">
        <Button type="button" disabled={!pronto || envio.isPending} onClick={() => envio.mutate()}>
          {envio.isPending ? t.enviando : textos.continuar}
        </Button>
      </div>
    </>
  );
}

function useAnalise(id: string, aba: string | undefined) {
  return useQuery({
    queryKey: [...chavesDeProdutos.importacao(id), "analise", aba ?? null],
    queryFn: () => analisarImportacao(id, aba),
    staleTime: Number.POSITIVE_INFINITY,
    retry: false,
  });
}

function EtapaMapear({ envio, colunas, escolhas, modo, aba, onEscolhas, onModo, onAba, onPrevia }: {
  envio: ImportacaoEnviada;
  colunas: readonly ColunaDoProduto[];
  escolhas: Escolhas;
  modo: ModoDeImportacao;
  aba: string | undefined;
  onEscolhas: (escolhas: Escolhas) => void;
  onModo: (modo: ModoDeImportacao) => void;
  onAba: (aba: string) => void;
  onPrevia: (mapeamento: Mapeamento[], previa: PreviaDaImportacao) => void;
}) {
  const textos = useTextos().automacao.v2.produtos;
  const t = textos.importacao;
  const abas = envio.abas ?? [];
  const analise = useAnalise(envio.id, aba ?? (abas.length > 1 ? abas[0] : undefined));
  const [criando, setCriando] = useState<number | null>(null);
  const previa = useMutation({
    mutationFn: (mapeamento: Mapeamento[]) => preverImportacao(envio.id, mapeamento, modo),
    onSuccess: (resultado, mapeamento) => onPrevia(mapeamento, resultado),
  });

  if (analise.isPending) return <p role="status" className={estilos.ajuda}>{t.analisando}</p>;
  if (analise.isError) return <ErroDeCarregamento mensagem={mensagemDoProblema(analise.error, t.erro)} onTentarNovamente={() => analise.refetch()} />;

  const dados = analise.data;
  const mapeamento = mapeamentoEfetivo(dados, escolhas);
  const problemas = problemasDoMapeamento(mapeamento, modo);
  const ativas = colunas.filter((coluna) => coluna.ativa);

  return (
    <>
      {abas.length > 1 && (
        <div className={estilos.campo}>
          <span>{t.aba}</span>
          <Seletor ariaLabel={t.aba} valor={aba ?? abas[0]} placeholder={t.aba} opcoes={abas.map((nome) => ({ valor: nome, rotulo: nome }))}
            onChange={(valor) => { if (valor) { onAba(valor); onEscolhas({}); } }} />
        </div>
      )}
      <div className={estilos.mapa} role="table" aria-label={t.mapear}>
        <div className={estilos.mapaLinha} data-cabecalho="true" role="row">
          <span role="columnheader">{t.daPlanilha}</span>
          <span role="columnheader">{t.doCatalogo}</span>
        </div>
        {dados.cabecalho.map((titulo, indice) => (
          <LinhaDoMapa key={indice} titulo={titulo} indice={indice} analise={dados} ativas={ativas}
            valor={mapeamento[indice].coluna} sugerida={!(indice in escolhas) && mapeamento[indice].coluna !== null}
            criando={criando === indice}
            onEscolher={(coluna) => (coluna === CRIAR ? setCriando(indice) : onEscolhas({ ...escolhas, [indice]: coluna }))}
            onCriada={(coluna) => { setCriando(null); onEscolhas({ ...escolhas, [indice]: coluna.chave }); }}
            onCancelarCriacao={() => setCriando(null)} />
        ))}
      </div>
      <fieldset className={estilos.campo}>
        <legend>{t.modo}</legend>
        <RadioGroup value={modo} onValueChange={(valor) => onModo(valor as ModoDeImportacao)}>
          <RadioItem value="ADICIONAR"><span><strong>{t.adicionarModo}</strong><span className={`block ${estilos.ajuda}`}>{t.adicionarModoAjuda}</span></span></RadioItem>
          <RadioItem value="ATUALIZAR_POR_CODIGO"><span><strong>{t.atualizarModo}</strong><span className={`block ${estilos.ajuda}`}>{t.atualizarModoAjuda}</span></span></RadioItem>
        </RadioGroup>
      </fieldset>
      {problemas.length > 0 && (
        <ul role="alert" className={estilos.listaDeErros}>
          {problemas.map((problema) => <li key={problema.tipo + ("coluna" in problema ? problema.coluna : "")} className={estilos.mensagemDeErro}>{textoDoProblema(problema, t, ativas)}</li>)}
        </ul>
      )}
      {previa.isError && <p role="alert" className={estilos.mensagemDeErro}>{mensagemDoProblema(previa.error, t.erro)}</p>}
      <div className="flex justify-end">
        <Button type="button" disabled={problemas.length > 0 || previa.isPending || criando !== null} onClick={() => previa.mutate(mapeamento)}>{t.verPrevia}</Button>
      </div>
    </>
  );
}

function textoDoProblema(problema: ProblemaDoMapeamento, t: TextosAutomacaoV2["produtos"]["importacao"], colunas: readonly ColunaDoProduto[]) {
  if (problema.tipo === "repetida") {
    return preencher(t.repetida, { coluna: colunas.find(({ chave }) => chave === problema.coluna)?.rotulo ?? problema.coluna });
  }
  return problema.tipo === "faltaNome" ? t.faltaNome : t.faltaCodigo;
}

function LinhaDoMapa({ titulo, indice, analise, ativas, valor, sugerida, criando, onEscolher, onCriada, onCancelarCriacao }: {
  titulo: string;
  indice: number;
  analise: AnaliseDaImportacao;
  ativas: readonly ColunaDoProduto[];
  valor: string | null;
  sugerida: boolean;
  criando: boolean;
  onEscolher: (coluna: string | null) => void;
  onCriada: (coluna: ColunaDoProduto) => void;
  onCancelarCriacao: () => void;
}) {
  const t = useTextos().automacao.v2.produtos.importacao;
  const exemplos = exemplosDaColuna(analise, indice);
  return (
    <div className={estilos.mapaLinha} role="row">
      <div role="cell">
        <strong>{titulo}</strong>
        <small>{exemplos.length ? preencher(t.exemplos, { valores: exemplos.join(" · ") }) : t.semExemplos}</small>
      </div>
      <div role="cell" className="flex flex-col gap-1">
        <Seletor
          ariaLabel={`${t.doCatalogo}: ${titulo}`}
          valor={valor ?? ""}
          placeholder={t.ignorar}
          opcoes={[
            ...ativas.map((coluna) => ({ valor: coluna.chave, rotulo: coluna.rotulo })),
            { valor: CRIAR, rotulo: preencher(t.criarColuna, { nome: titulo }) },
          ]}
          onChange={(escolhido) => onEscolher(escolhido || null)}
        />
        {sugerida && <small>{t.sugerida}</small>}
      </div>
      {criando && (
        <div className="col-span-full">
          <FormularioDeColuna sugestao={{ rotulo: titulo, tipo: tipoSugerido(analise, indice) }} onSalvo={onCriada} onCancelar={onCancelarCriacao} />
        </div>
      )}
    </div>
  );
}

function EtapaPrevia({ envio, mapeamento, previa, colunas, onVoltar, onIniciada }: {
  envio: ImportacaoEnviada;
  mapeamento: Mapeamento[];
  previa: PreviaDaImportacao;
  colunas: readonly ColunaDoProduto[];
  onVoltar: () => void;
  onIniciada: () => void;
}) {
  const textos = useTextos().automacao.v2.produtos;
  const t = textos.importacao;
  const cache = useQueryClient();
  const processar = useMutation({
    mutationFn: () => processarImportacao(envio.id),
    onSuccess: () => {
      void cache.invalidateQueries({ queryKey: chavesDeProdutos.importacaoAtiva });
      onIniciada();
    },
  });
  const mapeadas = mapeamento.filter((item): item is { indice: number; coluna: string } => item.coluna !== null);
  const rotulo = (chave: string) => colunas.find((coluna) => coluna.chave === chave)?.rotulo ?? chave;
  const comErro = previa.linhas.filter((linha) => linha.erros.length > 0).length;

  return (
    <>
      <p className={estilos.ajuda}>{preencher(t.previaResumo, { quantidade: previa.linhas.length })}</p>
      <p role="status" className={comErro ? estilos.mensagemDeErro : estilos.mensagemDeSucesso}>
        {comErro === 0 ? t.previaSemErros : preencher(comErro === 1 ? t.previaErroUm : t.previaErros, { quantidade: comErro })}
      </p>
      <div className={estilos.previa}>
        <table aria-label={t.previa}>
          <thead>
            <tr>
              <th scope="col">{t.linha}</th>
              {mapeadas.map(({ indice, coluna }) => <th key={indice} scope="col">{rotulo(coluna)}</th>)}
            </tr>
          </thead>
          <tbody>
            {previa.linhas.map((linha) => {
              const soltos = linha.erros.filter((erro) => erro.indice === undefined && erro.coluna === undefined);
              return (
                <tr key={linha.linha}>
                  <th scope="row">{linha.linha}</th>
                  {mapeadas.map(({ indice, coluna }) => {
                    const erro = linha.erros.find((item) => item.indice === indice || item.coluna === coluna);
                    return (
                      <td key={indice} data-erro={Boolean(erro)}>
                        {linha.celulas[indice] ?? ""}
                        {erro && <small>{preencher(t.erroNaCelula, { motivo: erro.motivo })}</small>}
                      </td>
                    );
                  })}
                  {soltos.length > 0 && <td data-erro="true"><small>{soltos.map((erro) => erro.motivo).join(" ")}</small></td>}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {processar.isError && <p role="alert" className={estilos.mensagemDeErro}>{mensagemDoProblema(processar.error, t.erro)}</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onVoltar}>{textos.voltar}</Button>
        <Button type="button" disabled={processar.isPending} onClick={() => processar.mutate()}>{t.iniciar}</Button>
      </div>
    </>
  );
}
