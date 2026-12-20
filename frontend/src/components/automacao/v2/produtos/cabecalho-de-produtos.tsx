"use client";

import { ChevronDown, Columns3, Ellipsis, FileSpreadsheet, Plus } from "lucide-react";

import { preencher } from "@/components/gestao/apoio";
import { IconeFrontendV2 } from "@/components/shell/icone-frontend-v2";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useTextos } from "@/lib/config/textos-provider";
import type { ColunaDoProduto, ContagemDeProdutos, FiltroDeProdutos, FormatoDeExportacao } from "@/lib/produtos/types";

import estilos from "./produtos.module.css";

const QUALQUER = "__qualquer__";

interface Props {
  contagem: ContagemDeProdutos | undefined;
  busca: string;
  onBusca: (busca: string) => void;
  filtro: FiltroDeProdutos;
  onFiltro: (filtro: FiltroDeProdutos) => void;
  colunas: readonly ColunaDoProduto[];
  podeEditar: boolean;
  onAdicionar: () => void;
  onImportar: () => void;
  onColunas: () => void;
  onExportar: (formato: FormatoDeExportacao) => void;
}

export function filtroAtivo(filtro: FiltroDeProdutos): boolean {
  return filtro.ativo !== undefined || filtro.foto !== undefined || Object.keys(filtro.f ?? {}).length > 0;
}

export function CabecalhoDeProdutos({ contagem, busca, onBusca, filtro, onFiltro, colunas, podeEditar, onAdicionar, onImportar, onColunas, onExportar }: Props) {
  const t = useTextos().automacao.v2.produtos;
  const alternar = <K extends "ativo" | "foto">(chave: K, valor: FiltroDeProdutos[K]) =>
    onFiltro({ ...filtro, [chave]: filtro[chave] === valor ? undefined : valor });
  const listas = colunas.filter((coluna) => coluna.ativa && coluna.tipo === "LISTA" && (coluna.opcoes?.length ?? 0) > 0);

  function escolherOpcao(chave: string, valor: string) {
    const f = { ...filtro.f };
    if (valor === QUALQUER) delete f[chave];
    else f[chave] = valor;
    onFiltro({ ...filtro, f });
  }

  return (
    <div className={estilos.ferramentas}>
      <div className={estilos.ferramentasTopo}>
        {contagem && (
          <span className={estilos.contagem}>
            {preencher(contagem.total === 1 ? t.contagemUm : t.contagem, { total: contagem.total.toLocaleString("pt-BR"), ativos: contagem.ativos.toLocaleString("pt-BR") })}
          </span>
        )}
        <label className={estilos.busca}>
          <IconeFrontendV2 nome="search-line" />
          <input type="search" aria-label={t.buscar} placeholder={t.buscar} value={busca} onChange={(evento) => onBusca(evento.target.value)} />
        </label>
        {podeEditar && (
          <div className={estilos.acoes}>
            <button type="button" className={estilos.botaoPrincipal} onClick={onAdicionar}><Plus aria-hidden />{t.adicionar}</button>
            <button type="button" className={estilos.botao} onClick={onImportar}><FileSpreadsheet aria-hidden />{t.importar}</button>
            <button type="button" className={estilos.botao} onClick={onColunas}><Columns3 aria-hidden />{t.colunas}</button>
            <DropdownMenu>
              <DropdownMenuTrigger className={`${estilos.botao} ${estilos.icone}`} aria-label={t.maisAcoes}>
                <Ellipsis aria-hidden />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-auto">
                <DropdownMenuItem onClick={() => onExportar("XLSX")}>{t.exportacao.xlsx}</DropdownMenuItem>
                <DropdownMenuItem onClick={() => onExportar("CSV")}>{t.exportacao.csv}</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        )}
      </div>
      <div className={estilos.chips} role="group" aria-label={t.filtros}>
        <button type="button" className={estilos.chip} aria-pressed={filtro.ativo === true} onClick={() => alternar("ativo", true)}>{t.ativos}</button>
        <button type="button" className={estilos.chip} aria-pressed={filtro.ativo === false} onClick={() => alternar("ativo", false)}>{t.inativos}</button>
        <button type="button" className={estilos.chip} aria-pressed={filtro.foto === "com"} onClick={() => alternar("foto", "com")}>{t.comFoto}</button>
        <button type="button" className={estilos.chip} aria-pressed={filtro.foto === "sem"} onClick={() => alternar("foto", "sem")}>{t.semFoto}</button>
        {listas.map((coluna) => {
          const escolhido = filtro.f?.[coluna.chave];
          return (
            <DropdownMenu key={coluna.chave}>
              <DropdownMenuTrigger className={estilos.chip} data-ativo={escolhido !== undefined}>
                {escolhido === undefined ? coluna.rotulo : preencher(t.filtroDaColuna, { coluna: coluna.rotulo, valor: escolhido })}
                <ChevronDown aria-hidden />
              </DropdownMenuTrigger>
              <DropdownMenuContent className="w-auto">
                <DropdownMenuRadioGroup value={escolhido ?? QUALQUER} onValueChange={(valor) => escolherOpcao(coluna.chave, String(valor))}>
                  <DropdownMenuRadioItem value={QUALQUER}>{t.qualquerValor}</DropdownMenuRadioItem>
                  {coluna.opcoes!.map((opcao) => <DropdownMenuRadioItem key={opcao} value={opcao}>{opcao}</DropdownMenuRadioItem>)}
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          );
        })}
        {filtroAtivo(filtro) && (
          <button type="button" className={estilos.limpar} onClick={() => onFiltro({ q: filtro.q })}>{t.limparFiltros}</button>
        )}
      </div>
    </div>
  );
}
