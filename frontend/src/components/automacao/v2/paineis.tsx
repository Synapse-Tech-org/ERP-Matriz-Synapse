"use client";

import type { GrupoDeCartao } from "@/lib/automacao/mapa-de-chaves";
import type { ParametroAutomacao } from "@/lib/automacao/types";

import estilos from "../automacao-v2.module.css";
import { ClassificacaoDoFunil } from "../classificacao-do-funil";
import type { AbaAutomacaoV2 } from "../moldura-automacao-v2";
import { CartaoDeAjustes } from "./cartao-de-ajustes";
import { EditorDeFaq } from "./editor-faq";
import { EditorDeMensagens } from "./editor-mensagens";
import { EditorDeExpediente, HorarioDeAtendimento } from "./editores-de-horario";

export interface PropsDoPainel {
  parametros: ParametroAutomacao[];
  podeEditar: boolean;
  /** Ausente para quem não pode abrir a aba Avançado. */
  onAbrirAvancado?: () => void;
  onAbrirAba: (aba: AbaAutomacaoV2) => void;
}

export const porChave = (parametros: ParametroAutomacao[], chave: string) => parametros.find((p) => p.chave === chave);

export function PainelFunilEComandos({ parametros, podeEditar }: PropsDoPainel) {
  return (
    <div className={estilos.paineis}>
      <ClassificacaoDoFunil visualV2 parametros={parametros} podeEditar={podeEditar} />
      <CartaoDeAjustes grupo="comandos" parametros={parametros} podeEditar={podeEditar} />
    </div>
  );
}

export function PainelConhecimento({ parametros, podeEditar, onAbrirAvancado }: PropsDoPainel) {
  return <EditorDeFaq parametro={porChave(parametros, "ia.faq")} podeEditar={podeEditar} onAbrirAvancado={onAbrirAvancado} />;
}

export function PainelSistema({ parametros, podeEditar, onAbrirAvancado }: PropsDoPainel) {
  return <EditorDeMensagens parametro={porChave(parametros, "automacao.mensagens_sistema")} podeEditar={podeEditar} onAbrirAvancado={onAbrirAvancado} />;
}

export function PainelRegrasDeEnvio({ parametros, podeEditar, onAbrirAvancado }: PropsDoPainel) {
  const expediente = porChave(parametros, "sistematicas.expediente");
  const restrito = porChave(parametros, "sistematicas.somente_horario_comercial")?.valor === "true";
  const cartao = (grupo: GrupoDeCartao) => <CartaoDeAjustes grupo={grupo} parametros={parametros} podeEditar={podeEditar} />;
  return (
    <div className={estilos.paineis}>
      <CartaoDeAjustes grupo="envio" parametros={parametros} podeEditar={podeEditar}>
        {expediente && <EditorDeExpediente parametro={expediente} podeEditar={podeEditar} restrito={restrito} onAbrirAvancado={onAbrirAvancado} />}
      </CartaoDeAjustes>
      {cartao("avaliacao")}
      {cartao("proativo")}
      {cartao("modeloMeta")}
      <HorarioDeAtendimento parametros={parametros} />
    </div>
  );
}
