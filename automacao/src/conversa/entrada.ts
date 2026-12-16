export type ReferenciaMidia =
  | { tipo:'meta'; id:string }
  | { tipo:'evolution'; jid:string; jidAlternativo?:string }
  | { tipo:'z-api'; url:string };

export type ConteudoMidia = { tipo:'midia'; formato:'imagem'|'audio'|'video'|'documento';
  referencia?:ReferenciaMidia; legenda?:string; textoPreparado?:string };

export type ConteudoRecebido =
  | { tipo: 'texto'; texto: string }
  | ConteudoMidia
  | { tipo: 'clique'; origem: 'botao' | 'lista'; opcaoId: string; rotulo: string };

export interface MensagemRecebida {
  provedor: string;
  instancia: string;
  mensagemId: string;
  telefone: string;
  nomeContato?: string;
  mensagemRespondidaId: string | null;
  conteudo: ConteudoRecebido;
}

export interface AdaptadorEntrada {
  // A Meta pode trazer varias mensagens no mesmo evento.
  normalizar(payload: unknown, registrarIgnorado?: () => void): MensagemRecebida[];
}
