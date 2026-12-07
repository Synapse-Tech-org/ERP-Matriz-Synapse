import type { CanalDeCliente, ConfiguracaoDeGravacao, ModoDeGravacao } from "./tipos";

/**
 * Padrão da demonstração: o mesmo "livre" que a janela usava antes do PR 4, para quem nunca abriu
 * a Gestão ver a janela de ligação igual.
 */
export const CONFIGURACAO_DE_GRAVACAO_PADRAO: ConfiguracaoDeGravacao = {
  gravarPorPadrao: true,
  atendentePodeDesligar: true,
  atendentePodeGravar: true,
  canais: { fixo: true, whatsapp: true },
};

/** A regra do mockup (GestaoV2.dc.html:739): cada filho só vale debaixo do seu pai. */
export function modoDaConfiguracao(configuracao: ConfiguracaoDeGravacao): ModoDeGravacao {
  if (configuracao.gravarPorPadrao) return configuracao.atendentePodeDesligar ? "livre" : "obrigatoria";
  return configuracao.atendentePodeGravar ? "manual" : "desligada";
}

/** Numa linha fora dos "Canais gravados", a ligação sai sem gravação. */
export function modoNoCanal(configuracao: ConfiguracaoDeGravacao, canal: CanalDeCliente): ModoDeGravacao {
  return configuracao.canais[canal] ? modoDaConfiguracao(configuracao) : "desligada";
}
