"use client";

import { useState } from "react";
import { ImagePlus } from "lucide-react";

import { preencher } from "@/components/gestao/apoio";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useTextos } from "@/lib/config/textos-provider";
import type { Produto } from "@/lib/produtos/types";
import { useEnvioDeFoto } from "@/lib/produtos/use-envio-de-foto";

import { AreaDeSoltar } from "./area-de-soltar";
import { PainelLateral } from "./painel-lateral";
import estilos from "./produtos.module.css";

const TIPOS_DE_IMAGEM = "image/jpeg,image/png,image/webp";

export function PainelDeFoto({ produto, podeEditar, onFechar }: { produto: Produto | null; podeEditar: boolean; onFechar: () => void }) {
  const textos = useTextos().automacao.v2.produtos;
  const t = textos.foto;
  const { foto, envio, removendo, enviar, remover } = useEnvioDeFoto(produto?.id ?? null, t);
  const [confirmarRemocao, setConfirmarRemocao] = useState(false);
  const nome = produto?.nome || textos.semNome;
  const atual = foto.data;
  const ocupado = envio.fase === "enviando" || removendo || atual?.status === "PROCESSANDO" || atual?.status === "AGUARDANDO";
  const ampliada = atual?.status === "PRONTA" ? atual.ampliadaUrl : null;

  return (
    <PainelLateral aberto={produto !== null} onFechar={onFechar} titulo={preencher(t.titulo, { nome })} descricao={t.descricao}
      rodape={podeEditar && ampliada ? (
        <Button type="button" variant="outline" disabled={ocupado} onClick={() => setConfirmarRemocao(true)}>{t.remover}</Button>
      ) : undefined}>
      <div className={estilos.fotoGrande}>
        {ampliada
          // URL assinada de 5 min do storage: o otimizador do Next não alcança o bucket privado.
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={ampliada} alt={preencher(t.ampliada, { nome })} />
          : <span className={estilos.ajuda}><ImagePlus aria-hidden className="mx-auto mb-2 size-8" />{t.sem}</span>}
      </div>
      <Situacao fase={envio} status={atual?.status} motivo={atual?.motivo ?? null} erroDeConsulta={foto.isError} />
      {podeEditar && (
        <AreaDeSoltar
          titulo={t.soltar}
          ou={t.ou}
          botao={ampliada ? t.trocar : t.escolher}
          formatos={t.formatos}
          aceitar={TIPOS_DE_IMAGEM}
          desabilitado={ocupado}
          onArquivo={(arquivo) => void enviar(arquivo)}
        />
      )}
      <Dialog open={confirmarRemocao} onOpenChange={(aberto) => !aberto && setConfirmarRemocao(false)}>
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>{t.removerTitulo}</DialogTitle>
            <DialogDescription>{t.removerDescricao}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setConfirmarRemocao(false)}>{textos.cancelar}</Button>
            <Button type="button" variant="destructive" onClick={() => { setConfirmarRemocao(false); void remover(); }}>{t.remover}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </PainelLateral>
  );
}

function Situacao({ fase, status, motivo, erroDeConsulta }: {
  fase: ReturnType<typeof useEnvioDeFoto>["envio"];
  status: string | undefined;
  motivo: string | null;
  erroDeConsulta: boolean;
}) {
  const t = useTextos().automacao.v2.produtos.foto;
  if (fase.fase === "enviando") {
    return (
      <div className={estilos.progresso} role="status">
        <span>{preencher(t.enviando, { porcentagem: fase.porcentagem })}</span>
        <div className={estilos.barra} role="progressbar" aria-label={t.progresso}
          aria-valuemin={0} aria-valuemax={100} aria-valuenow={fase.porcentagem}>
          <div style={{ width: `${fase.porcentagem}%` }} />
        </div>
      </div>
    );
  }
  if (fase.fase === "erro") return <p role="alert" className={estilos.mensagemDeErro}>{fase.mensagem}</p>;
  if (erroDeConsulta) return <p role="alert" className={estilos.mensagemDeErro}>{t.erro}</p>;
  if (status === "PROCESSANDO" || status === "AGUARDANDO") return <p role="status" className={estilos.ajuda}>{t.processando}</p>;
  if (status === "RECUSADA") return <p role="alert" className={estilos.mensagemDeErro}>{motivo ? `${t.recusada} ${motivo}` : t.recusada}</p>;
  return null;
}
