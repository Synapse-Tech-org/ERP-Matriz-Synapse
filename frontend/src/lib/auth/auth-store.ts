import { create } from "zustand";
import { limparEstadosRecuperaveis } from "@/lib/erros/estado-recuperavel";

interface SessaoIniciada {
  accessToken: string;
  expiraEmSegundos: number;
  /** Só disponível logo após login (o usuário acabou de digitar) — não sobrevive a um refresh. */
  email?: string;
}

interface AuthState {
  accessToken: string | null;
  /** epoch ms — quando o access token expira. */
  expiraEm: number | null;
  email: string | null;
  papel: string | null;
  usuarioId: string | null;
  /** Maior revisão anunciada pelo servidor; sobrevive ao refresh que troca o papel e o cache. */
  revisaoMinimaDeAcesso: number | null;
  /** true enquanto a senha for provisória (E29) — decidido pelo backend, só lido aqui. */
  precisaTrocarSenha: boolean;
  status: "carregando" | "autenticado" | "nao-autenticado";
  aberturaDoPainel: "ociosa" | "em-andamento" | "erro";
  definirSessao: (sessao: SessaoIniciada) => void;
  observarRevisaoDeAcesso: (revisao: number) => void;
  limparSessao: () => void;
  iniciarAberturaDoPainel: () => void;
  concluirAberturaDoPainel: () => void;
  falharAberturaDoPainel: () => void;
}

/**
 * Decodifica o payload do JWT sem validar assinatura — só para leitura de exibição/roteamento
 * (`papel` no rodapé da sidebar, `senha_provisoria` para o redirecionamento de primeiro acesso). A
 * validação de verdade é sempre do backend: qualquer rota que dependa de `senha_provisoria` continua
 * bloqueada no servidor (SenhaProvisoriaFilter) mesmo que este decode minta.
 */
function decodificarPayload(accessToken: string): Record<string, unknown> {
  try {
    const payloadBase64 = accessToken.split(".")[1];
    return JSON.parse(atob(payloadBase64.replace(/-/g, "+").replace(/_/g, "/")));
  } catch {
    return {};
  }
}

export const useAuthStore = create<AuthState>((set) => ({
  accessToken: null,
  expiraEm: null,
  email: null,
  papel: null,
  usuarioId: null,
  revisaoMinimaDeAcesso: null,
  precisaTrocarSenha: false,
  status: "carregando",
  aberturaDoPainel: "ociosa",
  definirSessao: ({ accessToken, expiraEmSegundos, email }) =>
    set((estadoAtual) => {
      const payload = decodificarPayload(accessToken);
      const usuarioId = typeof payload.sub === "string" ? payload.sub : null;
      return {
        accessToken,
        expiraEm: Date.now() + expiraEmSegundos * 1000,
        email: email ?? estadoAtual.email,
        papel: typeof payload.papel === "string" ? payload.papel : null,
        usuarioId,
        revisaoMinimaDeAcesso: usuarioId && usuarioId === estadoAtual.usuarioId
          ? estadoAtual.revisaoMinimaDeAcesso : null,
        precisaTrocarSenha: payload.senha_provisoria === true,
        status: "autenticado",
      };
    }),
  observarRevisaoDeAcesso: (revisao) => set((estado) =>
    estado.usuarioId && Number.isSafeInteger(revisao) && revisao > (estado.revisaoMinimaDeAcesso ?? -1)
      ? { revisaoMinimaDeAcesso: revisao } : estado),
  iniciarAberturaDoPainel: () => set({ aberturaDoPainel: "em-andamento" }),
  concluirAberturaDoPainel: () => set({ aberturaDoPainel: "ociosa" }),
  falharAberturaDoPainel: () => set({ aberturaDoPainel: "erro" }),
  limparSessao: () => {
    limparEstadosRecuperaveis();
    set({
      accessToken: null,
      expiraEm: null,
      email: null,
      papel: null,
      usuarioId: null,
      revisaoMinimaDeAcesso: null,
      precisaTrocarSenha: false,
      status: "nao-autenticado",
      aberturaDoPainel: "ociosa",
    });
  },
}));
