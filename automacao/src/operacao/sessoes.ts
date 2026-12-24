import { randomBytes } from "node:crypto";
import { FalhaIdentidade, type ProvedorIdentidade, type UsuarioPainel } from "./identidade.js";

export interface Sessao {
  token: string;
  refreshToken?: string;
  usuario: UsuarioPainel;
  expiraEm: number;
  acessoExpiraEm: number;
  renovarEm?: number;
  verificarEm: number;
}

export interface ArmazemSessoes {
  ler(id: string): Promise<Sessao | undefined>;
  salvar(id: string, sessao: Sessao, nova?: boolean): Promise<boolean>;
  remover(id: string): Promise<void>;
  comTrava<T>(id: string, executar: () => Promise<T>): Promise<T>;
}

export const sessaoExpirada = () => new FalhaIdentidade("SESSAO_EXPIRADA", 401);
export const sessaoOcupada = () => new FalhaIdentidade("SESSAO_OCUPADA", 503);
const LIMITE_SESSAO_SEGUNDOS = 12 * 60 * 60;
const INTERVALO_VALIDACAO_MS = 30_000;

function renovarEm(agora: number, validadeSegundos: number) {
  const validadeMs = validadeSegundos * 1000;
  return agora + validadeMs - Math.min(30_000, validadeMs / 2);
}

class SessoesMemoria implements ArmazemSessoes {
  private readonly sessoes = new Map<string, Sessao>();
  private readonly ocupadas = new Set<string>();
  constructor(private readonly agora: () => number) {}
  async ler(id: string) { return this.sessoes.get(id); }
  async salvar(id: string, sessao: Sessao, nova = false) {
    if (!nova && !this.sessoes.has(id)) return false;
    if (nova) {
      for (const [chave, s] of this.sessoes) if (s.expiraEm <= this.agora()) this.sessoes.delete(chave);
      if (this.sessoes.size >= 100) throw new FalhaIdentidade("LIMITE_DE_SESSOES", 503);
    }
    this.sessoes.set(id, sessao);
    return true;
  }
  async remover(id: string) { this.sessoes.delete(id); }
  async comTrava<T>(id: string, executar: () => Promise<T>): Promise<T> {
    if (this.ocupadas.has(id)) throw sessaoOcupada();
    this.ocupadas.add(id);
    try { return await executar(); } finally { this.ocupadas.delete(id); }
  }
}

export class SessoesPainel {
  constructor(
    private readonly identidade: ProvedorIdentidade,
    private readonly agora: () => number = Date.now,
    private readonly armazem: ArmazemSessoes = new SessoesMemoria(agora),
  ) {}

  async entrar(email: string, senha: string) {
    const login = await this.identidade.autenticar(email, senha);
    const id = randomBytes(32).toString("hex");
    const agora = this.agora();
    const podeRenovar = Boolean(login.refreshToken && this.identidade.renovar);
    const validadeSegundos = podeRenovar ? LIMITE_SESSAO_SEGUNDOS
      : Math.min(login.validadeSegundos, LIMITE_SESSAO_SEGUNDOS);
    if (!await this.armazem.salvar(id, {
      token: login.token, usuario: login.usuario,
      ...(login.refreshToken ? { refreshToken: login.refreshToken } : {}),
      expiraEm: agora + validadeSegundos * 1000,
      acessoExpiraEm: agora + login.validadeSegundos * 1000,
      ...(podeRenovar ? { renovarEm:renovarEm(agora,login.validadeSegundos) } : {}),
      verificarEm: agora + INTERVALO_VALIDACAO_MS,
    }, true)) throw sessaoOcupada();
    return { id, usuario: login.usuario, validadeSegundos };
  }

  private async ativa(id: string): Promise<Sessao> {
    const sessao = await this.armazem.ler(id);
    if (!sessao || sessao.expiraEm <= this.agora()) throw sessaoExpirada();
    return sessao;
  }

  private async vigente(id: string | undefined): Promise<Sessao> {
    if (!id || !/^[a-f0-9]{64}$/.test(id)) throw sessaoExpirada();
    const limiteAcesso = (s: Sessao) => s.renovarEm ?? s.acessoExpiraEm;
    const precisaValidar = (s: Sessao) => Math.min(s.verificarEm, limiteAcesso(s)) <= this.agora();
    const atual = await this.ativa(id);
    if (!precisaValidar(atual)) return atual;
    return this.armazem.comTrava(id, async () => {
      let sessao = await this.ativa(id);
      if (!precisaValidar(sessao)) return sessao;
      try {
        if (limiteAcesso(sessao) <= this.agora()) {
          if (!sessao.refreshToken || !this.identidade.renovar) throw sessaoExpirada();
          const renovada = await this.identidade.renovar(sessao.refreshToken);
          if (!renovada.refreshToken) throw sessaoExpirada();
          const agora = this.agora();
          sessao = { ...sessao, token: renovada.token, refreshToken: renovada.refreshToken,
            acessoExpiraEm: agora + renovada.validadeSegundos * 1000,
            renovarEm: renovarEm(agora,renovada.validadeSegundos), verificarEm: 0 };
          // O CRM gira o refresh token. Persistir o novo antes de consultar permissoes.
          if (!await this.armazem.salvar(id, sessao)) throw sessaoExpirada();
        }
        const usuario = await this.identidade.validar(sessao.token);
        if (usuario.id !== sessao.usuario.id) throw sessaoExpirada();
        sessao = { ...sessao, usuario, verificarEm: this.agora() + INTERVALO_VALIDACAO_MS };
        if (!await this.armazem.salvar(id, sessao)) throw sessaoExpirada();
        return sessao;
      } catch (erro) {
        if (erro instanceof FalhaIdentidade && (erro.status === 401 || erro.status === 403))
          await this.armazem.remover(id);
        throw erro;
      }
    });
  }

  async consultar(id: string | undefined) { return (await this.vigente(id)).usuario; }
  async tokenParaCrm(id: string | undefined) { return (await this.vigente(id)).token; }

  async sair(id: string | undefined): Promise<void> {
    if (!id || !/^[a-f0-9]{64}$/.test(id)) return;
    await this.armazem.comTrava(id, async () => {
      const sessao = await this.armazem.ler(id);
      await this.armazem.remover(id);
      // A sessao local ja foi revogada, mesmo se o CRM estiver fora do ar.
      if (sessao?.refreshToken) await this.identidade.encerrar?.(sessao.refreshToken).catch(() => {});
    });
  }
}
