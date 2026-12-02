import { createHash, randomBytes } from "node:crypto";
import { createClient } from "redis";
import { FalhaIdentidade } from "./identidade.js";
import type { ArmazemSessoes, Sessao } from "./sessoes.js";

export function criarArmazemSessoesRedis(url: string, escopo: string, avisar: () => void) {
  const prefixo = "automacao:painel:sessao:v1:" + createHash("sha256").update(escopo).digest("hex") + ":";
  const cliente = createClient({ url, disableOfflineQueue: true,
    socket: { connectTimeout: 3000, reconnectStrategy: false } });
  cliente.on("error", avisar);
  let conexao: Promise<unknown> | undefined;
  let fechado = false;

  async function usar<T>(executar: () => Promise<T>) {
    try {
      if (fechado) throw new Error();
      if (!cliente.isReady) {
        conexao ??= cliente.connect().finally(() => { conexao = undefined; });
        await conexao;
      }
      return await executar();
    } catch {
      throw new FalhaIdentidade("SESSOES_REDIS_INDISPONIVEIS", 503);
    }
  }
  const armazem: ArmazemSessoes = {
    async ler(id) {
      const valor = await usar(() => cliente.get(prefixo + id));
      return valor ? JSON.parse(valor) as Sessao : undefined;
    },
    async salvar(id, sessao, nova = false) {
      const ttl = sessao.expiraEm - Date.now();
      if (ttl <= 0) return false;
      return await usar(() => cliente.set(prefixo + id, JSON.stringify(sessao),
        { PX: ttl, condition: nova ? "NX" : "XX" })) === "OK";
    },
    async remover(id) { await usar(() => cliente.del(prefixo + id)); },
    async comTrava(id, executar) {
      const chave = prefixo + "trava:" + id;
      const dono = randomBytes(16).toString("hex");
      // O CRM invalida o token anterior a cada renovacao; so um processo pode renova-lo.
      if (await usar(() => cliente.set(chave, dono, { NX: true, PX: 30000 })) !== "OK")
        throw new FalhaIdentidade("SESSAO_EM_ATUALIZACAO", 503);
      try { return await executar(); }
      finally {
        await usar(() => cliente.eval(
          "if redis.call('GET',KEYS[1]) == ARGV[1] then return redis.call('DEL',KEYS[1]) end return 0",
          { keys: [chave], arguments: [dono] },
        )).catch(avisar);
      }
    },
  };
  return { armazem, fechar() { fechado = true; if (cliente.isOpen) cliente.destroy(); } };
}
