import type { AdaptadorEntrada, ConteudoRecebido, MensagemRecebida } from './entrada.js';

import { objeto, texto } from './json.js';

function conteudoDaMensagem(m: Record<string, unknown>):
  { conteudo: ConteudoRecebido; referencia: string | null } | null {
  for (const campo of ['buttonsResponseMessage', 'templateButtonReplyMessage', 'listResponseMessage']) {
    if (!(campo in m)) continue;
    const item = objeto(m[campo]);
    const lista = campo === 'listResponseMessage';
    const opcaoId = texto(lista ? objeto(item.singleSelectReply).selectedRowId :
      campo === 'buttonsResponseMessage' ? item.selectedButtonId : item.selectedId);
    const rotulo = texto(lista ? item.title : item.selectedDisplayText);
    if (!opcaoId || !rotulo) return null;
    return { conteudo: { tipo: 'clique', origem: lista ? 'lista' : 'botao', opcaoId, rotulo },
      referencia: texto(objeto(item.contextInfo).stanzaId) };
  }
  if ('interactiveResponseMessage' in m) {
    const item = objeto(m.interactiveResponseMessage);
    const resposta = objeto(item.nativeFlowResponseMessage);
    // Somente respostas rapidas com ID. Nao interprete outros Native Flows nem seus rotulos.
    const params = texto(resposta.paramsJson);
    if (resposta.name !== 'quick_reply' || !params || params.length > 8192) return null;
    try {
      const dados = objeto(JSON.parse(params));
      const opcaoId = texto(dados.id);
      if (!opcaoId) return null;
      return { conteudo:{tipo:'clique',origem:'botao',opcaoId,rotulo:texto(dados.display_text) ?? ''},
        referencia:texto(objeto(item.contextInfo).stanzaId) };
    } catch { return null; }
  }
  const formatos = { imageMessage: 'imagem', audioMessage: 'audio', videoMessage: 'video', documentMessage: 'documento' } as const;
  for (const [campo, formato] of Object.entries(formatos)) {
    if (!m[campo] || typeof m[campo] !== 'object') continue;
    const midia = objeto(m[campo]), legenda = texto(midia.caption)?.slice(0,1000);
    return { conteudo: { tipo:'midia',formato,...(legenda ? {legenda} : {}) }, referencia: texto(objeto(midia.contextInfo).stanzaId) };
  }
  const estendido = objeto(m.extendedTextMessage);
  const mensagem = texto(m.conversation) ?? texto(estendido.text);
  return mensagem ? { conteudo: { tipo: 'texto', texto: mensagem }, referencia: texto(objeto(estendido.contextInfo).stanzaId) } : null;
}

export class EntradaEvolution implements AdaptadorEntrada {
  constructor(private readonly instancia: string) {}

  normalizar(payload: unknown): MensagemRecebida[] {
    const raiz = objeto(payload);
    if (!this.instancia || raiz.instance !== this.instancia || raiz.event !== 'messages.upsert') return [];
    const dados = objeto(raiz.data);
    const chave = objeto(dados.key);
    if (chave.fromMe !== false || !Number.isSafeInteger(dados.messageTimestamp) || Number(dados.messageTimestamp) <= 0) return [];
    const jid = texto(chave.remoteJid);
    // Um LID nao e um telefone; so usamos o numero alternativo fornecido pelo canal.
    const destino = jid?.endsWith('@lid') ? texto(chave.remoteJidAlt) : jid;
    const telefone = destino?.match(/^([1-9]\d{7,14})@s\.whatsapp\.net$/)?.[1];
    const mensagemId = texto(chave.id);
    if (!telefone || !mensagemId) return [];
    let mensagem = objeto(dados.message);
    for (let i = 0; i < 3; i++) {
      const campo = ['ephemeralMessage', 'viewOnceMessage', 'viewOnceMessageV2', 'documentWithCaptionMessage'].find(k => k in mensagem);
      if (!campo) break;
      mensagem = objeto(objeto(mensagem[campo]).message);
    }
    const item = conteudoDaMensagem(mensagem);
    const nomeContato = texto(dados.pushName);
    const jidAlternativo = texto(chave.remoteJidAlt);
    const conteudo = item?.conteudo.tipo==='midia' && jid
      ? {...item.conteudo,referencia:{tipo:'evolution' as const,jid,...(jidAlternativo ? {jidAlternativo} : {})}}
      : item?.conteudo;
    return item && conteudo ? [{ provedor: 'evolution', instancia: this.instancia, telefone, mensagemId,
      ...(nomeContato ? {nomeContato} : {}),
      conteudo, mensagemRespondidaId: item.referencia }] : [];
  }
}
