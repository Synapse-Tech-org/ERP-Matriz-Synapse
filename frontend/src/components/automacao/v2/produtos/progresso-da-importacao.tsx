"use client";

import { useMutation } from "@tanstack/react-query";

import { preencher } from "@/components/gestao/apoio";
import { Button } from "@/components/ui/button";
import { ErroDeCarregamento } from "@/components/ui/erro-de-carregamento";
import { useTextos } from "@/lib/config/textos-provider";
import { baixarRecusadas, cancelarImportacao } from "@/lib/produtos/api";
import { mensagemDoProblema } from "@/lib/produtos/problemas";
import { TERMINAIS_DA_IMPORTACAO, useProgressoDaImportacao } from "@/lib/produtos/use-produtos";

import estilos from "./produtos.module.css";

function salvarArquivo({ blob, nome }: { blob: Blob; nome: string | null }, padrao: string) {
  const url = URL.createObjectURL(blob);
  const ancora = document.createElement("a");
  ancora.href = url;
  ancora.download = nome ?? padrao;
  document.body.append(ancora);
  ancora.click();
  ancora.remove();
  URL.revokeObjectURL(url);
}

/** Barra, contadores anunciados com `aria-live` e cancelar (§5.1, passos 5 a 7). */
export function ProgressoDaImportacao({ id }: { id: string }) {
  const textos = useTextos().automacao.v2.produtos;
  const t = textos.importacao;
  const progresso = useProgressoDaImportacao(id);
  const cancelar = useMutation({ mutationFn: () => cancelarImportacao(id) });
  const recusadas = useMutation({
    mutationFn: () => baixarRecusadas(id),
    onSuccess: (arquivo) => salvarArquivo(arquivo, t.arquivoRecusadas),
  });

  if (progresso.isError) return <ErroDeCarregamento mensagem={t.erro} onTentarNovamente={() => progresso.refetch()} />;
  const dados = progresso.data;
  if (!dados) return <p role="status" className={estilos.ajuda}>{textos.carregando}</p>;

  const terminou = TERMINAIS_DA_IMPORTACAO.includes(dados.status);
  const porcentagem = dados.total ? Math.min(100, Math.round((dados.processadas / dados.total) * 100)) : terminou ? 100 : 0;
  const linhas = dados.total
    ? preencher(t.processadas, { processadas: dados.processadas.toLocaleString("pt-BR"), total: dados.total.toLocaleString("pt-BR") })
    : preencher(t.processadasSemTotal, { processadas: dados.processadas.toLocaleString("pt-BR") });

  return (
    <div className={estilos.progresso}>
      <p role="status" className={dados.status === "FALHOU" ? estilos.mensagemDeErro : undefined}>
        {t.status[dados.status]}{dados.status === "FALHOU" && dados.erro ? ` ${dados.erro}` : ""}
      </p>
      <div className={estilos.barra} role="progressbar" aria-label={t.progresso} aria-valuemin={0} aria-valuemax={100}
        aria-valuenow={porcentagem} aria-valuetext={linhas}>
        <div style={{ width: `${porcentagem}%` }} />
      </div>
      <dl className={estilos.contadores} aria-live="polite" aria-atomic="true">
        <div className="col-span-full"><dt className={estilos.somenteLeitor}>{t.progresso}</dt><dd className="!text-sm !font-semibold">{linhas}</dd></div>
        <div><dt>{t.criadas}</dt><dd>{dados.criadas.toLocaleString("pt-BR")}</dd></div>
        <div><dt>{t.atualizadas}</dt><dd>{dados.atualizadas.toLocaleString("pt-BR")}</dd></div>
        <div><dt>{t.recusadas}</dt><dd>{dados.recusadas.toLocaleString("pt-BR")}</dd></div>
      </dl>
      {!terminou && (
        <Button type="button" variant="outline" className="self-start" disabled={cancelar.isPending || cancelar.isSuccess} onClick={() => cancelar.mutate()}>
          {cancelar.isSuccess ? t.cancelando : t.cancelar}
        </Button>
      )}
      {cancelar.isError && <p role="alert" className={estilos.mensagemDeErro}>{mensagemDoProblema(cancelar.error, t.erro)}</p>}
      {(dados.erros?.length ?? 0) > 0 && (
        <section aria-label={t.errosTitulo} className={estilos.listaDeErros}>
          <h3 className="font-semibold">{t.errosTitulo}</h3>
          {dados.erros!.map((erro) => <p key={erro.linha}>{preencher(t.erroLinha, { linha: erro.linha, motivo: erro.motivo })}</p>)}
        </section>
      )}
      {terminou && dados.recusadas > 0 && (
        <Button type="button" variant="outline" className="self-start" disabled={recusadas.isPending} onClick={() => recusadas.mutate()}>
          {t.baixarRecusadas}
        </Button>
      )}
      {recusadas.isError && <p role="alert" className={estilos.mensagemDeErro}>{t.erro}</p>}
    </div>
  );
}
