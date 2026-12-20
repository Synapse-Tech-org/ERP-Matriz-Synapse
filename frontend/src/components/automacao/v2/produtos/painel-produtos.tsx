"use client";

import { useRef, useState } from "react";

import { preencher } from "@/components/gestao/apoio";
import { IconeFrontendV2 } from "@/components/shell/icone-frontend-v2";
import { ErroDeCarregamento } from "@/components/ui/erro-de-carregamento";
import { Skeleton } from "@/components/ui/skeleton";
import { useTextos } from "@/lib/config/textos-provider";
import { useNavegacaoDaPlanilha } from "@/lib/planilha/use-navegacao-da-planilha";
import type { FiltroDeProdutos, Produto } from "@/lib/produtos/types";
import { useEdicaoDeProdutos } from "@/lib/produtos/use-edicao-de-produtos";
import { useExportacaoDeProdutos } from "@/lib/produtos/use-exportacao-de-produtos";
import { useColunasDeProdutos, useContagemDeProdutos, useProdutos } from "@/lib/produtos/use-produtos";

import { AssistenteDeImportacao } from "./assistente-de-importacao";
import { AvisoDeImportacao } from "./aviso-de-importacao";
import { AvisosDaTabela } from "./avisos-da-tabela";
import { BarraDeAcoesEmMassa, type Selecao } from "./barra-de-acoes-em-massa";
import { CabecalhoDeProdutos, filtroAtivo } from "./cabecalho-de-produtos";
import { PainelDeColunas } from "./painel-de-colunas";
import { PainelDeFoto } from "./painel-de-foto";
import estilos from "./produtos.module.css";
import { TabelaDeProdutos, type LinhaDaTabela } from "./tabela-de-produtos";

/** A busca só vai ao servidor quando a pessoa para de digitar. */
const ESPERA_DA_BUSCA_MS = 300;
const LINHAS_DO_ESQUELETO = 8;

type Importacao = { id?: string } | null;

function useBuscaAdiada() {
  const [busca, setBusca] = useState("");
  const [aplicada, setAplicada] = useState("");
  const temporizador = useRef<ReturnType<typeof setTimeout> | null>(null);
  function mudar(texto: string) {
    setBusca(texto);
    if (temporizador.current) clearTimeout(temporizador.current);
    temporizador.current = setTimeout(() => setAplicada(texto.trim()), ESPERA_DA_BUSCA_MS);
  }
  return { busca, aplicada, mudar };
}

