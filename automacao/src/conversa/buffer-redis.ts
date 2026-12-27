import { createClient } from "redis";
import type { EstadoMenu } from "./agente/menu-numerado.js";
import { createHash, randomUUID } from "node:crypto";
import type { MensagemRecebida } from "./entrada.js";

export const LIMITE_ITENS_BUFFER = 12;
export const LIMITE_MIDIAS_BUFFER = 3;
const TTL_SEGUNDOS = 3600;
const MAX_ESPERA_MS = 45_000;
const TTL_LOTE_MS = 600_000;
const TTL_PREPARO_MS = 180_000;
const LIMITE_BYTES_ITEM = 16 * 1024;
export type LoteConversa = { id:string; escopo:string; itens:MensagemRecebida[] };

const hash = (s:string) => createHash("sha256").update(s).digest("hex");
export function chaveBuffer(instancia:string, atendimento:string) {
  if (!instancia.trim() || !atendimento.trim()) throw new Error("BUFFER_SEM_ESCOPO");
  return "automacao:conversa:v2:"+hash(JSON.stringify([instancia,atendimento]));
}

// Usar a hora do Redis para duas replicas nao discordarem sobre o fim da janela.
const agora = `local t = redis.call('TIME')
  local agora = t[1]*1000 + math.floor(t[2]/1000)`;

const adicionar = `${agora}
  local fila = KEYS[2] .. ':fila'
  if ARGV[6] ~= '' and redis.call('GET',KEYS[2] .. ':preparo') ~= ARGV[6] then return -1 end
  if redis.call('LLEN',fila) >= tonumber(ARGV[1]) then return 0 end
  local inicio = tonumber(redis.call('GET',KEYS[2] .. ':inicio')) or agora
  redis.call('SET',KEYS[2] .. ':inicio',inicio,'EX',ARGV[2])
  redis.call('RPUSH',fila,ARGV[3])
  redis.call('EXPIRE',fila,ARGV[2])
  if ARGV[7] == 'midia' then
    redis.call('INCR',KEYS[2] .. ':midias')
    redis.call('EXPIRE',KEYS[2] .. ':midias',ARGV[2])
  end
  redis.call('ZADD',KEYS[1],math.min(agora+ARGV[4],inicio+ARGV[5]),KEYS[2])
  redis.call('EXPIRE',KEYS[1],ARGV[2])
  return 1`;

const reservarPreparo = `
  if redis.call('LLEN',KEYS[1] .. ':fila') >= tonumber(ARGV[1]) then return 0 end
  if not redis.call('SET',KEYS[1] .. ':preparo',ARGV[2],'PX',ARGV[3],'NX') then return -1 end
  if tonumber(redis.call('GET',KEYS[1] .. ':midias') or '0') >= tonumber(ARGV[4]) then return 2 end
  return 1`;

const liberarReserva = "if redis.call('GET',KEYS[1])==ARGV[1] then redis.call('DEL',KEYS[1]) end";

// Reserva, leitura e retirada do lote sao uma unica operacao. Mensagens
// acrescentadas depois entram em outra lista e nunca somem na liberacao.
const retirar = `${agora}
  redis.call('ZREMRANGEBYSCORE',KEYS[1],'-inf',agora-tonumber(ARGV[3]))
  local prontos = redis.call('ZRANGEBYSCORE',KEYS[1],'-inf',agora,'LIMIT',0,32)
  for _,escopo in ipairs(prontos) do
    if redis.call('EXISTS',escopo .. ':lote',escopo .. ':preparo') == 0 then
      local itens = redis.call('LRANGE',escopo .. ':fila',0,-1)
      redis.call('ZREM',KEYS[1],escopo)
      if #itens > 0 then
        redis.call('SET',escopo .. ':lote',ARGV[1],'PX',ARGV[2])
        redis.call('DEL',escopo .. ':fila',escopo .. ':inicio',escopo .. ':midias')
        table.insert(itens,1,escopo)
        return itens
      end
    end
  end
  return {}`;

