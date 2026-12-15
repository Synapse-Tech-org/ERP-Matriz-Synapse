import { createClient } from "redis";
import { createHash, randomUUID } from "node:crypto";
import type { MensagemRecebida } from "./entrada.js";

export const LIMITE_ITENS_BUFFER = 12;
export const LIMITE_MIDIAS_BUFFER = 3;
const TTL_SEGUNDOS = 3600;
const MAX_ESPERA_MS = 45_000;
const TTL_LOTE_MS = 600_000;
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
  if redis.call('LLEN',fila) >= tonumber(ARGV[1]) then return 0 end
  local inicio = tonumber(redis.call('GET',KEYS[2] .. ':inicio')) or agora
  redis.call('SET',KEYS[2] .. ':inicio',inicio,'EX',ARGV[2])
  redis.call('RPUSH',fila,ARGV[3])
  redis.call('EXPIRE',fila,ARGV[2])
  redis.call('ZADD',KEYS[1],math.min(agora+ARGV[4],inicio+ARGV[5]),KEYS[2])
  redis.call('EXPIRE',KEYS[1],ARGV[2])
  return 1`;

// Reserva, leitura e retirada do lote sao uma unica operacao. Mensagens
// acrescentadas depois entram em outra lista e nunca somem na liberacao.
const retirar = `${agora}
  redis.call('ZREMRANGEBYSCORE',KEYS[1],'-inf',agora-tonumber(ARGV[3]))
  local prontos = redis.call('ZRANGEBYSCORE',KEYS[1],'-inf',agora,'LIMIT',0,32)
  for _,escopo in ipairs(prontos) do
    if redis.call('EXISTS',escopo .. ':lote') == 0 then
      local itens = redis.call('LRANGE',escopo .. ':fila',0,-1)
      redis.call('ZREM',KEYS[1],escopo)
      if #itens > 0 then
        redis.call('SET',escopo .. ':lote',ARGV[1],'PX',ARGV[2])
        redis.call('DEL',escopo .. ':fila',escopo .. ':inicio')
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
  const escopo = (at:string,m:MensagemRecebida) => prefixo+":"+hash(JSON.stringify([m.provedor,m.instancia,at]));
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
  return {
    async adicionar(atendimento:string,m:MensagemRecebida) {
      const item=JSON.stringify(m);
      if (Buffer.byteLength(item)>16*1024) throw new Error("BUFFER_ITEM_EXCEDE_LIMITE");
      const aceito=await evalSeguro(adicionar,[indice,escopo(atendimento,m)],
        [String(LIMITE_ITENS_BUFFER),String(TTL_SEGUNDOS),item,String(janela*1000),String(MAX_ESPERA_MS)]);
      if (aceito!==1) throw new Error("BUFFER_LIMITE_ATINGIDO");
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
      await evalSeguro("if redis.call('GET',KEYS[1])==ARGV[1] then redis.call('DEL',KEYS[1]) end",
        [lote.escopo+":lote"],[lote.id]);
    },
    async cancelar(atendimento:string,m:MensagemRecebida) {
      await evalSeguro(`redis.call('ZREM',KEYS[1],KEYS[2])
        redis.call('DEL',KEYS[2]..':fila',KEYS[2]..':inicio',KEYS[2]..':lote')`,[indice,escopo(atendimento,m)],[]);
    },
    fechar() { if (cliente.isOpen) cliente.destroy(); }
  };
}