export function PainelProdutos({ podeEditar }: { podeEditar: boolean }) {
  const t = useTextos().automacao.v2.produtos;
  const { busca, aplicada, mudar } = useBuscaAdiada();
  const [filtroDosChips, setFiltroDosChips] = useState<FiltroDeProdutos>({});
  const filtro: FiltroDeProdutos = { ...filtroDosChips, q: aplicada || undefined };
  const colunas = useColunasDeProdutos();
  const produtos = useProdutos(filtro);
  const contagem = useContagemDeProdutos();
  const edicao = useEdicaoDeProdutos(colunas.data ?? []);
  const navegacao = useNavegacaoDaPlanilha<string>();
  const exportacao = useExportacaoDeProdutos();
  const [selecionados, setSelecionados] = useState<ReadonlySet<string>>(new Set());
  const [todoOFiltro, setTodoOFiltro] = useState(false);
  const [concluida, setConcluida] = useState<string | null>(null);
  const [painelDeColunas, setPainelDeColunas] = useState(false);
  const [fotoDe, setFotoDe] = useState<Produto | null>(null);
  const [importacao, setImportacao] = useState<Importacao>(null);

  const doServidor = (produtos.data?.pages ?? []).flatMap((pagina) => pagina.itens).filter(({ id }) => !edicao.criadosAqui.has(id));
  const linhas: LinhaDaTabela[] = [
    ...edicao.novos.map((id) => ({ id, produto: edicao.edicoes[id]?.base ?? null, novo: true })),
    ...doServidor.map((produto) => ({ id: produto.id, produto, novo: false })),
  ];
  const todosMarcados = doServidor.length > 0 && doServidor.every(({ id }) => selecionados.has(id));
  const selecao: Selecao = todoOFiltro ? { modo: "filtro" } : { modo: "ids", ids: selecionados };
  const comFiltro = Boolean(filtro.q) || filtroAtivo(filtro);

  function limparSelecao() {
    setSelecionados(new Set());
    setTodoOFiltro(false);
  }

  function aplicarFiltro(proximo: FiltroDeProdutos) {
    setFiltroDosChips(proximo);
    limparSelecao();
  }

  function adicionarProduto() {
    const id = edicao.adicionar();
    navegacao.editar({ id, coluna: "nome" });
  }

  function corpo() {
    if (colunas.isError || produtos.isError) {
      return (
        <div className={estilos.erro}>
          <ErroDeCarregamento mensagem={t.erroCarregar} onTentarNovamente={() => Promise.all([colunas.refetch(), produtos.refetch()])} />
        </div>
      );
    }
    if (colunas.isPending || produtos.isPending) {
      return (
        <div className={estilos.esqueleto} role="status" aria-label={t.carregando}>
          {Array.from({ length: LINHAS_DO_ESQUELETO }, (_, indice) => <Skeleton key={indice} />)}
        </div>
      );
    }
    if (linhas.length === 0 && comFiltro) return <p className={estilos.semResultado} role="status">{t.semResultado}</p>;
    if (linhas.length === 0) return <Vazio podeEditar={podeEditar} onAdicionar={adicionarProduto} onImportar={() => setImportacao({})} />;
    return (
      <TabelaDeProdutos
        linhas={linhas}
        colunas={colunas.data}
        edicao={edicao}
        navegacao={navegacao}
        podeEditar={podeEditar}
        selecionados={selecionados}
        todosMarcados={todosMarcados || todoOFiltro}
        temMais={produtos.hasNextPage}
        carregandoMais={produtos.isFetchingNextPage}
        onCarregarMais={() => void produtos.fetchNextPage()}
        onSelecionar={(id, marcado) => {
          setTodoOFiltro(false);
          setSelecionados((atuais) => {
            const proximos = new Set(atuais);
            if (marcado) proximos.add(id);
            else proximos.delete(id);
            return proximos;
          });
        }}
        onSelecionarTodos={(marcado) => {
          setTodoOFiltro(false);
          setSelecionados(marcado ? new Set(doServidor.map(({ id }) => id)) : new Set());
        }}
        onAbrirFoto={setFotoDe}
      />
    );
  }

  const haSelecao = todoOFiltro || selecionados.size > 0;

  return (
    <div className={estilos.quadro} data-slot="automacao-planilha">
      <AvisoDeImportacao onAcompanhar={(id) => setImportacao({ id })} />
      <section className={estilos.planilha} aria-label={t.tabela}>
        <CabecalhoDeProdutos
          contagem={contagem.data}
          busca={busca}
          onBusca={(texto) => { mudar(texto); limparSelecao(); }}
          filtro={filtroDosChips}
          onFiltro={aplicarFiltro}
          colunas={colunas.data ?? []}
          podeEditar={podeEditar}
          onAdicionar={adicionarProduto}
          onImportar={() => setImportacao({})}
          onColunas={() => setPainelDeColunas(true)}
          onExportar={(formato) => exportacao.exportar(formato, filtro)}
        />
        <StatusDaExportacao exportacao={exportacao} />
        {podeEditar && haSelecao && (
          <BarraDeAcoesEmMassa
            selecao={selecao}
            filtro={filtro}
            podeSelecionarFiltro={todosMarcados && produtos.hasNextPage && !todoOFiltro}
            onSelecionarFiltro={() => setTodoOFiltro(true)}
            onLimpar={limparSelecao}
            onConcluida={setConcluida}
          />
        )}
        <AvisosDaTabela edicao={edicao} concluida={concluida} />
        {corpo()}
        <footer className={estilos.rodape}>
          <span className={estilos.dica}>
            {t.dicaTeclado} <kbd>{t.teclaAbre}</kbd> {t.abre} <kbd>{t.teclaAvanca}</kbd> {t.avanca} <kbd>{t.teclaSai}</kbd> {t.sai}
          </span>
        </footer>
      </section>
      {podeEditar && <PainelDeColunas aberto={painelDeColunas} colunas={colunas.data ?? []} onFechar={() => setPainelDeColunas(false)} />}
      <PainelDeFoto produto={fotoDe} podeEditar={podeEditar} onFechar={() => setFotoDe(null)} />
      {podeEditar && importacao && (
        <AssistenteDeImportacao colunas={colunas.data ?? []} importacaoId={importacao.id} onFechar={() => setImportacao(null)} />
      )}
    </div>
  );
}

function Vazio({ podeEditar, onAdicionar, onImportar }: { podeEditar: boolean; onAdicionar: () => void; onImportar: () => void }) {
  const t = useTextos().automacao.v2.produtos;
  return (
    <div className={estilos.vazio}>
      <div className={estilos.ilustracao} aria-hidden><IconeFrontendV2 nome="shopping-bag-3-line" /></div>
      <h2>{t.vazioTitulo}</h2>
      <p>{podeEditar ? t.vazioDescricao : t.vazioSomenteLeitura}</p>
      {podeEditar && (
        <div className={estilos.acoes}>
          <button type="button" className={estilos.botaoPrincipal} onClick={onAdicionar}>{t.adicionar}</button>
          <button type="button" className={estilos.botao} onClick={onImportar}>{t.importarPlanilha}</button>
        </div>
      )}
    </div>
  );
}

function StatusDaExportacao({ exportacao }: { exportacao: ReturnType<typeof useExportacaoDeProdutos> }) {
  const t = useTextos().automacao.v2.produtos.exportacao;
  const { pedindo, falhou, progresso, url } = exportacao;
  if (falhou) return <div className={estilos.exportacao} data-tom="erro" role="alert">{t.falhou}</div>;
  if (!pedindo && !progresso) return null;
  if (url) {
    return (
      <div className={estilos.exportacao} role="status">
        {t.pronta} <a href={url} rel="noopener">{t.baixar}</a>
      </div>
    );
  }
  const texto = progresso?.total
    ? preencher(t.andamento, { processadas: progresso.processadas, total: progresso.total })
    : t.andamentoSemTotal;
  return <div className={estilos.exportacao} role="status">{texto}</div>;
}