export async function conectarBuffer(url:string, tenant:string, janela:number,onErro:()=>void) {
  if (!tenant.trim()) throw new Error("BUFFER_SEM_INSTANCIA");
  const cliente=createClient({url,disableOfflineQueue:true,
    socket:{connectTimeout:5000,reconnectStrategy:tentativa=>Math.min(250*2**Math.min(tentativa,4),4000)}});
  cliente.on("error",onErro);
  const prefixo = chaveBuffer("tenant",tenant);
  const indice = prefixo + ":prontos";
  const escopo = (at:string,m:Pick<MensagemRecebida,"provedor"|"instancia">) => prefixo+":"+hash(JSON.stringify([m.provedor,m.instancia,at]));
  const evalSeguro = async (script:string,keys:string[],args:string[]) => {
    try { return await cliente.eval(script,{keys,arguments:args}); }
    catch { throw new Error("BUFFER_REDIS_INDISPONIVEL"); }
  };
  let limiteConexao:NodeJS.Timeout|undefined;
  try {
    await Promise.race([cliente.connect(),new Promise<never>((_ok,rejeitar)=>{
      limiteConexao=setTimeout(()=>rejeitar(new Error("BUFFER_REDIS_INDISPONIVEL")),5000);
    })]);
  } catch {
    if (cliente.isOpen) cliente.destroy();
    throw new Error("BUFFER_REDIS_INDISPONIVEL");
  } finally { if (limiteConexao) clearTimeout(limiteConexao); }
  const menuNumerado:EstadoMenu = {
    async ler(at,m) {
      return await evalSeguro("return redis.call('GET',KEYS[1])",[escopo(at,m)+":menu"],[]) as string|null;
    },
    async guardar(at,m,valor) {
      await evalSeguro("redis.call('SET',KEYS[1],ARGV[1],'EX',1800)",[escopo(at,m)+":menu"],[valor]);
    },
    async consumir(at,m,valor) {
      // So um turno pode consumir a mesma escolha, mesmo com workers concorrentes.
      return await evalSeguro(`if redis.call('GET',KEYS[1])==ARGV[1] then
        return redis.call('DEL',KEYS[1]) end return 0`,[escopo(at,m)+":menu"],[valor])===1;
    },
  };
  async function inserir(chave:string,m:MensagemRecebida, reserva="", midia=false) {
    let item=JSON.stringify(m);
    if (m.conteudo.tipo==="midia" && m.conteudo.textoPreparado !== undefined) {
      let textoPreparado = m.conteudo.textoPreparado;
      while (Buffer.byteLength(item)>LIMITE_BYTES_ITEM && textoPreparado.length) {
        textoPreparado = textoPreparado.slice(0,Math.floor(textoPreparado.length/2)).replace(/[\uD800-\uDBFF]$/u,"");
        item = JSON.stringify({...m,conteudo:{...m.conteudo,textoPreparado}});
      }
    }
    if (Buffer.byteLength(item)>LIMITE_BYTES_ITEM) throw new Error("BUFFER_ITEM_EXCEDE_LIMITE");
    const aceito=await evalSeguro(adicionar,[indice,chave],
      [String(LIMITE_ITENS_BUFFER),String(TTL_SEGUNDOS),item,String(janela*1000),String(MAX_ESPERA_MS),reserva,midia?"midia":""]);
    if (aceito===-1) throw new Error("BUFFER_LOTE_SUPERADO");
    if (aceito!==1) throw new Error("BUFFER_LIMITE_ATINGIDO");
  }
  return {
    menuNumerado,
    async adicionar(atendimento:string,m:MensagemRecebida) {
      await inserir(escopo(atendimento,m),m);
    },
    async adicionarMidia(atendimento:string,m:MensagemRecebida,preparar:(limiteAtingido:boolean)=>Promise<string>) {
      if (m.conteudo.tipo!=="midia") throw new Error("MIDIA_TIPO_NAO_SUPORTADO");
      const chave=escopo(atendimento,m), token=randomUUID(), preparo=chave+":preparo";
      const reserva=await evalSeguro(reservarPreparo,[chave],[String(LIMITE_ITENS_BUFFER),token,
        String(TTL_PREPARO_MS),String(LIMITE_MIDIAS_BUFFER)]);
      if (reserva===0) throw new Error("BUFFER_LIMITE_ATINGIDO");
      if (reserva===-1) throw new Error("BUFFER_PREPARO_OCUPADO");
      try {
        // O coletor espera a leitura da midia; apenas seu texto entra na fila.
        const textoPreparado=await preparar(reserva===2);
        await inserir(chave,{...m,conteudo:{tipo:"midia",formato:m.conteudo.formato,textoPreparado}},token,reserva===1);
      } finally { await evalSeguro(liberarReserva,[preparo],[token]); }
    },
    async retirar():Promise<LoteConversa|null> {
      const id=randomUUID();
      const [chave,...itens]=await evalSeguro(retirar,[indice],[id,String(TTL_LOTE_MS),String(TTL_SEGUNDOS*1000)]) as string[];
      return chave ? {id,escopo:chave,itens:itens.map(i=>JSON.parse(i) as MensagemRecebida)} : null;
    },
    async vigente(lote:LoteConversa,atendimento:string,m:MensagemRecebida) {
      return escopo(atendimento,m)===lote.escopo &&
        await evalSeguro("return redis.call('GET',KEYS[1])",[lote.escopo+":lote"],[])===lote.id;
    },
    async concluir(lote:LoteConversa) {
      await evalSeguro(liberarReserva,
        [lote.escopo+":lote"],[lote.id]);
    },
    async cancelar(atendimento:string,m:Pick<MensagemRecebida,"provedor"|"instancia">) {
      await evalSeguro(`redis.call('ZREM',KEYS[1],KEYS[2])
        redis.call('DEL',KEYS[2]..':fila',KEYS[2]..':inicio',KEYS[2]..':lote',KEYS[2]..':preparo',KEYS[2]..':midias',KEYS[2]..':menu')`,[indice,escopo(atendimento,m)],[]);
    },
    fechar() { if (cliente.isOpen) cliente.destroy(); }
  };
}
