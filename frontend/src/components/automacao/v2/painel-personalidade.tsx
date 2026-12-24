"use client";

import { destinoDaChave } from "@/lib/automacao/mapa-de-chaves";
import { useTextos } from "@/lib/config/textos-provider";

import estilos from "../automacao-v2.module.css";
import { BarraDeSalvar } from "./barra-de-salvar";
import { DetalhesTecnicos } from "./cartao-de-ajustes";
import { CartaoDeParametros } from "./cartao-de-parametros";
import { CartaoDeRegras } from "./cartao-de-regras";
import { CartaoDoPerfil } from "./cartao-do-perfil";
import type { PropsDoPainel } from "./paineis";
import { useRascunhos } from "./use-rascunhos";

/** Interruptores gravam na hora; o que é digitado ou escolhido espera a barra de salvar. */
export function PainelPersonalidade({ parametros, podeEditar, onAbrirAba }: PropsDoPainel) {
  const t = useTextos().automacao.v2;
  const daAba = parametros.filter((p) => destinoDaChave(p.chave).aba === "personalidade");
  const rascunhos = useRascunhos(daAba.filter((p) => p.tipo !== "BOOLEAN"));
  const comuns = { parametros: daAba, rascunhos, podeEditar };
  return (
    <div className={estilos.paineis}>
      <CartaoDoPerfil {...comuns} onAbrirBase={() => onAbrirAba("conhecimento")} />
      <CartaoDeRegras {...comuns} />
      <CartaoDeParametros {...comuns} />
      <DetalhesTecnicos chaves={daAba.map((p) => p.chave)} />
      <BarraDeSalvar
        sujo={rascunhos.sujo}
        salvando={rascunhos.salvando}
        salvo={rascunhos.salvo}
        impedimento={rascunhos.invalido ? t.comum.corrijaParaSalvar : null}
        onSalvar={() => void rascunhos.salvar()}
        onDescartar={rascunhos.descartar}
      />
    </div>
  );
}
